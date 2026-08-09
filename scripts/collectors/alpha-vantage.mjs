import { getEnv } from "../lib/env.mjs";
import { computeReturn, fetchJson } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !value.startsWith("your-");
}

function getChinaProxySymbols() {
  return String(getEnv("ALPHAVANTAGE_CHINA_PROXY_SYMBOLS", ""))
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
}

async function fetchDailySeries(symbol, tradeDate) {
  const apiKey = getEnv("ALPHAVANTAGE_API_KEY");
  const baseUrl = getEnv("ALPHAVANTAGE_BASE_URL", "https://www.alphavantage.co");
  if (!isConfigured(apiKey) || !symbol) {
    return null;
  }

  const url = new URL("/query", baseUrl);
  url.searchParams.set("function", "TIME_SERIES_DAILY");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("outputsize", "compact");
  url.searchParams.set("apikey", apiKey);

  const payload = await fetchJson(url.toString());
  const timeSeries = payload["Time Series (Daily)"] ?? null;
  if (!timeSeries || typeof timeSeries !== "object") {
    return null;
  }

  const orderedDates = Object.keys(timeSeries)
    .filter((date) => date <= tradeDate)
    .sort((left, right) => right.localeCompare(left));
  const [currentDate, previousDate] = orderedDates;
  if (!currentDate) {
    return null;
  }

  const current = Number(timeSeries[currentDate]?.["4. close"] ?? null);
  const previous = previousDate ? Number(timeSeries[previousDate]?.["4. close"] ?? null) : null;
  if (!Number.isFinite(current)) {
    return null;
  }

  return {
    symbol,
    currentDate,
    previousDate: previousDate ?? null,
    current,
    previous: Number.isFinite(previous) ? previous : null,
  };
}

export async function collectAlphaVantageChinaProxy(tradeDate) {
  const apiKey = getEnv("ALPHAVANTAGE_API_KEY");
  if (!isConfigured(apiKey)) {
    return {
      collector: "collectAlphaVantageChinaProxy",
      status: "blocked",
      detail: "ALPHAVANTAGE_API_KEY is missing.",
      source: getEnv("ALPHAVANTAGE_BASE_URL", "https://www.alphavantage.co"),
      row: null,
    };
  }

  const symbols = getChinaProxySymbols();
  if (symbols.length === 0) {
    return {
      collector: "collectAlphaVantageChinaProxy",
      status: "blocked",
      detail: "ALPHAVANTAGE_CHINA_PROXY_SYMBOLS is missing.",
      source: getEnv("ALPHAVANTAGE_BASE_URL", "https://www.alphavantage.co"),
      row: null,
    };
  }

  const attemptedSymbols = [];
  let series = null;

  for (const symbol of symbols) {
    attemptedSymbols.push(symbol);
    series = await fetchDailySeries(symbol, tradeDate);
    if (series) {
      break;
    }
  }

  if (!series) {
    return {
      collector: "collectAlphaVantageChinaProxy",
      status: "empty",
      detail: `Alpha Vantage china proxy returned no usable row. attempted=${attemptedSymbols.join(",")}`,
      source: getEnv("ALPHAVANTAGE_BASE_URL", "https://www.alphavantage.co"),
      row: null,
    };
  }

  return {
    collector: "collectAlphaVantageChinaProxy",
    status: "completed",
    detail: `Alpha Vantage china proxy collected. symbol=${series.symbol} current_date=${series.currentDate}${series.previousDate ? ` previous_date=${series.previousDate}` : ""} attempted=${attemptedSymbols.join(",")}`,
    source: getEnv("ALPHAVANTAGE_BASE_URL", "https://www.alphavantage.co"),
    row: {
      trade_date: tradeDate,
      china_proxy_close: series.current,
      china_proxy_return_1d: computeReturn(series.current, series.previous),
      collected_at: new Date().toISOString(),
    },
  };
}
