import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { computeReturn, fetchJson, fetchText } from "./lib/http.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

const KOREAN_DATE_HEADER = "\uAE30\uC900\uC77C";

function parseArgs(argv) {
  const args = {
    from: "2024-01-01",
    to: null,
    limitDates: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      continue;
    }

    const normalized = token.slice(2);
    const [key, inlineValue] = normalized.includes("=")
      ? normalized.split("=")
      : [normalized, null];
    const next = inlineValue ?? argv[index + 1];
    if (!next || (!inlineValue && next.startsWith("--"))) {
      continue;
    }

    if (key === "from" || key === "to" || key === "limitDates") {
      args[key] = next;
    }

    if (!inlineValue) {
      index += 1;
    }
  }

  args.limitDates = args.limitDates === null ? null : Number(args.limitDates);
  return args;
}

function toDateText(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(value);
  }

  const text = String(value).trim();
  const matched = text.match(/\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : text.slice(0, 10);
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

function toCompactMonth(dateText) {
  return dateText.replaceAll("-", "").slice(0, 6);
}

function shiftMonth(yearMonth, deltaMonths) {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(4, 6));
  const date = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function toNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).replaceAll(",", "").trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function stripHtml(html) {
  return String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNlicScfiRows(html) {
  const rows = [];
  const rowMatches = [...String(html ?? "").matchAll(/<tr[\s\S]*?<\/tr>/gi)];

  for (const match of rowMatches) {
    const rowHtml = match[0];
    const dateMatch = rowHtml.match(/(\d{4}-\d{2}-\d{2}|\d{8})/);
    const valueMatch = rowHtml.match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)/g);
    if (!dateMatch || !valueMatch || valueMatch.length === 0) {
      continue;
    }

    const dateText = parseDateText(dateMatch[1]);
    const numericValues = valueMatch
      .map((value) => toNumber(value))
      .filter((value) => Number.isFinite(value) && value >= 100);
    const scfiValue = numericValues.at(-1);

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

function buildScfiPayloadByTradeDate(tradeDates, rows) {
  const payloadByDate = new Map();
  for (const tradeDate of tradeDates) {
    const [current, previous] = getLatestSeriesRows(rows, KOREAN_DATE_HEADER, "SCFI", tradeDate);
    if (!current) {
      continue;
    }

    payloadByDate.set(tradeDate, {
      trade_date: tradeDate,
      scfi_close: current.close,
      scfi_return_1d: computeReturn(current.close, previous?.close ?? null),
      scfi_observed_date: current.trade_date,
      collected_at: new Date().toISOString(),
    });
  }
  return payloadByDate;
}

function shiftYearMonth(yearMonth, deltaYears) {
  const year = Number(yearMonth.slice(0, 4));
  const month = yearMonth.slice(4, 6);
  return `${String(year + deltaYears).padStart(4, "0")}${month}`;
}

async function fetchEcosMonthlySeries(config, fromDate, toDate) {
  if (!config.statCode || !config.itemCode1) {
    return [];
  }

  const baseUrl = getEnv("ECOS_BASE_URL", "https://ecos.bok.or.kr/api");
  const apiKey = getEnv("ECOS_API_KEY");
  const fromMonth = toCompactMonth(fromDate);
  const toMonth = toCompactMonth(toDate);
  const url = `${baseUrl}/StatisticSearch/${apiKey}/json/kr/1/500/${config.statCode}/M/${fromMonth}/${toMonth}/${config.itemCode1}/${config.itemCode2 ?? "?"}/${config.itemCode3 ?? "?"}`;
  const payload = await fetchJson(url);
  return (payload?.StatisticSearch?.row ?? [])
    .map((row) => ({
      month: String(row.TIME ?? "").slice(0, 6),
      value: toNumber(row.DATA_VALUE),
    }))
    .filter((row) => row.month && Number.isFinite(row.value))
    .sort((left, right) => left.month.localeCompare(right.month));
}

function getEcosSeriesConfig(prefix, defaults = {}) {
  return {
    statCode: getEnv(`${prefix}_STAT_CODE`, defaults.statCode ?? ""),
    itemCode1: getEnv(`${prefix}_ITEM_CODE1`, defaults.itemCode1 ?? ""),
    itemCode2: getEnv(`${prefix}_ITEM_CODE2`, defaults.itemCode2 ?? "?"),
    itemCode3: getEnv(`${prefix}_ITEM_CODE3`, defaults.itemCode3 ?? "?"),
  };
}

function buildMonthlyCarryMap(tradeDates, monthlyRows, valueBuilder) {
  const payloadByDate = new Map();
  let pointer = 0;
  let current = null;

  for (const tradeDate of tradeDates) {
    const monthKey = toCompactMonth(tradeDate);
    while (pointer < monthlyRows.length && monthlyRows[pointer].month <= monthKey) {
      current = monthlyRows[pointer];
      pointer += 1;
    }

    if (!current) {
      continue;
    }

    const value = valueBuilder(current, monthlyRows);
    if (value !== undefined) {
      payloadByDate.set(tradeDate, value);
    }
  }

  return payloadByDate;
}

function buildReleasedMonthlyCarryMap(tradeDates, monthlyRows, valueBuilder, releaseLagMonths = 1) {
  const byMonth = new Map(monthlyRows.map((row) => [row.month, row]));
  return new Map(tradeDates.map((tradeDate) => {
    const releaseMonth = shiftMonth(toCompactMonth(tradeDate), -releaseLagMonths);
    const current = byMonth.get(releaseMonth) ?? null;
    return [tradeDate, current ? valueBuilder(current, monthlyRows) : null];
  }));
}

async function getTradeDates(client, fromDate, toDate) {
  const result = await client.query(
    `
      select distinct trade_date
      from stock_daily_snapshot
      where trade_date between $1::date and $2::date
      order by trade_date
    `,
    [fromDate, toDate],
  );

  return result.rows.map((row) => toDateText(row.trade_date));
}

async function getLatestAvailableTradeDate(client) {
  const result = await client.query(`select max(trade_date) as trade_date from stock_daily_snapshot`);
  return toDateText(result.rows[0]?.trade_date);
}

async function run() {
  const args = parseArgs(process.argv.slice(2));

  const result = await withClient(async (client) => {
    const toDate = args.to ?? await getLatestAvailableTradeDate(client);
    const tradeDates = await getTradeDates(client, args.from, toDate);
    const targetTradeDates = args.limitDates ? tradeDates.slice(0, args.limitDates) : tradeDates;

    const scfiUrl = getEnv("SCFI_HTML_URL", "https://www.nlic.go.kr/nlic/transInPortCt.action").trim();
    const scfiHtml = await fetchText(scfiUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
      },
    });
    const scfiRows = extractNlicScfiRows(scfiHtml);
    const scfiPayloadByDate = buildScfiPayloadByTradeDate(targetTradeDates, scfiRows);

    const krExportRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_EXPORT"), args.from, toDate);
    const krConsumerRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_CONSUMER_SENTIMENT"), args.from, toDate);
    const krLeadingRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_LEADING_INDEX"), args.from, toDate);
    const krUnemploymentRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_UNEMPLOYMENT"), args.from, toDate);
    const krManufacturingRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_MANUFACTURING_BSI"), args.from, toDate);
    const krBaseRateRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_BASE_RATE", { statCode: "722Y001", itemCode1: "0101000" }), args.from, toDate);
    const krCpiRows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_CPI", { statCode: "901Y009", itemCode1: "0" }), args.from, toDate);
    const krM2Rows = await fetchEcosMonthlySeries(getEcosSeriesConfig("ECOS_KR_M2", { statCode: "161Y005", itemCode1: "BBHS00" }), args.from, toDate);

    const exportMap = buildMonthlyCarryMap(targetTradeDates, krExportRows, (current, allRows) => {
      const previousYearMonth = shiftYearMonth(current.month, -1);
      const previousYear = allRows.find((row) => row.month === previousYearMonth);
      return previousYear && previousYear.value !== 0 ? computeReturn(current.value, previousYear.value) : null;
    });
    const consumerMap = buildMonthlyCarryMap(targetTradeDates, krConsumerRows, (current) => current.value);
    const leadingMap = buildMonthlyCarryMap(targetTradeDates, krLeadingRows, (current) => current.value);
    const unemploymentMap = buildMonthlyCarryMap(targetTradeDates, krUnemploymentRows, (current) => current.value / 100);
    const manufacturingMap = buildMonthlyCarryMap(targetTradeDates, krManufacturingRows, (current) => current.value);
    const baseRateMap = buildMonthlyCarryMap(targetTradeDates, krBaseRateRows, (current) => current.value / 100);
    const cpiMap = buildReleasedMonthlyCarryMap(targetTradeDates, krCpiRows, (current, rows) => {
      const prior = rows.find((row) => row.month === shiftYearMonth(current.month, -1));
      return prior && prior.value !== 0 ? computeReturn(current.value, prior.value) : null;
    });
    const m2Map = buildReleasedMonthlyCarryMap(targetTradeDates, krM2Rows, (current, rows) => {
      const prior = rows.find((row) => row.month === shiftYearMonth(current.month, -1));
      return prior && prior.value !== 0 ? computeReturn(current.value, prior.value) : null;
    });

    let upserted = 0;
    for (const tradeDate of targetTradeDates) {
      const payload = {
        trade_date: tradeDate,
        ...(scfiPayloadByDate.get(tradeDate) ?? {}),
      };

      if (exportMap.has(tradeDate)) {
        payload.kr_export_yoy = exportMap.get(tradeDate);
      }
      if (consumerMap.has(tradeDate)) {
        payload.kr_consumer_sentiment = consumerMap.get(tradeDate);
      }
      if (leadingMap.has(tradeDate)) {
        payload.kr_leading_index_cycle = leadingMap.get(tradeDate);
      }
      if (unemploymentMap.has(tradeDate)) {
        payload.kr_unemployment_rate = unemploymentMap.get(tradeDate);
      }
      if (manufacturingMap.has(tradeDate)) {
        payload.kr_manufacturing_bsi = manufacturingMap.get(tradeDate);
      }
      if (baseRateMap.has(tradeDate)) {
        payload.kr_base_rate = baseRateMap.get(tradeDate);
      }
      if (cpiMap.get(tradeDate) !== null) payload.kr_cpi_yoy = cpiMap.get(tradeDate);
      if (m2Map.get(tradeDate) !== null) payload.kr_m2_yoy = m2Map.get(tradeDate);

      const keys = Object.keys(payload).filter((key) => key !== "trade_date");
      if (keys.length === 0) {
        continue;
      }

      await upsertMarketDailyFactors(client, payload);
      upserted += 1;
    }

    const refreshCounts = await refreshMacroLayer(client);
    return {
      fromDate: args.from,
      toDate,
      tradeDateCount: targetTradeDates.length,
      upserted,
      scfiHistoryCount: scfiRows.length,
      ecosMonthlyCounts: {
        krExport: krExportRows.length,
        krConsumer: krConsumerRows.length,
        krLeading: krLeadingRows.length,
        krUnemployment: krUnemploymentRows.length,
        krManufacturing: krManufacturingRows.length,
      },
      refreshCounts,
    };
  });

  console.log(JSON.stringify(result, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
