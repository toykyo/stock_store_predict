import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { getEnv } from "../lib/env.mjs";
import { computeReturn, fetchArrayBuffer, fetchText } from "../lib/http.mjs";

const KOREAN_DATE_HEADER = "\uAE30\uC900\uC77C";

function isEnabled(name, defaultValue = "false") {
  return String(getEnv(name, defaultValue)).toLowerCase() === "true";
}

function toNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).replace(/,/g, "").trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDateText(value) {
  const text = String(value ?? "").trim();
  if (!text) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }

  if (/^\d{4}\/\d{2}\/\d{2}$/.test(text)) {
    return text.replaceAll("/", "-");
  }

  if (/^\d{8}$/.test(text)) {
    return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString().slice(0, 10);
}

function dayDiff(laterDateText, earlierDateText) {
  const later = new Date(`${laterDateText}T00:00:00+09:00`);
  const earlier = new Date(`${earlierDateText}T00:00:00+09:00`);
  return Math.floor((later.getTime() - earlier.getTime()) / 86400000);
}

function splitCsvLine(line) {
  const tokens = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (char === "\"") {
      if (inQuotes && line[index + 1] === "\"") {
        current += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      tokens.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  tokens.push(current);
  return tokens.map((token) => token.trim());
}

function parseCsvTable(text) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]));
  });
}

function getLatestSeriesRows(rows, dateColumn, valueColumn, tradeDate) {
  return rows
    .map((row) => ({
      trade_date: parseDateText(row[dateColumn]),
      close: toNumber(row[valueColumn]),
    }))
    .filter((row) => row.trade_date && row.trade_date <= tradeDate && Number.isFinite(row.close))
    .sort((left, right) => right.trade_date.localeCompare(left.trade_date))
    .slice(0, 2);
}

function buildSeriesResult({
  collector,
  targetName,
  source,
  tradeDate,
  current,
  previous,
  closeKey,
  returnKey,
  observedDateKey,
  expectedIntervalDays = 7,
  staleAfterDays = 14,
}) {
  const ageDays = dayDiff(tradeDate, current.trade_date);
  const isStale = ageDays > staleAfterDays;
  const lagDetail = `current_date=${current.trade_date}${previous?.trade_date ? ` previous_date=${previous.trade_date}` : ""} lag_days=${ageDays}`;

  return {
    collector,
    status: isStale ? "warning" : "completed",
    detail: isStale
      ? `${targetName} latest observation is stale. ${lagDetail} expected_interval_days=${expectedIntervalDays} stale_after_days=${staleAfterDays}`
      : `${targetName} collected. ${lagDetail} expected_interval_days=${expectedIntervalDays}`,
    source,
    row: {
      trade_date: tradeDate,
      [closeKey]: current.close,
      [returnKey]: computeReturn(current.close, previous?.close ?? null),
      [observedDateKey]: current.trade_date,
      collected_at: new Date().toISOString(),
    },
  };
}

async function collectCsvSeries({
  collector,
  tradeDate,
  urlEnv,
  dateColumnEnv,
  valueColumnEnv,
  defaultDateColumn = "Date",
  defaultValueColumn = "Close",
  targetName,
  closeKey,
  returnKey,
  observedDateKey,
  expectedIntervalDays = 7,
  staleAfterDays = 14,
}) {
  const url = getEnv(urlEnv, "").trim();
  if (!url) {
    return {
      collector,
      status: "blocked",
      detail: `${urlEnv} is missing.`,
      source: "csv",
      row: null,
    };
  }

  const dateColumn = getEnv(dateColumnEnv, defaultDateColumn).trim() || defaultDateColumn;
  const valueColumn = getEnv(valueColumnEnv, defaultValueColumn).trim() || defaultValueColumn;
  const text = await fetchText(url);
  const rows = parseCsvTable(text);
  const [current, previous] = getLatestSeriesRows(rows, dateColumn, valueColumn, tradeDate);

  if (!current) {
    return {
      collector,
      status: "empty",
      detail: `${targetName} CSV returned no usable row on or before ${tradeDate}. date_column=${dateColumn} value_column=${valueColumn}`,
      source: url,
      row: null,
    };
  }

  return buildSeriesResult({
    collector,
    targetName,
    source: url,
    tradeDate,
    current,
    previous,
    closeKey,
    returnKey,
    observedDateKey,
    expectedIntervalDays,
    staleAfterDays,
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
      { cwd: process.cwd(), windowsHide: true },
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

async function loadRowsFromXlsxUrl(url, referer = null) {
  const tempRoot = await mkdtemp(path.join(tmpdir(), "freight-xlsx-"));
  const xlsxPath = path.join(tempRoot, "source.xlsx");
  const extractPath = path.join(tempRoot, "unzipped");

  try {
    const headers = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
      "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
    };
    if (referer) {
      headers.Referer = referer;
    }

    const buffer = Buffer.from(await fetchArrayBuffer(url, { headers }));
    await writeFile(xlsxPath, buffer);
    await runPowerShellExpandArchive(xlsxPath, extractPath);

    const workbookXmlPath = path.join(extractPath, "xl", "workbook.xml");
    const workbookXml = await readFile(workbookXmlPath, "utf8").catch(() => "");
    const sheetName = getEnv("SCFI_XLSX_SHEET_NAME", "").trim();
    let sheetFile = "sheet1.xml";

    if (sheetName && workbookXml) {
      const sheetMatches = [...workbookXml.matchAll(/<sheet[^>]+name="([^"]+)"[^>]+sheetId="(\d+)"/g)];
      const matchedSheet = sheetMatches.find((match) => String(match[1]).trim() === sheetName);
      if (matchedSheet) {
        sheetFile = `sheet${matchedSheet[2]}.xml`;
      }
    }

    const sharedStringsPath = path.join(extractPath, "xl", "sharedStrings.xml");
    const worksheetPath = path.join(extractPath, "xl", "worksheets", sheetFile);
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

async function collectXlsxSeries({
  collector,
  tradeDate,
  urlEnv,
  dateColumnEnv,
  valueColumnEnv,
  defaultDateColumn = KOREAN_DATE_HEADER,
  defaultValueColumn = "SCFI",
  targetName,
  closeKey,
  returnKey,
  observedDateKey,
  expectedIntervalDays = 7,
  staleAfterDays = 14,
}) {
  const url = getEnv(urlEnv, "").trim();
  if (!url) {
    return {
      collector,
      status: "blocked",
      detail: `${urlEnv} is missing.`,
      source: "xlsx",
      row: null,
    };
  }

  const referer = getEnv("SCFI_REFERER_URL", "").trim() || null;
  const rows = await loadRowsFromXlsxUrl(url, referer);
  const dateColumn = getEnv(dateColumnEnv, defaultDateColumn).trim() || defaultDateColumn;
  const valueColumn = getEnv(valueColumnEnv, defaultValueColumn).trim() || defaultValueColumn;
  const [current, previous] = getLatestSeriesRows(rows, dateColumn, valueColumn, tradeDate);

  if (!current) {
    return {
      collector,
      status: "empty",
      detail: `${targetName} XLSX returned no usable row on or before ${tradeDate}. date_column=${dateColumn} value_column=${valueColumn}`,
      source: url,
      row: null,
    };
  }

  return buildSeriesResult({
    collector,
    targetName,
    source: url,
    tradeDate,
    current,
    previous,
    closeKey,
    returnKey,
    observedDateKey,
    expectedIntervalDays,
    staleAfterDays,
  });
}

function stripHtml(text) {
  return String(text)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNlicScfiRows(html) {
  const rows = [];
  const rowMatches = [...String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];

  for (const rowMatch of rowMatches) {
    const cellMatches = [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)];
    const cells = cellMatches.map((cellMatch) => stripHtml(cellMatch[1]));
    if (cells.length < 2) {
      continue;
    }

    const dateText = parseDateText(cells[0]);
    const scfiValue = toNumber(cells[1]);
    if (dateText && Number.isFinite(scfiValue)) {
      rows.push({
        [KOREAN_DATE_HEADER]: dateText,
        SCFI: scfiValue,
      });
    }
  }

  if (rows.length > 0) {
    return rows;
  }

  const plainText = stripHtml(html);
  const dateMatches = [...plainText.matchAll(/\d{4}-\d{2}-\d{2}/g)].map((match) => match[0]);
  const numberMatches = [...plainText.matchAll(/\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\b/g)]
    .map((match) => match[0])
    .filter((value) => Number(value.replaceAll(",", "")) >= 100);

  const count = Math.min(dateMatches.length, numberMatches.length);
  return Array.from({ length: count }, (_, index) => ({
    [KOREAN_DATE_HEADER]: dateMatches[index],
    SCFI: numberMatches[index],
  }));
}

async function collectNlicHtmlScfi(tradeDate, expectedIntervalDays, staleAfterDays) {
  const url = getEnv("SCFI_HTML_URL", "https://www.nlic.go.kr/nlic/transInPortCt.action").trim();
  const html = await fetchText(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
      "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
    },
  });
  const rows = extractNlicScfiRows(html);
  const [current, previous] = getLatestSeriesRows(rows, KOREAN_DATE_HEADER, "SCFI", tradeDate);

  if (!current) {
    return {
      collector: "collectScfiFactors",
      status: "empty",
      detail: `SCFI HTML page returned no usable row on or before ${tradeDate}.`,
      source: url,
      row: null,
    };
  }

  return buildSeriesResult({
    collector: "collectScfiFactors",
    targetName: "SCFI",
    source: url,
    tradeDate,
    current,
    previous,
    closeKey: "scfi_close",
    returnKey: "scfi_return_1d",
    observedDateKey: "scfi_observed_date",
    expectedIntervalDays,
    staleAfterDays,
  });
}

export async function collectBdiFactors(tradeDate) {
  if (!isEnabled("BDI_ENABLED")) {
    return {
      collector: "collectBdiFactors",
      status: "planned",
      detail: "BDI_ENABLED=false",
      source: "bdi",
      row: null,
    };
  }

  const expectedIntervalDays = Number(getEnv("BDI_EXPECTED_UPDATE_INTERVAL_DAYS", "1")) || 1;
  const staleAfterDays = Number(getEnv("BDI_STALE_AFTER_DAYS", "5")) || 5;

  return collectCsvSeries({
    collector: "collectBdiFactors",
    tradeDate,
    urlEnv: "BDI_CSV_URL",
    dateColumnEnv: "BDI_CSV_DATE_COLUMN",
    valueColumnEnv: "BDI_CSV_VALUE_COLUMN",
      targetName: "BDI",
      closeKey: "bdi_close",
      returnKey: "bdi_return_1d",
      observedDateKey: "bdi_observed_date",
      expectedIntervalDays,
      staleAfterDays,
    });
}

export async function collectScfiFactors(tradeDate) {
  if (!isEnabled("SCFI_ENABLED")) {
    return {
      collector: "collectScfiFactors",
      status: "planned",
      detail: "SCFI_ENABLED=false",
      source: "scfi",
      row: null,
    };
  }

  const sourceMode = getEnv("SCFI_SOURCE_MODE", "html_nlic");
  const expectedIntervalDays = Number(getEnv("SCFI_EXPECTED_UPDATE_INTERVAL_DAYS", "7")) || 7;
  const staleAfterDays = Number(getEnv("SCFI_STALE_AFTER_DAYS", "14")) || 14;

  if (sourceMode === "csv") {
    return collectCsvSeries({
      collector: "collectScfiFactors",
      tradeDate,
      urlEnv: "SCFI_CSV_URL",
      dateColumnEnv: "SCFI_CSV_DATE_COLUMN",
      valueColumnEnv: "SCFI_CSV_VALUE_COLUMN",
      targetName: "SCFI",
      closeKey: "scfi_close",
      returnKey: "scfi_return_1d",
      observedDateKey: "scfi_observed_date",
      expectedIntervalDays,
      staleAfterDays,
    });
  }

  if (sourceMode === "xlsx_url") {
    return collectXlsxSeries({
      collector: "collectScfiFactors",
      tradeDate,
      urlEnv: "SCFI_XLSX_URL",
      dateColumnEnv: "SCFI_XLSX_DATE_COLUMN",
      valueColumnEnv: "SCFI_XLSX_VALUE_COLUMN",
      targetName: "SCFI",
      closeKey: "scfi_close",
      returnKey: "scfi_return_1d",
      observedDateKey: "scfi_observed_date",
      expectedIntervalDays,
      staleAfterDays,
    });
  }

  if (sourceMode === "html_nlic") {
    return collectNlicHtmlScfi(tradeDate, expectedIntervalDays, staleAfterDays);
  }

  return {
    collector: "collectScfiFactors",
    status: "blocked",
    detail: `Unsupported SCFI_SOURCE_MODE=${sourceMode}`,
    source: "scfi",
    row: null,
  };
}
