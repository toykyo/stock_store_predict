import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";

import { withClient } from "../lib/db.mjs";
import { getEnv } from "../lib/env.mjs";
import { TSMC_MONTHLY_REVENUE_BOOTSTRAP_ROWS } from "../data/tsmc-monthly-revenue-bootstrap.mjs";
import { fetchArrayBuffer, fetchJson, fetchText } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith("your-");
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(String(value).replaceAll(",", "").replace("%", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeDate(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? value.toISOString().slice(0, 10) : null;
  }

  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }

  const isoDateTimeMatch = text.match(/^(\d{4}-\d{2}-\d{2})[t\s]/i);
  if (isoDateTimeMatch) {
    return isoDateTimeMatch[1];
  }

  if (/^\d{8}$/.test(text)) {
    return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  }

  if (/^\d{4}\/\d{2}\/\d{2}$/.test(text)) {
    return text.replaceAll("/", "-");
  }

  if (/^\d{4}-\d{2}$/.test(text)) {
    return `${text}-01`;
  }

  return null;
}

function endOfMonthDate(year, monthIndex) {
  const date = new Date(Date.UTC(year, monthIndex + 1, 0));
  return date.toISOString().slice(0, 10);
}

function toQuarterBucketDate(dateText) {
  const normalized = normalizeDate(dateText);
  if (!normalized) {
    return null;
  }

  const [yearText, monthText] = normalized.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return normalized;
  }

  if (month >= 1 && month <= 3) {
    return `${year}-03-31`;
  }

  if (month >= 4 && month <= 6) {
    return `${year}-06-30`;
  }

  if (month >= 7 && month <= 9) {
    return `${year}-09-30`;
  }

  return `${year}-12-31`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function buildPlannedResult(collector, detail, source = null) {
  return {
    collector,
    status: "planned",
    detail,
    source,
    row: null,
    rows: [],
  };
}

const DB_TABLE_EXTERNAL_CONFIG = {
  SEMICONDUCTOR_AI_CAPEX: {
    factorKeys: [
      "semiconductor_ai_capex_value",
      "semiconductor_ai_capex_yoy",
      "semiconductor_ai_capex_qoq",
      "semiconductor_ai_capex_regime_score",
    ],
    rowMapping: {
      semiconductor_ai_capex_value: "ai_capex_value",
      semiconductor_ai_capex_yoy: "ai_capex_yoy",
      semiconductor_ai_capex_qoq: "ai_capex_qoq",
      semiconductor_ai_capex_regime_score: "ai_capex_regime_score",
    },
  },
  SEMICONDUCTOR_FOUNDRY_PROXY: {
    factorKeys: [
      "semiconductor_tsmc_revenue_value",
      "semiconductor_tsmc_revenue_mom",
      "semiconductor_tsmc_revenue_yoy",
      "semiconductor_foundry_cycle_score",
    ],
    rowMapping: {
      semiconductor_tsmc_revenue_value: "tsmc_revenue_value",
      semiconductor_tsmc_revenue_mom: "tsmc_revenue_mom",
      semiconductor_tsmc_revenue_yoy: "tsmc_revenue_yoy",
      semiconductor_foundry_cycle_score: "foundry_cycle_score",
    },
  },
  SEMICONDUCTOR_MEMORY: {
    factorKeys: [
      "semiconductor_dram_price_spot",
      "semiconductor_dram_price_return_5d",
      "semiconductor_nand_price_spot",
      "semiconductor_nand_price_return_5d",
      "semiconductor_hbm_supply_signal",
      "semiconductor_memory_cycle_score",
    ],
    rowMapping: {
      semiconductor_dram_price_spot: "dram_price_spot",
      semiconductor_dram_price_return_5d: "dram_price_return_5d",
      semiconductor_nand_price_spot: "nand_price_spot",
      semiconductor_nand_price_return_5d: "nand_price_return_5d",
      semiconductor_hbm_supply_signal: "hbm_supply_signal",
      semiconductor_memory_cycle_score: "memory_cycle_score",
    },
  },
};

async function loadRowsFromDbTable(prefix) {
  const config = DB_TABLE_EXTERNAL_CONFIG[prefix];
  if (!config) {
    return {
      rows: [],
      source: null,
      sourceMode: "db_table",
      state: "planned",
      detail: `${prefix} is not mapped for db_table mode.`,
      fallbackUsed: false,
    };
  }

  const rows = await withClient(async (client) => {
    const { rows: factorRows } = await client.query(
      `
        select
          trade_date,
          factor_key,
          factor_value,
          factor_unit,
          source_name,
          source_series_id,
          source_mode,
          note
        from semiconductor_external_factor_daily
        where factor_key = any($1::varchar[])
        order by trade_date, factor_key
      `,
      [config.factorKeys],
    );

    const grouped = new Map();
    for (const factorRow of factorRows) {
      const tradeDate = normalizeDate(factorRow.trade_date);
      if (!tradeDate) {
        continue;
      }

      if (!grouped.has(tradeDate)) {
        grouped.set(tradeDate, {
          trade_date: tradeDate,
        });
      }

      const bucket = grouped.get(tradeDate);
      const mappedKey = config.rowMapping[factorRow.factor_key];
      if (mappedKey) {
        bucket[mappedKey] = toNumber(factorRow.factor_value);
      }
      bucket.series_id ??= factorRow.source_series_id ?? null;
      bucket.note ??= factorRow.note ?? null;
    }

    return [...grouped.values()].sort((left, right) => left.trade_date.localeCompare(right.trade_date));
  });

  return {
    rows: normalizeExternalRows(rows),
    source: "db://semiconductor_external_factor_daily",
    sourceMode: "db_table",
    state: rows.length > 0 ? "completed" : "empty",
    detail: rows.length > 0
      ? `Loaded ${rows.length} row(s) from semiconductor_external_factor_daily.`
      : "No semiconductor external DB rows were found.",
    fallbackUsed: false,
  };
}

function parseCsvLine(line) {
  const values = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (char === "\"") {
      const next = line[index + 1];
      if (inQuotes && next === "\"") {
        current += "\"";
        index += 1;
        continue;
      }

      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      values.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  values.push(current);
  return values.map((value) => value.trim());
}

function parseCsv(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    return headers.reduce((row, header, index) => {
      row[header] = cells[index] ?? "";
      return row;
    }, {});
  });
}

function runPowerShellExpandArchive(sourcePath, destinationPath) {
  return new Promise((resolve, reject) => {
    execFile(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        "Expand-Archive -LiteralPath $args[0] -DestinationPath $args[1] -Force",
        sourcePath,
        destinationPath,
      ],
      {
        cwd: process.cwd(),
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(String(stderr || stdout || error.message).trim()));
          return;
        }

        resolve(undefined);
      },
    );
  });
}

function stripXmlText(text) {
  return String(text)
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#xA;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCellColumn(cellRef) {
  const matched = String(cellRef ?? "").match(/^[A-Z]+/i);
  return matched ? matched[0].toUpperCase() : "";
}

function parseSharedStringsXml(xml) {
  return [...String(xml).matchAll(/<si[\s\S]*?>([\s\S]*?)<\/si>/g)].map((match) => stripXmlText(match[1]));
}

function parseWorksheetRowsXml(xml, sharedStrings) {
  const rows = [];
  const rowMatches = [...String(xml).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)];

  for (const rowMatch of rowMatches) {
    const cells = {};
    const cellMatches = [...rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)];

    for (const cellMatch of cellMatches) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const ref = attrs.match(/\br="([^"]+)"/)?.[1] ?? "";
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? "";
      const rawValue = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "";
      const inlineValue = body.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "";

      let value = stripXmlText(rawValue || inlineValue);
      if (type === "s") {
        const sharedIndex = Number(value);
        value = Number.isFinite(sharedIndex) ? sharedStrings[sharedIndex] ?? "" : "";
      }

      cells[getCellColumn(ref)] = value;
    }

    rows.push(cells);
  }

  return rows;
}

function parseXlsxRowsToObjects(rowCells) {
  if (rowCells.length < 2) {
    return [];
  }

  const headerRow = rowCells[0];
  const columns = Object.keys(headerRow).sort((left, right) => left.localeCompare(right));
  const headers = columns.map((column) => headerRow[column] || column);

  return rowCells.slice(1).map((cells) => {
    const row = {};
    for (let index = 0; index < columns.length; index += 1) {
      row[headers[index]] = cells[columns[index]] ?? "";
    }
    return row;
  });
}

function normalizeHeaderKey(value) {
  return String(value)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseMonthToken(token) {
  const normalized = String(token ?? "").trim();
  const monthMap = new Map([
    ["jan", 0], ["january", 0],
    ["feb", 1], ["february", 1],
    ["mar", 2], ["march", 2],
    ["apr", 3], ["april", 3],
    ["may", 4],
    ["jun", 5], ["june", 5],
    ["jul", 6], ["july", 6],
    ["aug", 7], ["august", 7],
    ["sep", 8], ["sept", 8], ["september", 8],
    ["oct", 9], ["october", 9],
    ["nov", 10], ["november", 10],
    ["dec", 11], ["december", 11],
  ]);
  const cleaned = normalized.replace(".", "").toLowerCase();
  return monthMap.has(cleaned) ? monthMap.get(cleaned) : null;
}

async function loadRowsFromXlsxUrl(url) {
  const tempRoot = await mkdtemp(path.join(tmpdir(), "tsmc-xlsx-"));
  const xlsxPath = path.join(tempRoot, "source.xlsx");
  const extractPath = path.join(tempRoot, "unzipped");

  try {
    const buffer = Buffer.from(await fetchArrayBuffer(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://investor.tsmc.com/",
      },
    }));
    await writeFile(xlsxPath, buffer);
    await runPowerShellExpandArchive(xlsxPath, extractPath);

    const sharedStringsPath = path.join(extractPath, "xl", "sharedStrings.xml");
    const worksheetPath = path.join(extractPath, "xl", "worksheets", "sheet1.xml");
    const [sharedStringsXml, worksheetXml] = await Promise.all([
      readFile(sharedStringsPath, "utf8").catch(() => ""),
      readFile(worksheetPath, "utf8"),
    ]);

    const sharedStrings = sharedStringsXml ? parseSharedStringsXml(sharedStringsXml) : [];
    const rowCells = parseWorksheetRowsXml(worksheetXml, sharedStrings);
    return parseXlsxRowsToObjects(rowCells);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

function stripHtmlToText(text) {
  return String(text)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#37;/gi, "%")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function getNestedRows(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (Array.isArray(payload?.rows)) {
    return payload.rows;
  }

  if (Array.isArray(payload?.items)) {
    return payload.items;
  }

  if (Array.isArray(payload?.data)) {
    return payload.data;
  }

  return [];
}

function getValueByAliases(row, aliases) {
  for (const alias of aliases) {
    if (row?.[alias] !== undefined && row?.[alias] !== null && row?.[alias] !== "") {
      return row[alias];
    }
  }

  return null;
}

function buildExternalFactorRow({
  tradeDate,
  factorKey,
  factorValue,
  factorUnit = null,
  sourceName = null,
  sourceSeriesId = null,
  sourceMode = null,
  note = null,
}) {
  return {
    trade_date: tradeDate,
    factor_key: factorKey,
    factor_value: factorValue,
    factor_unit: factorUnit,
    source_name: sourceName,
    source_series_id: sourceSeriesId,
    source_mode: sourceMode,
    note,
    collected_at: new Date().toISOString(),
  };
}

function normalizeExternalRows(rows) {
  return rows
    .map((row) => ({
      ...row,
      trade_date: normalizeDate(
        getValueByAliases(row, ["trade_date", "date", "month", "period_end", "period_date"]),
      ),
    }))
    .filter((row) => row.trade_date);
}

function computeFoundryCycleScore(yoy, mom) {
  const yoyNorm = yoy === null ? 0 : clamp(yoy / 0.5, -1, 1);
  const momNorm = mom === null ? 0 : clamp(mom / 0.15, -1, 1);
  return clamp(0.5 + (0.3 * yoyNorm) + (0.2 * momNorm), 0, 1);
}

function enrichFoundryRows(rows) {
  const sortedRows = [...rows].sort((left, right) => left.trade_date.localeCompare(right.trade_date));

  return sortedRows.map((row, index) => {
    const previousRevenue = index > 0 ? sortedRows[index - 1].tsmc_revenue_value : null;
    const mom = previousRevenue && previousRevenue !== 0
      ? row.tsmc_revenue_value / previousRevenue - 1
      : null;

    return {
      ...row,
      tsmc_revenue_mom: row.tsmc_revenue_mom ?? mom,
      foundry_cycle_score: row.foundry_cycle_score ?? computeFoundryCycleScore(row.tsmc_revenue_yoy, mom),
    };
  });
}

function parseTsmcMonthlyRevenueHtml(html, source) {
  const text = stripHtmlToText(html);
  const yearMatch = text.match(/(\d{4}) Monthly Revenue/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  if (!Number.isFinite(year)) {
    throw new Error(`Unable to locate TSMC monthly revenue year from ${source}`);
  }

  const sectionMatch = text.match(
    new RegExp(`${year} Monthly Revenue\\s*\\(In Millions of New Taiwan Dollars\\)([\\s\\S]*?)\\* Year ${year} figures`, "i"),
  );
  const section = sectionMatch?.[1] ?? text;
  const monthPattern = /(Jan\.|Feb\.|Mar\.|Apr\.|May|Jun\.|Jul\.|Aug\.|Sept\.|Oct\.|Nov\.|Dec\.)\s+([\d,]+)\s+([\d.]+)%/g;
  const monthMap = new Map([
    ["Jan.", 0],
    ["Feb.", 1],
    ["Mar.", 2],
    ["Apr.", 3],
    ["May", 4],
    ["Jun.", 5],
    ["Jul.", 6],
    ["Aug.", 7],
    ["Sept.", 8],
    ["Oct.", 9],
    ["Nov.", 10],
    ["Dec.", 11],
  ]);

  const rows = [];
  let match;
  while ((match = monthPattern.exec(section)) !== null) {
    const monthLabel = match[1];
    const monthIndex = monthMap.get(monthLabel);
    const revenue = toNumber(match[2]);
    const yoy = toNumber(match[3]);

    if (monthIndex === undefined || revenue === null || yoy === null) {
      continue;
    }

    rows.push({
      trade_date: endOfMonthDate(year, monthIndex),
      month_label: monthLabel,
      tsmc_revenue_value: revenue,
      tsmc_revenue_yoy: yoy / 100,
      series_id: `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
    });
  }

  return enrichFoundryRows(rows);
}

function parseTaiwanRocMonth(value) {
  const text = String(value ?? "").trim();
  const matched = text.match(/^(\d{3})\/?(\d{1,2})$/);
  if (!matched) {
    return null;
  }

  const year = Number(matched[1]) + 1911;
  const month = Number(matched[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) {
    return null;
  }

  return endOfMonthDate(year, month - 1);
}

function nextWeekdayDate(date) {
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

function getMonthlyRevenueAvailabilityDate(periodEnd) {
  const [yearText, monthText] = periodEnd.split("-");
  const releaseDeadline = new Date(Date.UTC(Number(yearText), Number(monthText), 11));
  return nextWeekdayDate(releaseDeadline);
}

function parseTsmcMonthlyRevenueRecord(row, source) {
  const periodEnd = parseTaiwanRocMonth(row["資料年月"]);
  const revenueThousands = toNumber(row["營業收入-當月營收"]);
  const yoyPercent = toNumber(row["營業收入-去年同月增減(%)"]);
  const momPercent = toNumber(row["營業收入-上月比較增減(%)"]);
  if (!periodEnd || revenueThousands === null || yoyPercent === null || momPercent === null) {
    throw new Error("TWSE monthly revenue response is missing TSMC date, revenue, MoM, or YoY.");
  }

  return {
    // Monthly revenue must be released by the 10th of the following month.
    // Use the next weekday after that deadline to keep historical features point-in-time safe.
    trade_date: getMonthlyRevenueAvailabilityDate(periodEnd),
    period_end: periodEnd,
    tsmc_revenue_value: revenueThousands / 1000,
    tsmc_revenue_mom: momPercent / 100,
    tsmc_revenue_yoy: yoyPercent / 100,
    series_id: `TWSE-2330-${periodEnd.slice(0, 7)}`,
    note: `source=TWSE monthly revenue; company=2330; period_end=${periodEnd}; availability=release_deadline_plus_next_weekday; unit=twd_thousand_converted_to_twd_mn; url=${source}`,
  };
}

function parseTwseTsmcMonthlyRevenueRows(payload, source) {
  const sourceRows = getNestedRows(payload);
  const row = sourceRows.find((item) => String(item?.["公司代號"] ?? "").trim() === "2330");
  if (!row) {
    throw new Error("TWSE monthly revenue response does not contain TSMC (2330).");
  }

  return enrichFoundryRows([parseTsmcMonthlyRevenueRecord(row, source)]);
}

function monthStartsBetween(fromDate, toDate) {
  const from = new Date(`${normalizeDate(fromDate).slice(0, 7)}-01T00:00:00Z`);
  const to = new Date(`${normalizeDate(toDate).slice(0, 7)}-01T00:00:00Z`);
  const dates = [];
  while (from <= to) {
    dates.push(new Date(from));
    from.setUTCMonth(from.getUTCMonth() + 1);
  }
  return dates;
}

export async function collectTsmcMonthlyRevenueHistory(fromDate, toDate) {
  const rows = [];
  const failedMonths = [];

  for (const monthStart of monthStartsBetween(fromDate, toDate)) {
    const rocYear = monthStart.getUTCFullYear() - 1911;
    const month = monthStart.getUTCMonth() + 1;
    const url = `https://doc.twse.com.tw/nas/t21/sii/t21sc03_${rocYear}_${month}.csv`;
    try {
      const text = await fetchText(url, { headers: { "User-Agent": "Mozilla/5.0" } });
      const sourceRow = parseCsv(text).find((row) => String(row["公司代號"] ?? "").trim() === "2330");
      if (!sourceRow) {
        failedMonths.push(`${rocYear}-${String(month).padStart(2, "0")}:missing_tsmc`);
        continue;
      }
      rows.push(parseTsmcMonthlyRevenueRecord(sourceRow, url));
    } catch (error) {
      failedMonths.push(`${rocYear}-${String(month).padStart(2, "0")}:${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const loaded = {
    source: "https://doc.twse.com.tw/nas/t21/sii/t21sc03_{roc_year}_{month}_0.csv",
    sourceMode: "twse_mops_historical_csv",
  };
  const normalizedRows = enrichFoundryRows(rows);
  return {
    collector: "collectTsmcMonthlyRevenueHistory",
    status: failedMonths.length === 0 ? "completed" : rows.length > 0 ? "warning" : "failed",
    detail: `Loaded ${normalizedRows.length} TSMC monthly revenue history row(s). failed_months=${failedMonths.length}`,
    rows: mapFoundryProxyFactorRows(normalizedRows, loaded),
    failedMonths,
  };
}

function parseTsmcMonthlyRevenueXlsxRows(rawRows, source) {
  const normalizedRows = rawRows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [normalizeHeaderKey(key), value])),
  );

  const yearPattern = /(\d{4})/;
  const rows = normalizedRows
    .map((row) => {
      const yearValue = getValueByAliases(row, ["year"]);
      const monthValue = getValueByAliases(row, ["month"]);
      const revenueValue = getValueByAliases(row, [
        "consolidated_net_revenue",
        "net_revenue",
        "revenue",
      ]);
      const yoyValue = getValueByAliases(row, [
        "yoy_change",
        "yoy",
        "yoy_%",
        "change",
      ]);

      const year = Number(String(yearValue ?? "").match(yearPattern)?.[1] ?? "");
      const monthIndex = parseMonthToken(monthValue);
      const revenue = toNumber(revenueValue);
      const yoy = toNumber(yoyValue);

      if (!Number.isFinite(year) || monthIndex === null || revenue === null || yoy === null) {
        return null;
      }

      return {
        trade_date: endOfMonthDate(year, monthIndex),
        month_label: monthValue,
        tsmc_revenue_value: revenue,
        tsmc_revenue_yoy: Math.abs(yoy) > 1 ? yoy / 100 : yoy,
        series_id: `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
        source_note: source,
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.trade_date.localeCompare(right.trade_date));

  return enrichFoundryRows(rows.map((row) => ({
    trade_date: row.trade_date,
    tsmc_revenue_value: row.tsmc_revenue_value,
    tsmc_revenue_yoy: row.tsmc_revenue_yoy,
    series_id: row.series_id,
    note: row.source_note,
  })));
}

function getExternalSourceUrl(prefix) {
  const explicitUrl = getEnv(`${prefix}_URL`, "").trim();
  if (explicitUrl) {
    return explicitUrl;
  }

  const baseUrl = getEnv("SEMICONDUCTOR_DATA_BASE_URL", "").trim();
  const endpoint = getEnv(`${prefix}_ENDPOINT`, "").trim();
  if (!baseUrl || !endpoint) {
    return null;
  }

  return new URL(endpoint, baseUrl).toString();
}

function mapAiCapexFactorRows(rows, loaded) {
  return rows.flatMap((row) => {
    const sourceSeriesId = getValueByAliases(row, ["series_id", "series", "source_series_id"]);
    const note = getValueByAliases(row, ["note", "memo"]);

    return [
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_ai_capex_value",
        factorValue: toNumber(getValueByAliases(row, ["ai_capex_value", "value", "capex_value"])),
        factorUnit: "usd_mn",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_ai_capex_yoy",
        factorValue: toNumber(getValueByAliases(row, ["ai_capex_yoy", "yoy", "capex_yoy"])),
        factorUnit: "ratio",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_ai_capex_qoq",
        factorValue: toNumber(getValueByAliases(row, ["ai_capex_qoq", "qoq", "capex_qoq"])),
        factorUnit: "ratio",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_ai_capex_regime_score",
        factorValue: toNumber(getValueByAliases(row, ["ai_capex_regime_score", "regime_score", "score"])),
        factorUnit: "score",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
    ].filter((item) => item.factor_value !== null);
  });
}

function computeAiCapexRegimeScore(yoy, qoq) {
  const yoyNorm = yoy === null ? 0 : clamp(yoy / 0.5, -1, 1);
  const qoqNorm = qoq === null ? 0 : clamp(qoq / 0.2, -1, 1);
  return clamp(0.5 + (0.3 * yoyNorm) + (0.2 * qoqNorm), 0, 1);
}

function padCik(value) {
  return String(value ?? "").replaceAll(/\D+/g, "").padStart(10, "0");
}

function parseSecCompanyMap() {
  const raw = getEnv(
    "SEMICONDUCTOR_AI_CAPEX_SEC_COMPANIES",
    "GOOGL:1652044,MSFT:789019,AMZN:1018724,META:1326801",
  );

  return String(raw)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [company, cik] = entry.split(":").map((part) => part.trim());
      if (!company || !cik) {
        return null;
      }

      return {
        company: company.toUpperCase(),
        cik: padCik(cik),
      };
    })
    .filter(Boolean);
}

function getSecConceptPriority() {
  const raw = getEnv(
    "SEMICONDUCTOR_AI_CAPEX_SEC_CONCEPTS",
    "PaymentsToAcquirePropertyPlantAndEquipment,PropertyPlantAndEquipmentAdditions,CapitalExpendituresIncurredButNotYetPaid",
  );

  return String(raw)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function getDurationDays(row) {
  if (!row?.start || !row?.end) {
    return null;
  }

  const start = new Date(`${row.start}T00:00:00Z`);
  const end = new Date(`${row.end}T00:00:00Z`);
  const ms = end.getTime() - start.getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return null;
  }

  return Math.round(ms / 86400000) + 1;
}

function getFiledLagDays(row) {
  if (!row?.filed || !row?.end) {
    return null;
  }

  const filed = new Date(`${row.filed}T00:00:00Z`);
  const end = new Date(`${row.end}T00:00:00Z`);
  const ms = filed.getTime() - end.getTime();
  if (!Number.isFinite(ms)) {
    return null;
  }

  return Math.round(ms / 86400000);
}

function sortFactRows(rows) {
  return [...rows].sort((left, right) => {
    const endCompare = String(left.end ?? "").localeCompare(String(right.end ?? ""));
    if (endCompare !== 0) {
      return endCompare;
    }

    const filedCompare = String(left.filed ?? "").localeCompare(String(right.filed ?? ""));
    if (filedCompare !== 0) {
      return filedCompare;
    }

    return String(left.frame ?? "").localeCompare(String(right.frame ?? ""));
  });
}

function dedupeFactRows(rows) {
  const selected = new Map();

  for (const row of sortFactRows(rows)) {
    const key = `${row.fy ?? ""}|${row.fp ?? ""}|${row.end ?? ""}|${row.start ?? ""}|${row.form ?? ""}|${row.val ?? ""}`;
    selected.set(key, row);
  }

  return [...selected.values()];
}

function chooseBestFiscalPeriodRow(rows, fp) {
  if (!rows || rows.length === 0) {
    return null;
  }

  const withDuration = rows
    .filter((row) => Number.isFinite(row.duration_days))
    .sort((left, right) => {
      const durationDelta = Math.abs(left.duration_days - getTargetDuration(fp)) - Math.abs(right.duration_days - getTargetDuration(fp));
      if (durationDelta !== 0) {
        return durationDelta;
      }

      // The first filing is the information set that was actually available to the market.
      // Later filings can repeat or restate the same period and must not leak into backtests.
      const filedCompare = String(left.filed ?? "").localeCompare(String(right.filed ?? ""));
      if (filedCompare !== 0) {
        return filedCompare;
      }

      return String(right.start ?? "").localeCompare(String(left.start ?? ""));
    });

  return withDuration[0] ?? rows[0] ?? null;
}

function getTargetDuration(fp) {
  switch (fp) {
    case "Q1":
    case "Q4":
      return 90;
    case "Q2":
      return 180;
    case "Q3":
      return 270;
    case "FY":
      return 365;
    default:
      return 90;
  }
}

function extractQuarterlyCapexRowsFromFacts(company, conceptName, factRows) {
  const normalizedRows = dedupeFactRows(factRows)
    .map((row) => {
      const value = Number(row.val);
      if (!Number.isFinite(value) || !row.end) {
        return null;
      }

      return {
        company,
        concept: conceptName,
        form: row.form ?? null,
        fy: row.fy ?? null,
        fp: String(row.fp ?? "").toUpperCase(),
        end: row.end,
        filed: row.filed ?? null,
        duration_days: getDurationDays(row),
        filed_lag_days: getFiledLagDays(row),
        value: Math.abs(value),
      };
    })
    .filter(Boolean)
    .filter((row) => {
      if (!Number.isFinite(row.filed_lag_days)) {
        return true;
      }

      return row.filed_lag_days >= 0 && row.filed_lag_days <= 150;
    });

  const rowsByFiscalYear = new Map();
  for (const row of normalizedRows) {
    const fy = Number(row.fy);
    if (!Number.isFinite(fy) || !["Q1", "Q2", "Q3", "Q4", "FY"].includes(row.fp)) {
      continue;
    }

    if (!rowsByFiscalYear.has(fy)) {
      rowsByFiscalYear.set(fy, new Map());
    }

    if (!rowsByFiscalYear.has(fy)) {
      rowsByFiscalYear.set(fy, new Map());
    }

    if (!rowsByFiscalYear.get(fy).has(row.fp)) {
      rowsByFiscalYear.get(fy).set(row.fp, []);
    }

    rowsByFiscalYear.get(fy).get(row.fp).push(row);
  }

  const selected = [];
  for (const [, fpMap] of rowsByFiscalYear) {
    const q1 = chooseBestFiscalPeriodRow(fpMap.get("Q1") ?? [], "Q1");
    const q2Cum = chooseBestFiscalPeriodRow(fpMap.get("Q2") ?? [], "Q2");
    const q3Cum = chooseBestFiscalPeriodRow(fpMap.get("Q3") ?? [], "Q3");
    const q4Direct = chooseBestFiscalPeriodRow(fpMap.get("Q4") ?? [], "Q4");
    const fyTotal = chooseBestFiscalPeriodRow(fpMap.get("FY") ?? [], "FY");

    if (q1) {
      selected.push({
        ...q1,
        quarter_value: q1.value,
      });
    }

    if (q2Cum && q1) {
      const derivedValue = q2Cum.value - q1.value;
      if (Number.isFinite(derivedValue) && derivedValue > 0) {
        selected.push({
          ...q2Cum,
          quarter_value: derivedValue,
          derived: true,
        });
      }
    }

    if (q3Cum) {
      const baseValue = q2Cum?.value ?? q1?.value ?? null;
      const derivedValue = baseValue === null ? null : q3Cum.value - baseValue;
      if (Number.isFinite(derivedValue) && derivedValue > 0) {
        selected.push({
          ...q3Cum,
          quarter_value: derivedValue,
          derived: true,
        });
      }
    }

    if (q4Direct) {
      selected.push({
        ...q4Direct,
        quarter_value: q4Direct.value,
      });
      continue;
    }

    if (fyTotal) {
      const baseValue = q3Cum?.value ?? q2Cum?.value ?? q1?.value ?? null;
      const derivedValue = baseValue === null ? null : fyTotal.value - baseValue;
      if (Number.isFinite(derivedValue) && derivedValue > 0) {
        selected.push({
          ...fyTotal,
          fp: "Q4",
          quarter_value: derivedValue,
          derived: true,
        });
      }
    }
  }

  const selectedByEnd = new Map();
  for (const row of selected) {
    selectedByEnd.set(`${row.end}|${row.fp}`, row);
  }

  return [...selectedByEnd.values()]
    .sort((left, right) => left.end.localeCompare(right.end))
    .map((row) => ({
      // SEC Companyfacts is a current snapshot. Use the filing date rather than
      // the accounting-period end so historic model inputs remain point-in-time.
      trade_date: row.filed,
      period_end: row.end,
      announcement_date: row.filed,
      company: row.company,
      concept_name: row.concept,
      form: row.form,
      fiscal_year: row.fy,
      fiscal_period: row.fp,
      capex_value: row.quarter_value,
      note: `source=sec_companyfacts concept=${row.concept}${row.derived ? " derived_from_cumulative=true" : ""}${row.form ? ` form=${row.form}` : ""}${row.fy ? ` fy=${row.fy}` : ""}${row.fp ? ` fp=${row.fp}` : ""}`,
    }));
}

function extractSecCapexRows(company, payload) {
  const facts = payload?.facts?.["us-gaap"] ?? {};

  for (const conceptName of getSecConceptPriority()) {
    const units = facts?.[conceptName]?.units;
    const usdRows = units?.USD;
    if (!Array.isArray(usdRows) || usdRows.length === 0) {
      continue;
    }

    const rows = extractQuarterlyCapexRowsFromFacts(company, conceptName, usdRows);
    if (rows.length > 0) {
      return rows;
    }
  }

  return [];
}

async function loadAiCapexRowsFromSec() {
  const baseUrl = getEnv("SEC_BASE_URL", "https://data.sec.gov").trim().replace(/\/+$/g, "");
  const userAgent = getEnv("SEC_USER_AGENT", "").trim();
  const companies = parseSecCompanyMap();
  if (!userAgent) {
    return {
      rows: [],
      source: null,
      sourceMode: "sec_companyfacts_rollup",
      state: "planned",
      detail: "SEC_USER_AGENT is missing.",
      fallbackUsed: false,
    };
  }

  const allRows = [];
  const details = [];

  for (const company of companies) {
    const url = `${baseUrl}/api/xbrl/companyfacts/CIK${company.cik}.json`;
    const payload = await fetchJson(url, {
      headers: {
        "User-Agent": userAgent,
        "Accept-Encoding": "gzip, deflate",
      },
    });
    const rows = extractSecCapexRows(company.company, payload);
    allRows.push(...rows);
    details.push(`${company.company}:${rows.length}`);
  }

  const aggregatedRows = aggregateAiCapexCompanyRows(allRows);
  return {
    rows: normalizeExternalRows(aggregatedRows),
    eventRows: allRows.map((row) => ({
      company: row.company,
      concept_name: row.concept_name,
      fiscal_year: row.fiscal_year,
      fiscal_period: row.fiscal_period,
      form: row.form,
      period_end: row.period_end,
      announcement_date: row.announcement_date,
      capex_value: row.capex_value,
      source_url: `${baseUrl}/api/xbrl/companyfacts/CIK${companies.find((company) => company.company === row.company)?.cik ?? "##########"}.json`,
      note: row.note,
    })),
    source: `${baseUrl}/api/xbrl/companyfacts/CIK##########.json`,
    sourceMode: "sec_companyfacts_rollup",
    state: "completed",
    detail: `Loaded SEC companyfacts AI CAPEX rows. companies=${details.join(", ")}`,
    fallbackUsed: false,
  };
}

function aggregateAiCapexCompanyRows(rows) {
  const minCompanyCount = Number(getEnv("SEMICONDUCTOR_AI_CAPEX_MIN_COMPANY_COUNT", "3"));
  const requiredCompanies = String(getEnv("SEMICONDUCTOR_AI_CAPEX_REQUIRED_COMPANIES", "GOOGL,MSFT,META"))
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  const grouped = new Map();

  for (const row of rows) {
    const periodEnd = toQuarterBucketDate(getValueByAliases(row, ["period_end", "quarter_end", "trade_date", "date"]));
    const announcementDate = normalizeDate(getValueByAliases(row, ["announcement_date", "filed", "trade_date", "date"]));
    const company = String(getValueByAliases(row, ["company", "company_code", "ticker", "issuer"]) ?? "").trim();
    const capexValue = toNumber(getValueByAliases(row, ["capex_value", "value", "ai_capex_value"]));
    const note = getValueByAliases(row, ["note", "memo", "source_note"]);

    if (!periodEnd || !announcementDate || !company || capexValue === null) {
      continue;
    }

    const key = periodEnd;
    if (!grouped.has(key)) {
      grouped.set(key, {
        period_end: periodEnd,
        announcement_dates: [],
        ai_capex_value: 0,
        source_series_id: periodEnd,
        noteParts: [],
        companies: new Set(),
      });
    }

    const bucket = grouped.get(key);
    bucket.ai_capex_value += capexValue;
    bucket.companies.add(company);
    bucket.announcement_dates.push(announcementDate);
    if (note) {
      bucket.noteParts.push(String(note).trim());
    }
  }

  const aggregated = [...grouped.values()]
    .sort((left, right) => left.period_end.localeCompare(right.period_end))
    .map((row) => ({
      ...row,
      company_count: row.companies.size,
      company_list: [...row.companies].map((value) => String(value).toUpperCase()).sort(),
    }))
    .filter((row) => !Number.isFinite(minCompanyCount) || row.company_count >= minCompanyCount)
    .filter((row) => requiredCompanies.every((company) => row.company_list.includes(company)))
    .map((row, index, allRows) => {
      const previousQuarter = index > 0 ? allRows[index - 1].ai_capex_value : null;
      const previousYearSameQuarter = index >= 4 ? allRows[index - 4].ai_capex_value : null;
      const qoq = previousQuarter && previousQuarter !== 0
        ? row.ai_capex_value / previousQuarter - 1
        : null;
      const yoy = previousYearSameQuarter && previousYearSameQuarter !== 0
        ? row.ai_capex_value / previousYearSameQuarter - 1
        : null;

      return {
        // The rollup is usable only after every required company has filed.
        trade_date: [...row.announcement_dates].sort().at(-1),
        period_end: row.period_end,
        ai_capex_value: row.ai_capex_value,
        ai_capex_qoq: qoq,
        ai_capex_yoy: yoy,
        ai_capex_regime_score: computeAiCapexRegimeScore(yoy, qoq),
        series_id: `${row.period_end}@${[...row.announcement_dates].sort().at(-1)}`,
        note: `company_count=${row.company_count}; companies=${row.company_list.join(",")}; required_companies=${requiredCompanies.join(",")}${row.noteParts.length > 0 ? ` | ${row.noteParts.join(" | ")}` : ""}`,
      };
    });

  return aggregated;
}

function mapFoundryProxyFactorRows(rows, loaded) {
  return rows.flatMap((row) => {
    const sourceSeriesId = getValueByAliases(row, ["series_id", "series", "source_series_id"]);
    const note = getValueByAliases(row, ["note", "memo"]);

    return [
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_tsmc_revenue_value",
        factorValue: toNumber(getValueByAliases(row, ["tsmc_revenue_value", "value", "revenue_value"])),
        factorUnit: "twd_mn",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_tsmc_revenue_mom",
        factorValue: toNumber(getValueByAliases(row, ["tsmc_revenue_mom", "mom", "revenue_mom"])),
        factorUnit: "ratio",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_tsmc_revenue_yoy",
        factorValue: toNumber(getValueByAliases(row, ["tsmc_revenue_yoy", "yoy", "revenue_yoy"])),
        factorUnit: "ratio",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_foundry_cycle_score",
        factorValue: toNumber(getValueByAliases(row, ["foundry_cycle_score", "cycle_score", "score"])),
        factorUnit: "score",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
    ].filter((item) => item.factor_value !== null);
  });
}

function mapMemoryFactorRows(rows, loaded) {
  return rows.flatMap((row) => {
    const sourceSeriesId = getValueByAliases(row, ["series_id", "series", "source_series_id"]);
    const note = getValueByAliases(row, ["note", "memo"]);

    return [
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_dram_price_spot",
        factorValue: toNumber(getValueByAliases(row, ["dram_price_spot", "dram_spot", "dram_price", "value"])),
        factorUnit: "usd",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_dram_price_return_5d",
        factorValue: toNumber(getValueByAliases(row, ["dram_price_return_5d", "dram_return_5d"])),
        factorUnit: "ratio",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_nand_price_spot",
        factorValue: toNumber(getValueByAliases(row, ["nand_price_spot", "nand_spot", "nand_price"])),
        factorUnit: "usd",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_nand_price_return_5d",
        factorValue: toNumber(getValueByAliases(row, ["nand_price_return_5d", "nand_return_5d"])),
        factorUnit: "ratio",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_hbm_supply_signal",
        factorValue: toNumber(getValueByAliases(row, ["hbm_supply_signal", "hbm_signal", "hbm_tightness_signal"])),
        factorUnit: "score",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
      buildExternalFactorRow({
        tradeDate: row.trade_date,
        factorKey: "semiconductor_memory_cycle_score",
        factorValue: toNumber(getValueByAliases(row, ["memory_cycle_score", "memory_regime_score", "memory_cycle_regime"])),
        factorUnit: "score",
        sourceName: loaded.source,
        sourceSeriesId,
        sourceMode: loaded.sourceMode,
        note,
      }),
    ].filter((item) => item.factor_value !== null);
  });
}

function loadEmbeddedTsmcBootstrapRows() {
  return enrichFoundryRows(
    TSMC_MONTHLY_REVENUE_BOOTSTRAP_ROWS.map((row) => ({
      ...row,
      note: "Fallback bootstrap derived from the official TSMC 2026 monthly revenue page.",
    })),
  );
}

function getFallbackSourceMode(prefix) {
  return getEnv(`${prefix}_FALLBACK_MODE`, "").trim().toLowerCase();
}

async function buildFallbackRows(prefix, baseDetail) {
  const fallbackMode = getFallbackSourceMode(prefix);

  if (!fallbackMode || fallbackMode === "none") {
    return null;
  }

  if (prefix === "SEMICONDUCTOR_FOUNDRY_PROXY" && fallbackMode === "embedded_tsmc_bootstrap") {
    if (String(getEnv("SEMICONDUCTOR_ALLOW_EMBEDDED_FALLBACK", "false")).toLowerCase() !== "true") {
      return {
        rows: [],
        source: "embedded://tsmc-monthly-revenue-bootstrap",
        sourceMode: fallbackMode,
        state: "planned",
        detail: `${baseDetail} Embedded TSMC bootstrap is disabled and cannot be used as a model input.`,
        fallbackUsed: false,
      };
    }

    return {
      rows: normalizeExternalRows(loadEmbeddedTsmcBootstrapRows()),
      source: "embedded://tsmc-monthly-revenue-bootstrap",
      sourceMode: fallbackMode,
      state: "completed",
      detail: `${baseDetail} Falling back to embedded TSMC bootstrap rows.`,
      fallbackUsed: true,
    };
  }

  if (fallbackMode === "db_table") {
    const loaded = await loadRowsFromDbTable(prefix);
    return {
      ...loaded,
      detail: `${baseDetail} Falling back to semiconductor_external_factor_daily. ${loaded.detail}`,
      fallbackUsed: true,
    };
  }

  return {
    rows: [],
    source: null,
    sourceMode: fallbackMode,
    state: "planned",
    detail: `${baseDetail} Fallback mode ${fallbackMode} is not supported for ${prefix}.`,
    fallbackUsed: false,
  };
}

async function loadExternalRows(prefix) {
  const sourceMode = getEnv(`${prefix}_SOURCE_MODE`, "csv").trim().toLowerCase();
  try {
    if (sourceMode === "db_table") {
      return await loadRowsFromDbTable(prefix);
    }

    if (sourceMode === "sec_companyfacts_rollup") {
      return await loadAiCapexRowsFromSec();
    }

    if (sourceMode === "company_csv_rollup") {
      const csvPath = getEnv(`${prefix}_CSV_PATH`, "").trim();
      if (!csvPath) {
        return {
          rows: [],
          source: null,
          state: "planned",
          detail: `${prefix}_CSV_PATH is missing.`,
          fallbackUsed: false,
        };
      }

      const text = await readFile(csvPath, "utf8");
      const parsedRows = parseCsv(text);
      const rows =
        prefix === "SEMICONDUCTOR_AI_CAPEX"
          ? aggregateAiCapexCompanyRows(parsedRows)
          : [];

      return {
        rows: normalizeExternalRows(rows),
        source: csvPath,
        sourceMode,
        state: "completed",
        detail: `Loaded company rollup CSV rows from ${csvPath}.`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "csv") {
      const csvPath = getEnv(`${prefix}_CSV_PATH`, "").trim();
      if (!csvPath) {
        return {
          rows: [],
          source: null,
          state: "planned",
          detail: `${prefix}_CSV_PATH is missing.`,
          fallbackUsed: false,
        };
      }

      const text = await readFile(csvPath, "utf8");
      return {
        rows: normalizeExternalRows(parseCsv(text)),
        source: csvPath,
        sourceMode,
        state: "completed",
        detail: `Loaded CSV rows from ${csvPath}.`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "json_api") {
      const url = getExternalSourceUrl(prefix);
      if (!url) {
        return {
          rows: [],
          source: null,
          state: "planned",
          detail: `${prefix}_URL or (${prefix}_ENDPOINT + SEMICONDUCTOR_DATA_BASE_URL) is missing.`,
          fallbackUsed: false,
        };
      }

      const payload = await fetchJson(url);
      return {
        rows: normalizeExternalRows(getNestedRows(payload)),
        source: url,
        sourceMode,
        state: "completed",
        detail: `Loaded JSON rows from ${url}.`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "http_json" || sourceMode === "official_ir_json") {
      const url = getExternalSourceUrl(prefix);
      if (!url) {
        return {
          rows: [],
          source: null,
          sourceMode,
          state: "planned",
          detail: `${prefix}_URL or (${prefix}_ENDPOINT + SEMICONDUCTOR_DATA_BASE_URL) is missing.`,
          fallbackUsed: false,
        };
      }

      const payload = await fetchJson(url);
      return {
        rows: normalizeExternalRows(getNestedRows(payload)),
        source: url,
        sourceMode,
        state: "completed",
        detail: `Loaded JSON rows from ${url}.`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "twse_openapi_monthly_revenue") {
      const url = getExternalSourceUrl(prefix) || "https://openapi.twse.com.tw/v1/opendata/t187ap05_L";
      const payload = await fetchJson(url, {
        headers: {
          "Accept": "application/json",
        },
      });
      const rows = prefix === "SEMICONDUCTOR_FOUNDRY_PROXY"
        ? parseTwseTsmcMonthlyRevenueRows(payload, url)
        : [];

      return {
        rows: normalizeExternalRows(rows),
        source: url,
        sourceMode,
        state: "completed",
        detail: `Loaded TSMC monthly revenue from TWSE OpenAPI. rows=${rows.length}`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "http_csv" || sourceMode === "official_ir_csv_url") {
      const url = getExternalSourceUrl(prefix);
      if (!url) {
        return {
          rows: [],
          source: null,
          sourceMode,
          state: "planned",
          detail: `${prefix}_URL or (${prefix}_ENDPOINT + SEMICONDUCTOR_DATA_BASE_URL) is missing.`,
          fallbackUsed: false,
        };
      }

      const text = await fetchText(url);
      return {
        rows: normalizeExternalRows(parseCsv(text)),
        source: url,
        sourceMode,
        state: "completed",
        detail: `Loaded CSV rows from ${url}.`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "official_ir_html") {
      const url = getExternalSourceUrl(prefix);
      if (!url) {
        return {
          rows: [],
          source: null,
          sourceMode,
          state: "planned",
          detail: `${prefix}_URL or (${prefix}_ENDPOINT + SEMICONDUCTOR_DATA_BASE_URL) is missing.`,
          fallbackUsed: false,
        };
      }

      const html = await fetchText(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
          Referer: "https://investor.tsmc.com/",
        },
      });
      const rows =
        prefix === "SEMICONDUCTOR_FOUNDRY_PROXY"
          ? parseTsmcMonthlyRevenueHtml(html, url)
          : [];

      return {
        rows: normalizeExternalRows(rows),
        source: url,
        sourceMode,
        state: "completed",
        detail: `Loaded HTML rows from ${url}.`,
        fallbackUsed: false,
      };
    }

    if (sourceMode === "official_ir_xlsx_url") {
      const url = getExternalSourceUrl(prefix);
      if (!url) {
        return {
          rows: [],
          source: null,
          sourceMode,
          state: "planned",
          detail: `${prefix}_URL or (${prefix}_ENDPOINT + SEMICONDUCTOR_DATA_BASE_URL) is missing.`,
          fallbackUsed: false,
        };
      }

      const rawRows = await loadRowsFromXlsxUrl(url);
      const rows =
        prefix === "SEMICONDUCTOR_FOUNDRY_PROXY"
          ? parseTsmcMonthlyRevenueXlsxRows(rawRows, url)
          : [];

      return {
        rows: normalizeExternalRows(rows),
        source: url,
        sourceMode,
        state: "completed",
        detail: `Loaded XLSX rows from ${url}.`,
        fallbackUsed: false,
      };
    }

    return {
      rows: [],
      source: null,
      sourceMode,
      state: "planned",
      detail: `${prefix}_SOURCE_MODE=${sourceMode} is not supported.`,
      fallbackUsed: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const fallback = await buildFallbackRows(prefix, `${prefix} primary source failed: ${message}`);
    if (fallback) {
      return fallback;
    }

    throw error;
  }
}

function findLatestRow(rows, tradeDate) {
  return rows
    .filter((row) => row.trade_date <= tradeDate)
    .sort((left, right) => right.trade_date.localeCompare(left.trade_date))[0] ?? null;
}

export async function collectSemiconductorAiCapexFactors(tradeDate) {
  let loaded;
  try {
    loaded = await loadExternalRows("SEMICONDUCTOR_AI_CAPEX");
  } catch (error) {
    return {
      collector: "collectSemiconductorAiCapexFactors",
      status: "warning",
      detail: error instanceof Error ? error.message : String(error),
      source: null,
      row: null,
      rows: [],
      eventRows: [],
    };
  }

  if (loaded.state !== "completed") {
    return buildPlannedResult("collectSemiconductorAiCapexFactors", loaded.detail, loaded.source);
  }

  const matched = findLatestRow(loaded.rows, tradeDate);
  if (!matched) {
    return {
      collector: "collectSemiconductorAiCapexFactors",
      status: "empty",
      detail: `No semiconductor AI CAPEX row found on or before ${tradeDate}.`,
      source: loaded.source,
      row: null,
      rows: mapAiCapexFactorRows(loaded.rows, loaded),
      eventRows: loaded.eventRows ?? [],
    };
  }

  const factorRows = mapAiCapexFactorRows(loaded.rows, loaded);
  return {
    collector: "collectSemiconductorAiCapexFactors",
    status: loaded.fallbackUsed ? "warning" : "completed",
    detail: `Semiconductor AI CAPEX factors loaded. source_date=${matched.trade_date} raw_rows=${factorRows.length}${loaded.fallbackUsed ? ` fallback=${loaded.sourceMode}` : ""} | ${loaded.detail}`,
    source: loaded.source,
    row: {
      trade_date: tradeDate,
      semiconductor_ai_capex_value: toNumber(
        getValueByAliases(matched, ["ai_capex_value", "value", "capex_value"]),
      ),
      semiconductor_ai_capex_yoy: toNumber(
        getValueByAliases(matched, ["ai_capex_yoy", "yoy", "capex_yoy"]),
      ),
      semiconductor_ai_capex_qoq: toNumber(
        getValueByAliases(matched, ["ai_capex_qoq", "qoq", "capex_qoq"]),
      ),
      semiconductor_ai_capex_regime_score: toNumber(
        getValueByAliases(matched, ["ai_capex_regime_score", "regime_score", "score"]),
      ),
      collected_at: new Date().toISOString(),
    },
    rows: factorRows,
    eventRows: loaded.eventRows ?? [],
  };
}

export async function collectSemiconductorFoundryProxyFactors(tradeDate) {
  let loaded;
  try {
    loaded = await loadExternalRows("SEMICONDUCTOR_FOUNDRY_PROXY");
  } catch (error) {
    return {
      collector: "collectSemiconductorFoundryProxyFactors",
      status: "warning",
      detail: error instanceof Error ? error.message : String(error),
      source: null,
      row: null,
      rows: [],
    };
  }

  if (loaded.state !== "completed") {
    return buildPlannedResult("collectSemiconductorFoundryProxyFactors", loaded.detail, loaded.source);
  }

  const matched = findLatestRow(loaded.rows, tradeDate);
  if (!matched) {
    return {
      collector: "collectSemiconductorFoundryProxyFactors",
      status: "empty",
      detail: `No semiconductor foundry proxy row found on or before ${tradeDate}.`,
      source: loaded.source,
      row: null,
      rows: mapFoundryProxyFactorRows(loaded.rows, loaded),
    };
  }

  const factorRows = mapFoundryProxyFactorRows(loaded.rows, loaded);
  return {
    collector: "collectSemiconductorFoundryProxyFactors",
    status: loaded.fallbackUsed ? "warning" : "completed",
    detail: `Semiconductor foundry proxy factors loaded. source_date=${matched.trade_date} raw_rows=${factorRows.length}${loaded.fallbackUsed ? ` fallback=${loaded.sourceMode}` : ""} | ${loaded.detail}`,
    source: loaded.source,
    row: {
      trade_date: tradeDate,
      semiconductor_tsmc_revenue_value: toNumber(
        getValueByAliases(matched, ["tsmc_revenue_value", "value", "revenue_value"]),
      ),
      semiconductor_tsmc_revenue_mom: toNumber(
        getValueByAliases(matched, ["tsmc_revenue_mom", "mom", "revenue_mom"]),
      ),
      semiconductor_tsmc_revenue_yoy: toNumber(
        getValueByAliases(matched, ["tsmc_revenue_yoy", "yoy", "revenue_yoy"]),
      ),
      semiconductor_foundry_cycle_score: toNumber(
        getValueByAliases(matched, ["foundry_cycle_score", "cycle_score", "score"]),
      ),
      collected_at: new Date().toISOString(),
    },
    rows: factorRows,
  };
}

export async function collectSemiconductorMemoryFactors(tradeDate) {
  let loaded;
  try {
    loaded = await loadExternalRows("SEMICONDUCTOR_MEMORY");
  } catch (error) {
    return {
      collector: "collectSemiconductorMemoryFactors",
      status: "warning",
      detail: error instanceof Error ? error.message : String(error),
      source: null,
      row: null,
      rows: [],
    };
  }

  if (loaded.state !== "completed") {
    return buildPlannedResult("collectSemiconductorMemoryFactors", loaded.detail, loaded.source);
  }

  const matched = findLatestRow(loaded.rows, tradeDate);
  if (!matched) {
    return {
      collector: "collectSemiconductorMemoryFactors",
      status: "empty",
      detail: `No semiconductor memory factor row found on or before ${tradeDate}.`,
      source: loaded.source,
      row: null,
      rows: mapMemoryFactorRows(loaded.rows, loaded),
    };
  }

  const factorRows = mapMemoryFactorRows(loaded.rows, loaded);
  return {
    collector: "collectSemiconductorMemoryFactors",
    status: loaded.fallbackUsed ? "warning" : "completed",
    detail: `Semiconductor memory factors loaded. source_date=${matched.trade_date} raw_rows=${factorRows.length}${loaded.fallbackUsed ? ` fallback=${loaded.sourceMode}` : ""} | ${loaded.detail}`,
    source: loaded.source,
    row: {
      trade_date: tradeDate,
      semiconductor_dram_price_spot: toNumber(
        getValueByAliases(matched, ["dram_price_spot", "dram_spot", "dram_price", "value"]),
      ),
      semiconductor_dram_price_return_5d: toNumber(
        getValueByAliases(matched, ["dram_price_return_5d", "dram_return_5d"]),
      ),
      semiconductor_nand_price_spot: toNumber(
        getValueByAliases(matched, ["nand_price_spot", "nand_spot", "nand_price"]),
      ),
      semiconductor_nand_price_return_5d: toNumber(
        getValueByAliases(matched, ["nand_price_return_5d", "nand_return_5d"]),
      ),
      semiconductor_hbm_supply_signal: toNumber(
        getValueByAliases(matched, ["hbm_supply_signal", "hbm_signal", "hbm_tightness_signal"]),
      ),
      semiconductor_memory_cycle_score: toNumber(
        getValueByAliases(matched, ["memory_cycle_score", "memory_regime_score", "memory_cycle_regime"]),
      ),
      collected_at: new Date().toISOString(),
    },
    rows: factorRows,
  };
}
