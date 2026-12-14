import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { matchRelease, utcRelease } from "./lib/macro-release-signals.mjs";

const SOURCE_NAME = "forex_factory_csv";
const SOURCE_LABEL = "Forex Factory CSV import";
const SOURCE_URL = getEnv("FOREX_FACTORY_SOURCE_URL", "https://www.forexfactory.com/calendar");

function parseArgs(argv) {
  const args = { file: getEnv("FOREX_FACTORY_CSV_PATH", "") };
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (["--file", "--from", "--to"].includes(flag)) {
      if (!argv[index + 1] || argv[index + 1].startsWith("--")) throw new Error(`Missing value for ${flag}`);
      args[flag.slice(2)] = argv[++index];
    } else if (flag === "--dry-run") args.dryRun = true;
    else if (!flag.startsWith("--")) positional.push(flag);
    else throw new Error(`Unknown option: ${flag}`);
  }
  if (!args.file) args.file = positional[0];
  args.from ??= positional[1];
  args.to ??= positional[2];
  return args;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  row.push(value);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function headerKey(value) {
  return String(value ?? "").replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getCell(row, headers, names) {
  for (const name of names) {
    const index = headers.get(name);
    if (index !== undefined) return String(row[index] ?? "").trim();
  }
  return "";
}

function parseDate(value) {
  const matched = String(value).trim().match(/^\d{4}-\d{2}-\d{2}$/);
  return matched ? matched[0] : null;
}

function parseNumber(value) {
  const text = String(value ?? "").trim().replaceAll(",", "");
  if (!text || text === "-" || /^n\/?a$/i.test(text)) return null;
  const matched = text.match(/^(-?\d+(?:\.\d+)?)([KMBT])?%?$/i);
  if (!matched) return null;
  const multiplier = { K: 1_000, M: 1_000_000, B: 1_000_000_000, T: 1_000_000_000_000 }[matched[2]?.toUpperCase()] ?? 1;
  const valueNumber = Number(matched[1]);
  return Number.isFinite(valueNumber) ? valueNumber * multiplier : null;
}

function classify(actual, forecast) {
  if (actual === null || forecast === null) return null;
  if (actual > forecast) return "above";
  if (actual < forecast) return "below";
  return "in_line";
}

function normalizeRows(text, sourceFile) {
  const [headerRow, ...dataRows] = parseCsv(text);
  if (!headerRow) throw new Error("CSV is empty");
  const headers = new Map(headerRow.map((header, index) => [headerKey(header), index]));
  const required = ["date", "currency"];
  const missing = required.filter((name) => !headers.has(name));
  if (missing.length > 0) throw new Error(`CSV requires headers: ${missing.join(", ")}`);

  const rows = [];
  const skipped = [];
  for (const dataRow of dataRows) {
    const eventDate = parseDate(getCell(dataRow, headers, ["date"]));
    const currency = getCell(dataRow, headers, ["currency"]).toUpperCase();
    const eventName = getCell(dataRow, headers, ["event", "detail", "title", "name"]);
    if (!eventDate || !currency || !eventName) {
      skipped.push({ reason: "missing_date_currency_or_event", row: dataRow });
      continue;
    }
    const raw = {
      eventDate,
      eventTime: getCell(dataRow, headers, ["time"]),
      currency,
      impact: getCell(dataRow, headers, ["impact"]),
      eventName,
      actualText: getCell(dataRow, headers, ["actual"]),
      forecastText: getCell(dataRow, headers, ["forecast", "estimate", "consensus"]),
      previousText: getCell(dataRow, headers, ["previous", "prior"]),
      timezone: getCell(dataRow, headers, ["timezone"]) || "UTC",
      originalDate: getCell(dataRow, headers, ["originaldate"]),
      originalTime: getCell(dataRow, headers, ["originaltime"]),
    };
    // Original values are audit metadata, not part of the event's identity.
    const { originalDate, originalTime, ...identity } = raw;
    raw.fingerprint = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
    raw.sourceFile = sourceFile;
    rows.push(raw);
  }
  return { rows, skipped };
}

function selectedMapping(row) {
  // Date-only and all-day records remain raw until an exact UTC time is available.
  if (!utcRelease(row.eventDate, row.eventTime, row.timezone)) return null;
  return matchRelease(row.currency, row.eventName);
}

async function upsertRawRow(client, row) {
  await client.query(
    `
      insert into macro_calendar_external_import_raw (
        source_name, row_fingerprint, source_file, event_date, event_time, currency_code,
        impact, event_name, actual_text, forecast_text, previous_text, raw_payload, imported_at
      ) values ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, current_timestamp)
      on conflict (source_name, row_fingerprint) do update
      set source_file = excluded.source_file, imported_at = current_timestamp
    `,
    [SOURCE_NAME, row.fingerprint, row.sourceFile, row.eventDate, row.eventTime || null, row.currency, row.impact || null, row.eventName, row.actualText || null, row.forecastText || null, row.previousText || null, JSON.stringify(row)],
  );
}

async function upsertMappedEvent(client, row, mapping) {
  const scheduledAt = `${row.eventDate} ${row.eventTime}:00`;
  const actual = parseNumber(row.actualText);
  const forecast = parseNumber(row.forecastText);
  const previous = parseNumber(row.previousText);
  const outcomeClass = classify(actual, forecast);
  const found = await client.query(
    `select release_event_id from macro_release_event where country_code = $3 and indicator_key = $1 and scheduled_at::date = $2::date order by release_event_id`,
    [mapping.key, row.eventDate, mapping.country],
  );
  if (found.rowCount === 0) {
    await client.query(
      `
        insert into macro_release_event (
          provider_event_key, scheduled_at, country_code, indicator_key, event_name, importance,
          release_status, consensus_value, consensus_source, consensus_checked_at, actual_value,
          previous_value, outcome_class, source_url, source_name, collected_at
        ) values ($1, $2::timestamp, $13, $3, $4, 'high', $5, $6, $7, current_timestamp, $8, $9, $10, $11, $12, current_timestamp)
      `,
      [`${SOURCE_NAME}-${mapping.key}-${row.fingerprint.slice(0, 16)}`, scheduledAt, mapping.key, row.eventName, actual === null ? "scheduled" : "released", forecast, forecast === null ? null : SOURCE_LABEL, actual, previous, outcomeClass, SOURCE_URL, SOURCE_LABEL, mapping.country],
    );
    return "inserted";
  }
  for (const event of found.rows) {
    await client.query(
      `
        update macro_release_event
        set scheduled_at = $7::timestamp,
            actual_value = coalesce($2, actual_value), previous_value = coalesce($3, previous_value),
            consensus_value = coalesce($4, consensus_value),
            consensus_source = case when $4 is null then consensus_source else $5 end,
            consensus_checked_at = case when $4 is null then consensus_checked_at else current_timestamp end,
            outcome_class = coalesce($6, outcome_class),
            release_status = case when $2 is null then release_status else 'released' end,
            collected_at = current_timestamp
        where release_event_id = $1
      `,
      [event.release_event_id, actual, previous, forecast, SOURCE_LABEL, outcomeClass, scheduledAt],
    );
  }
  return "updated";
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && getEnv("FOREX_FACTORY_CSV_IMPORT_ENABLED", "false").trim().toLowerCase() !== "true") {
    throw new Error("FOREX_FACTORY_CSV_IMPORT_ENABLED must be true for an explicit CSV import");
  }
  if (!args.file) throw new Error("Pass --file <path> or set FOREX_FACTORY_CSV_PATH");
  const sourceFile = path.resolve(args.file);
  const { rows, skipped } = normalizeRows(await readFile(sourceFile, "utf8"), sourceFile);
  const filtered = rows.filter((row) => (!args.from || row.eventDate >= args.from) && (!args.to || row.eventDate <= args.to));
  const summary = { sourceFile, parsedRows: rows.length, selectedRows: filtered.length, skippedRows: skipped.length, rawImported: 0, mapped: 0, inserted: 0, updated: 0, unmapped: 0, dryRun: Boolean(args.dryRun) };

  if (args.dryRun) {
    summary.mapped = filtered.filter((row) => selectedMapping(row)).length;
    summary.unmapped = filtered.length - summary.mapped;
    console.log(JSON.stringify({ status: "ok", ...summary }, null, 2));
    return;
  }

  await withClient(async (client) => {
    if (!args.dryRun) await client.query("begin");
    try {
      await client.query("set local lock_timeout = '5s'");
      await client.query("set local statement_timeout = '30s'");
      await client.query("select pg_advisory_xact_lock(739102)");
      for (const row of filtered) {
        const mapping = selectedMapping(row);
        if (!mapping) summary.unmapped += 1;
        else summary.mapped += 1;

        if (args.dryRun) continue;

        // Preserve every valid source row before deciding whether it is model-ready.
        await upsertRawRow(client, row);
        summary.rawImported += 1;
        if (summary.rawImported % 1000 === 0) console.log(`[forex-factory-csv-import] processed ${summary.rawImported}/${filtered.length} (commit pending)`);
        if (mapping) summary[await upsertMappedEvent(client, row, mapping)] += 1;
      }
      if (!args.dryRun) await client.query("commit");
    } catch (error) {
      if (!args.dryRun) await client.query("rollback");
      throw error;
    }
  });
  console.log(JSON.stringify({ status: "ok", ...summary, skippedPreview: skipped.slice(0, 5) }, null, 2));
}

run().catch((error) => {
  console.error("[forex-factory-csv-import] failed");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(closePool);
