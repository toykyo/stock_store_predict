import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchJson, fetchText, asDecimalPercent } from "./lib/http.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      continue;
    }
    const key = token.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = "true";
      continue;
    }
    args[key] = next;
    index += 1;
  }
  return args;
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeWhitespace(value) {
  return String(value ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&rsquo;|&#8217;|&#x2019;/gi, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith("your-");
}

function toAbsoluteUrl(url, baseUrl) {
  if (!url) {
    return null;
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  return new URL(url, baseUrl).toString();
}

function getNbsIndexUrls() {
  const pageCount = Math.max(1, Number(getEnv("CHINA_MACRO_NBS_MAX_PAGES", "24")) || 24);
  const baseUrl = getEnv(
    "CHINA_MACRO_NBS_PRESS_RELEASE_BASE_URL",
    "https://www.stats.gov.cn/english/PressRelease",
  ).replace(/\/$/, "");
  return {
    baseUrl,
    urls: Array.from({ length: pageCount }, (_, index) => `${baseUrl}/index_${index + 1}.html`),
  };
}

function extractPmiEntriesFromIndexHtml(html, indexUrl) {
  return [...html.matchAll(
    /<a[^>]+href="([^"]+)"[^>]*>\s*(?:\d+\.)?\s*([^<]*Purchasing Managers[^<]*Index for ([A-Za-z]+) (\d{4}))\s*<\/a>\s*<span>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/gi,
  )].map((match) => ({
    url: toAbsoluteUrl(match[1], indexUrl),
    titleText: match[2],
    releaseDate: match[5],
  }));
}

function extractSingleReleaseEntriesFromIndexHtml(html, indexUrl, titlePattern) {
  const itemBlocks = [...html.matchAll(/<li>\s*<a[\s\S]*?<\/li>/gsi)].map((match) => match[0]);
  return itemBlocks
    .map((block) => {
      const hrefMatch = block.match(/href="([^"]+)"/i);
      const titleMatch = block.match(/title="([^"]+)"/i);
      const dateMatch = block.match(/<span>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/i);
      return {
        url: toAbsoluteUrl(hrefMatch?.[1] ?? null, indexUrl),
        titleText: titleMatch?.[1] ?? null,
        releaseDate: dateMatch?.[1] ?? null,
      };
    })
    .filter((entry) => entry.titleText && titlePattern.test(entry.titleText));
}

function extractManufacturingPmi(text) {
  const matched = text.match(/manufacturing industry was\s+(-?\d+(?:\.\d+)?)%/i);
  return matched ? toNumber(matched[1]) : null;
}

function extractNonManufacturingPmi(text) {
  const matched = text.match(/non-manufacturing business activity index was\s+(-?\d+(?:\.\d+)?)%/i);
  return matched ? toNumber(matched[1]) : null;
}

function extractChinaCpiYoy(text) {
  const matched = text.match(/Consumer Price Index \(CPI\) increased by\s+(-?\d+(?:\.\d+)?)% year on year/i);
  return matched ? toNumber(matched[1]) : null;
}

function extractChinaPpiYoy(text) {
  const matched = text.match(/producer price index for industrial products \(PPI\) increased by\s+(-?\d+(?:\.\d+)?)% year on year/i);
  return matched ? toNumber(matched[1]) : null;
}

function uniqueByUrl(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    if (!entry.url || seen.has(entry.url)) {
      return false;
    }
    seen.add(entry.url);
    return true;
  });
}

async function fetchAlphaVantageDailySeries(symbol) {
  const apiKey = getEnv("ALPHAVANTAGE_API_KEY");
  const baseUrl = getEnv("ALPHAVANTAGE_BASE_URL", "https://www.alphavantage.co");
  if (!isConfigured(apiKey) || !symbol) {
    return [];
  }

  const url = new URL("/query", baseUrl);
  url.searchParams.set("function", "TIME_SERIES_DAILY");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("outputsize", "full");
  url.searchParams.set("apikey", apiKey);

  const payload = await fetchJson(url.toString());
  const timeSeries = payload["Time Series (Daily)"] ?? {};
  return Object.entries(timeSeries)
    .map(([date, row]) => ({
      date,
      close: Number(row?.["4. close"] ?? null),
    }))
    .filter((row) => Number.isFinite(row.close))
    .sort((left, right) => left.date.localeCompare(right.date));
}

async function fetchFredSeries(seriesId, startDate, endDate) {
  const apiKey = getEnv("FRED_API_KEY");
  const baseUrl = getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred");
  if (!isConfigured(apiKey) || !seriesId) {
    return [];
  }

  const url = new URL(`${baseUrl}/series/observations`);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", startDate);
  url.searchParams.set("observation_end", endDate);
  url.searchParams.set("sort_order", "asc");

  const payload = await fetchJson(url.toString());
  return (payload.observations ?? [])
    .filter((row) => row.value !== ".")
    .map((row) => ({
      date: row.date,
      value: toNumber(row.value),
    }))
    .filter((row) => row.value !== null);
}

function assignLatestSeriesValue(tradeDates, releases, valueSelector) {
  const sortedReleases = [...releases].sort((left, right) => left.releaseDate.localeCompare(right.releaseDate));
  const result = new Map();
  let pointer = 0;
  let current = null;

  for (const tradeDate of tradeDates) {
    while (pointer < sortedReleases.length && sortedReleases[pointer].releaseDate <= tradeDate) {
      current = sortedReleases[pointer];
      pointer += 1;
    }

    const value = current ? valueSelector(current) : null;
    result.set(tradeDate, value);
  }

  return result;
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

  return result.rows.map((row) => {
    if (row.trade_date instanceof Date) {
      return row.trade_date.toISOString().slice(0, 10);
    }
    return String(row.trade_date).slice(0, 10);
  });
}

async function buildChinaMacroBackfill(tradeDates) {
  if (tradeDates.length === 0) {
    return new Map();
  }

  const fromDate = tradeDates[0];
  const toDate = tradeDates[tradeDates.length - 1];
  const payloadByDate = new Map(tradeDates.map((tradeDate) => [tradeDate, { trade_date: tradeDate }]));

  const { urls } = getNbsIndexUrls();
  const indexPages = await Promise.all(urls.map(async (url) => ({ url, html: await fetchText(url) })));

  const pmiEntries = uniqueByUrl(indexPages.flatMap(({ url, html }) => extractPmiEntriesFromIndexHtml(html, url)))
    .filter((entry) => entry.releaseDate >= fromDate && entry.releaseDate <= toDate);
  const cpiEntries = uniqueByUrl(
    indexPages.flatMap(({ url, html }) => extractSingleReleaseEntriesFromIndexHtml(html, url, /Consumer Price Index/i)),
  ).filter((entry) => entry.releaseDate >= fromDate && entry.releaseDate <= toDate);
  const ppiEntries = uniqueByUrl(
    indexPages.flatMap(({ url, html }) => extractSingleReleaseEntriesFromIndexHtml(html, url, /Industrial Producer Price Indexes/i)),
  ).filter((entry) => entry.releaseDate >= fromDate && entry.releaseDate <= toDate);

  const pmiReleases = [];
  for (const entry of pmiEntries) {
    const html = await fetchText(entry.url);
    const text = normalizeWhitespace(html);
    pmiReleases.push({
      releaseDate: entry.releaseDate,
      manufacturing: extractManufacturingPmi(text),
      nonManufacturing: extractNonManufacturingPmi(text),
    });
  }

  const cpiReleases = [];
  for (const entry of cpiEntries) {
    const html = await fetchText(entry.url);
    const text = normalizeWhitespace(html);
    const value = extractChinaCpiYoy(text);
    if (value !== null) {
      cpiReleases.push({
        releaseDate: entry.releaseDate,
        value: asDecimalPercent(value),
      });
    }
  }

  const ppiReleases = [];
  for (const entry of ppiEntries) {
    const html = await fetchText(entry.url);
    const text = normalizeWhitespace(html);
    const value = extractChinaPpiYoy(text);
    if (value !== null) {
      ppiReleases.push({
        releaseDate: entry.releaseDate,
        value: asDecimalPercent(value),
      });
    }
  }

  const manufacturingByDate = assignLatestSeriesValue(tradeDates, pmiReleases, (row) => row.manufacturing);
  const nonManufacturingByDate = assignLatestSeriesValue(tradeDates, pmiReleases, (row) => row.nonManufacturing);
  const cpiByDate = assignLatestSeriesValue(tradeDates, cpiReleases, (row) => row.value);
  const ppiByDate = assignLatestSeriesValue(tradeDates, ppiReleases, (row) => row.value);

  const usdcnySeriesId = getEnv("CHINA_MACRO_USDCNY_SERIES_ID", "");
  const usdcnySeries = await fetchFredSeries(usdcnySeriesId, fromDate, toDate);
  const usdcnyByDate = assignLatestSeriesValue(
    tradeDates,
    usdcnySeries.map((row) => ({ releaseDate: row.date, value: row.value })),
    (row) => row.value,
  );

  for (const tradeDate of tradeDates) {
    const payload = payloadByDate.get(tradeDate);
    payload.china_pmi_manufacturing = manufacturingByDate.get(tradeDate) ?? undefined;
    payload.china_pmi_non_manufacturing = nonManufacturingByDate.get(tradeDate) ?? undefined;
    payload.china_cpi_yoy = cpiByDate.get(tradeDate) ?? undefined;
    payload.china_ppi_yoy = ppiByDate.get(tradeDate) ?? undefined;
    payload.china_usdcny_close = usdcnyByDate.get(tradeDate) ?? undefined;
  }

  return payloadByDate;
}

async function applyChinaProxyBackfill(payloadByDate, tradeDates) {
  const symbols = String(getEnv("ALPHAVANTAGE_CHINA_PROXY_SYMBOLS", ""))
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  const activeSymbol = symbols[0] ?? null;
  if (!activeSymbol) {
    return;
  }

  const series = await fetchAlphaVantageDailySeries(activeSymbol);
  const observations = series.map((row, index) => ({
    ...row,
    previousClose: index > 0 ? series[index - 1].close : null,
  }));
  const byDate = assignLatestSeriesValue(
    tradeDates,
    observations.map((row) => ({ releaseDate: row.date, ...row })),
    (row) => row,
  );

  for (const tradeDate of tradeDates) {
    const payload = payloadByDate.get(tradeDate);
    const row = byDate.get(tradeDate);
    if (!row) {
      continue;
    }
    payload.china_proxy_close = row.close;
    payload.china_proxy_return_1d =
      Number.isFinite(row.previousClose) && row.previousClose !== 0
        ? row.close / row.previousClose - 1
        : undefined;
  }
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const fromDate = args.from ?? "2024-01-01";
  const toDate = args.to ?? new Date().toISOString().slice(0, 10);

  await withClient(async (client) => {
    const tradeDates = await getTradeDates(client, fromDate, toDate);
    const payloadByDate = await buildChinaMacroBackfill(tradeDates);
    await applyChinaProxyBackfill(payloadByDate, tradeDates);

    let upserted = 0;
    for (const tradeDate of tradeDates) {
      const payload = payloadByDate.get(tradeDate);
      const columns = Object.keys(payload).filter((key) => key !== "trade_date" && payload[key] !== undefined);
      if (columns.length === 0) {
        continue;
      }
      await upsertMarketDailyFactors(client, payload);
      upserted += 1;
    }

    const refreshCounts = await refreshMacroLayer(client);
    console.log(JSON.stringify({
      fromDate,
      toDate,
      tradeDateCount: tradeDates.length,
      upserted,
      refreshCounts,
    }, null, 2));
  });
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
