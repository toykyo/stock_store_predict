import { fetchFmpMacroCalendarRanges } from "./collectors/fmp-macro-calendar.mjs";
import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";

function getToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function addDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--from") args.from = argv[index + 1];
    if (argv[index] === "--to") args.to = argv[index + 1];
    if (argv[index] === "--dry-run") args.dryRun = true;
  }
  return args;
}

async function applyRows(client, rows, dryRun) {
  const summary = { matched: 0, inserted: 0, updated: 0, withConsensus: 0, withActual: 0 };
  for (const row of rows) {
    const { rows: events } = await client.query(
      `select release_event_id from macro_release_event where country_code = $1 and indicator_key = $2 and scheduled_at::date = $3::date order by release_event_id`,
      [row.countryCode, row.indicatorKey, row.scheduledDate],
    );
    if (events.length === 0) {
      if (row.consensus !== null) summary.withConsensus += 1;
      if (row.actual !== null) summary.withActual += 1;
      if (dryRun) continue;
      await client.query(
        `
          insert into macro_release_event (
            provider_event_key, scheduled_at, country_code, indicator_key, event_name,
            importance, release_status, consensus_value, consensus_source, consensus_checked_at,
            actual_value, previous_value, outcome_class, source_url, source_name, collected_at
          ) values ($1, $2::date, $3, $4, $5, 'high', $6, $7, $8, current_timestamp, $9, $10, $11, $12, $13, current_timestamp)
          on conflict (provider_event_key, scheduled_at) do update
          set actual_value = coalesce(excluded.actual_value, macro_release_event.actual_value),
              previous_value = coalesce(excluded.previous_value, macro_release_event.previous_value),
              consensus_value = coalesce(excluded.consensus_value, macro_release_event.consensus_value),
              consensus_source = coalesce(excluded.consensus_source, macro_release_event.consensus_source),
              consensus_checked_at = coalesce(excluded.consensus_checked_at, macro_release_event.consensus_checked_at),
              outcome_class = coalesce(excluded.outcome_class, macro_release_event.outcome_class),
              release_status = excluded.release_status,
              collected_at = current_timestamp
        `,
        [
          `fmp-${row.indicatorKey}-${row.scheduledDate}`,
          row.scheduledDate,
          row.countryCode,
          row.indicatorKey,
          row.eventName,
          row.actual === null ? "scheduled" : "released",
          row.consensus,
          row.consensus === null ? null : "Financial Modeling Prep",
          row.actual,
          row.previous,
          row.outcomeClass,
          getEnv("FMP_BASE_URL", "https://financialmodelingprep.com/stable"),
          "Financial Modeling Prep",
        ],
      );
      summary.inserted += 1;
      continue;
    }
    summary.matched += events.length;
    if (row.consensus !== null) summary.withConsensus += events.length;
    if (row.actual !== null) summary.withActual += events.length;
    if (dryRun) continue;
    for (const event of events) {
      await client.query(
        `
          update macro_release_event
          set actual_value = coalesce($2, actual_value), previous_value = coalesce($3, previous_value),
              consensus_value = coalesce($4, consensus_value),
              consensus_source = case when $4 is null then consensus_source else 'Financial Modeling Prep' end,
              consensus_checked_at = case when $4 is null then consensus_checked_at else current_timestamp end,
              outcome_class = coalesce($5, outcome_class),
              release_status = case when $2 is null then release_status else 'released' end,
              collected_at = current_timestamp
          where release_event_id = $1
        `,
        [event.release_event_id, row.actual, row.previous, row.consensus, row.outcomeClass],
      );
      summary.updated += 1;
    }
  }
  return summary;
}

async function run() {
  if (getEnv("FMP_MACRO_CALENDAR_ENABLED", "false").trim().toLowerCase() !== "true") {
    console.log(JSON.stringify({ status: "disabled", reason: "FMP_MACRO_CALENDAR_ENABLED=false" }));
    return;
  }
  const args = parseArgs(process.argv.slice(2));
  const today = getToday();
  const from = args.from ?? addDays(today, -Number(getEnv("FMP_MACRO_CALENDAR_LOOKBACK_DAYS", "14")));
  const to = args.to ?? addDays(today, Number(getEnv("FMP_MACRO_CALENDAR_LOOKAHEAD_DAYS", "14")));
  if (from > to) throw new Error("--from must be before or equal to --to");
  const rows = await fetchFmpMacroCalendarRanges({ from, to });
  const summary = await withClient((client) => applyRows(client, rows, Boolean(args.dryRun)));
  console.log(JSON.stringify({ status: "ok", provider: "fmp", from, to, fetchedRows: rows.length, dryRun: Boolean(args.dryRun), ...summary }, null, 2));
}

run().catch((error) => {
  console.error("[fmp-macro-calendar] refresh failed");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(closePool);
