import { getEnv } from "../lib/env.mjs";
import { asDecimalPercent, fetchJson, sleep, toCompactDate } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !value.startsWith("your-");
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(String(value).replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeDate(value) {
  if (!value || String(value).length !== 8) {
    return null;
  }

  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

async function fetchKrx(url, tradeDate) {
  const apiKey = getEnv("KRX_API_KEY");
  if (!isConfigured(apiKey) || !url) {
    return null;
  }

  const configuredRetries = Number(getEnv("KRX_TRANSIENT_RETRY_COUNT", "1"));
  const configuredBackoff = Number(getEnv("KRX_TRANSIENT_RETRY_BACKOFF_MS", "10000"));
  const retries = Number.isFinite(configuredRetries) && configuredRetries >= 0 ? Math.min(3, Math.floor(configuredRetries)) : 1;
  const backoffMs = Number.isFinite(configuredBackoff) && configuredBackoff >= 0 ? configuredBackoff : 10000;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetchJson(url, {
        method: "POST",
        headers: {
          AUTH_KEY: apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ basDd: toCompactDate(tradeDate) }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const transient = /HTTP (429|5\d\d)\b|fetch failed|ECONNRESET|ETIMEDOUT|AbortError/i.test(message)
        || error instanceof SyntaxError;
      if (!transient || attempt >= retries) throw error;
      console.warn(`[krx] transient response; retry ${attempt + 1}/${retries} path=${new URL(url).pathname}`);
      await sleep(backoffMs * (attempt + 1));
    }
  }
}

async function fetchKrxSequential(urls, tradeDate, delayMs = 120) {
  const payloads = [];

  for (let index = 0; index < urls.length; index += 1) {
    payloads.push(await fetchKrx(urls[index], tradeDate));
    if (index < urls.length - 1) {
      await sleep(delayMs);
    }
  }

  return payloads;
}

function getEmptyRetryCount() {
  const configured = Number(getEnv("KRX_EMPTY_RETRY_COUNT", "2"));
  return Number.isFinite(configured) && configured >= 0 ? configured : 2;
}

function getEmptyRetryBackoffMs() {
  const configured = Number(getEnv("KRX_EMPTY_RETRY_BACKOFF_MS", "5000"));
  return Number.isFinite(configured) && configured > 0 ? configured : 5000;
}

async function retryOnEmptyRows(fetchRows) {
  const maxRetries = getEmptyRetryCount();
  const backoffMs = getEmptyRetryBackoffMs();

  let lastRows = [];
  let attempts = 0;

  while (attempts <= maxRetries) {
    attempts += 1;
    lastRows = await fetchRows();
    if (lastRows.length > 0 || attempts > maxRetries) {
      return {
        rows: lastRows,
        attempts,
      };
    }

    await sleep(backoffMs);
  }

  return {
    rows: lastRows,
    attempts,
  };
}

function pending(collector, detail) {
  return {
    collector,
    status: "pending",
    detail,
    source: getEnv("KRX_OPEN_API_BASE_URL", "https://openapi.krx.co.kr"),
    row: null,
    rows: [],
  };
}

function mapMasterRows(payload) {
  return (payload?.OutBlock_1 ?? []).map((item) => ({
    ticker: item.ISU_SRT_CD,
    isin: item.ISU_CD,
    market: item.MKT_TP_NM,
    name_kr: item.ISU_NM,
    name_en: item.ISU_ENG_NM || null,
    corp_name: item.ISU_ABBRV || item.ISU_NM,
    security_group_name: item.SECGRP_NM || null,
    market_segment_name: item.SECT_TP_NM || null,
    security_type_name: item.KIND_STKCERT_TP_NM || null,
    listing_date: normalizeDate(item.LIST_DD),
    par_value: toNumber(item.PARVAL),
    shares_outstanding: toNumber(item.LIST_SHRS),
    status: "active",
  }));
}

function mapStockDailyRows(payload, tradeDate) {
  return (payload?.OutBlock_1 ?? []).map((item) => ({
    trade_date: normalizeDate(item.BAS_DD) ?? tradeDate,
    ticker: item.ISU_CD,
    market: item.MKT_NM,
    name_kr: item.ISU_NM,
    market_segment_name: item.SECT_TP_NM || null,
    open_price: toNumber(item.TDD_OPNPRC),
    high_price: toNumber(item.TDD_HGPRC),
    low_price: toNumber(item.TDD_LWPRC),
    close_price: toNumber(item.TDD_CLSPRC),
    change_price: toNumber(item.CMPPREVDD_PRC),
    change_rate: asDecimalPercent(item.FLUC_RT),
    volume: toNumber(item.ACC_TRDVOL),
    trading_value: toNumber(item.ACC_TRDVAL),
    market_cap: toNumber(item.MKTCAP),
    shares_outstanding: toNumber(item.LIST_SHRS),
    // The current KRX Open API stock-daily payload does not expose stock-level
    // investor net buy or foreign ownership fields. Leave them null until an
    // additional official source is connected.
    foreign_ownership_rate: null,
    investor_net_buy_foreign: null,
    investor_net_buy_inst: null,
    investor_net_buy_retail: null,
    collected_at: new Date().toISOString(),
  })).filter((row) => row.ticker && row.close_price !== null);
}

function findIndexRow(rows, names) {
  return rows.find((row) => names.includes(row.IDX_NM) && row.CLSPRC_IDX !== "") ?? null;
}

function hasMarketFactorValues(row) {
  return [
    row.kospi_close,
    row.kospi_return_1d,
    row.kosdaq_close,
    row.kosdaq_return_1d,
    row.market_total_trading_value,
  ].some((value) => value !== null && value !== undefined);
}

function mapIndexRowsToMarketFactors(kospiPayload, kosdaqPayload, tradeDate) {
  const kospiRows = kospiPayload?.OutBlock_1 ?? [];
  const kosdaqRows = kosdaqPayload?.OutBlock_1 ?? [];

  const kospi = findIndexRow(kospiRows, ["\uCF54\uC2A4\uD53C", "\uCF54\uC2A4\uD53C\uC9C0\uC218"]);
  const kosdaq = findIndexRow(kosdaqRows, ["\uCF54\uC2A4\uB2E5", "\uCF54\uC2A4\uB2E5\uC9C0\uC218", "\uCF54\uC2A4\uB2E5(\uC678\uAD6D\uC8FC\uD3EC\uD568)"]);

  return {
    trade_date: tradeDate,
    kospi_close: kospi ? toNumber(kospi.CLSPRC_IDX) : undefined,
    kospi_return_1d: kospi ? asDecimalPercent(kospi.FLUC_RT) : undefined,
    kosdaq_close: kosdaq ? toNumber(kosdaq.CLSPRC_IDX) : undefined,
    kosdaq_return_1d: kosdaq ? asDecimalPercent(kosdaq.FLUC_RT) : undefined,
    kosdaq_excess_return_vs_kospi: kospi && kosdaq
      ? asDecimalPercent(Number(kosdaq.FLUC_RT) - Number(kospi.FLUC_RT))
      : undefined,
    market_total_trading_value: (toNumber(kospi?.ACC_TRDVAL) ?? 0) + (toNumber(kosdaq?.ACC_TRDVAL) ?? 0),
    collected_at: new Date().toISOString(),
  };
}

export async function collectStockMaster(tradeDate) {
  const kospiUrl = getEnv("KRX_STOCK_MASTER_KOSPI_URL");
  const kosdaqUrl = getEnv("KRX_STOCK_MASTER_KOSDAQ_URL");

  if (!isConfigured(getEnv("KRX_API_KEY")) || !kospiUrl || !kosdaqUrl) {
    return pending(
      "collectStockMaster",
      "KRX stock master collector is waiting for KRX_API_KEY, KRX_STOCK_MASTER_KOSPI_URL, and KRX_STOCK_MASTER_KOSDAQ_URL.",
    );
  }

  const result = await retryOnEmptyRows(async () => {
    const [kospiPayload, kosdaqPayload] = await fetchKrxSequential([kospiUrl, kosdaqUrl], tradeDate);
    return [...mapMasterRows(kospiPayload), ...mapMasterRows(kosdaqPayload)];
  });
  const rows = result.rows;

  return {
    collector: "collectStockMaster",
    status: rows.length > 0 ? "completed" : "empty",
    detail: `KRX stock master rows fetched: ${rows.length}${result.attempts > 1 ? ` (attempts=${result.attempts})` : ""}`,
    source: getEnv("KRX_OPEN_API_BASE_URL", "https://openapi.krx.co.kr"),
    row: null,
    rows,
  };
}

export async function collectMarketFactors(tradeDate) {
  const kospiUrl = getEnv("KRX_MARKET_INDEX_KOSPI_URL");
  const kosdaqUrl = getEnv("KRX_MARKET_INDEX_KOSDAQ_URL");
  if (!isConfigured(getEnv("KRX_API_KEY")) || !kospiUrl || !kosdaqUrl) {
    return pending(
      "collectMarketFactors",
      "KRX market factor collector is waiting for KRX_API_KEY, KRX_MARKET_INDEX_KOSPI_URL, and KRX_MARKET_INDEX_KOSDAQ_URL.",
    );
  }

  const [kospiPayload, kosdaqPayload] = await fetchKrxSequential([kospiUrl, kosdaqUrl], tradeDate);
  const row = mapIndexRowsToMarketFactors(kospiPayload, kosdaqPayload, tradeDate);
  return {
    collector: "collectMarketFactors",
    status: hasMarketFactorValues(row) ? "completed" : "empty",
    detail: hasMarketFactorValues(row)
      ? "KRX market index payload fetched and mapped."
      : "KRX market index payload returned no market rows.",
    source: getEnv("KRX_OPEN_API_BASE_URL", "https://openapi.krx.co.kr"),
    row,
    rows: [],
  };
}

export async function collectStockDailySnapshot(tradeDate) {
  const kospiUrl = getEnv("KRX_STOCK_DAILY_KOSPI_URL");
  const kosdaqUrl = getEnv("KRX_STOCK_DAILY_KOSDAQ_URL");

  if (!isConfigured(getEnv("KRX_API_KEY")) || !kospiUrl || !kosdaqUrl) {
    return pending(
      "collectStockDailySnapshot",
      "KRX stock snapshot collector is waiting for KRX_API_KEY, KRX_STOCK_DAILY_KOSPI_URL, and KRX_STOCK_DAILY_KOSDAQ_URL.",
    );
  }

  const result = await retryOnEmptyRows(async () => {
    const payloads = await fetchKrxSequential([kospiUrl, kosdaqUrl], tradeDate);
    return payloads.flatMap((payload) => mapStockDailyRows(payload, tradeDate));
  });
  const rows = result.rows;

  return {
    collector: "collectStockDailySnapshot",
    status: rows.length > 0 ? "completed" : "empty",
    detail: `KRX stock daily rows fetched: ${rows.length}${result.attempts > 1 ? ` (attempts=${result.attempts})` : ""}`,
    source: getEnv("KRX_OPEN_API_BASE_URL", "https://openapi.krx.co.kr"),
    row: null,
    rows,
  };
}
