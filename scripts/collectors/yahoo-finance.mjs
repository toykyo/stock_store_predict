import { getEnv } from "../lib/env.mjs";
import { computeReturn, fetchJson } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !value.startsWith("your-");
}

function toDateKeyFromUnix(timestampSeconds) {
  return new Date(timestampSeconds * 1000).toISOString().slice(0, 10);
}

function getYahooGoldSymbol() {
  return getEnv("YAHOO_GOLD_SYMBOL", "GC=F").trim();
}

function getYahooCopperSymbol() {
  return getEnv("YAHOO_COPPER_SYMBOL", "HG=F").trim();
}

function getYahooBaseUrl() {
  return getEnv("YAHOO_FINANCE_BASE_URL", "https://query1.finance.yahoo.com");
}

function getYahooSemiconductorPeerSymbols() {
  const raw = getEnv("YAHOO_SEMICONDUCTOR_PEER_SYMBOLS", "NVDA,TSM,ASML,MU");
  return raw
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
}

async function fetchYahooChartSeries(symbol, tradeDate) {
  const baseUrl = getYahooBaseUrl();
  const url = new URL(`/v8/finance/chart/${encodeURIComponent(symbol)}`, baseUrl);
  url.searchParams.set("interval", "1d");
  url.searchParams.set("range", "1mo");
  url.searchParams.set("includePrePost", "false");
  url.searchParams.set("events", "div,splits");

  const payload = await fetchJson(url.toString());
  const result = payload?.chart?.result?.[0] ?? null;
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0] ?? {};
  const closes = quote.close ?? [];

  const rows = timestamps
    .map((timestamp, index) => ({
      trade_date: toDateKeyFromUnix(timestamp),
      close: Number(closes[index]),
    }))
    .filter((row) => row.trade_date <= tradeDate && Number.isFinite(row.close))
    .sort((left, right) => right.trade_date.localeCompare(left.trade_date));

  const [current, previous] = rows;
  if (!current) {
    return null;
  }

  return {
    symbol,
    currentDate: current.trade_date,
    previousDate: previous?.trade_date ?? null,
    current: current.close,
    previous: previous?.close ?? null,
  };
}

export async function collectYahooGoldFactors(tradeDate) {
  const baseUrl = getYahooBaseUrl();
  if (!isConfigured(baseUrl)) {
    return {
      collector: "collectYahooGoldFactors",
      status: "blocked",
      detail: "YAHOO_FINANCE_BASE_URL is missing.",
      source: baseUrl,
      row: null,
    };
  }

  const symbol = getYahooGoldSymbol();
  if (!symbol) {
    return {
      collector: "collectYahooGoldFactors",
      status: "blocked",
      detail: "YAHOO_GOLD_SYMBOL is missing.",
      source: baseUrl,
      row: null,
    };
  }

  const series = await fetchYahooChartSeries(symbol, tradeDate);
  if (!series) {
    return {
      collector: "collectYahooGoldFactors",
      status: "empty",
      detail: `Yahoo Finance gold proxy returned no usable row for ${symbol}.`,
      source: baseUrl,
      row: null,
    };
  }

  return {
    collector: "collectYahooGoldFactors",
    status: "completed",
    detail: `Yahoo Finance gold proxy collected. symbol=${symbol} current_date=${series.currentDate}${series.previousDate ? ` previous_date=${series.previousDate}` : ""}`,
    source: baseUrl,
    row: {
      trade_date: tradeDate,
      gold_close: series.current,
      gold_return_1d: computeReturn(series.current, series.previous),
      collected_at: new Date().toISOString(),
    },
  };
}

export async function collectYahooCopperFactors(tradeDate) {
  const baseUrl = getYahooBaseUrl();
  if (!isConfigured(baseUrl)) {
    return {
      collector: "collectYahooCopperFactors",
      status: "blocked",
      detail: "YAHOO_FINANCE_BASE_URL is missing.",
      source: baseUrl,
      row: null,
    };
  }

  const symbol = getYahooCopperSymbol();
  if (!symbol) {
    return {
      collector: "collectYahooCopperFactors",
      status: "blocked",
      detail: "YAHOO_COPPER_SYMBOL is missing.",
      source: baseUrl,
      row: null,
    };
  }

  const series = await fetchYahooChartSeries(symbol, tradeDate);
  if (!series) {
    return {
      collector: "collectYahooCopperFactors",
      status: "empty",
      detail: `Yahoo Finance copper proxy returned no usable row for ${symbol}.`,
      source: baseUrl,
      row: null,
    };
  }

  return {
    collector: "collectYahooCopperFactors",
    status: "completed",
    detail: `Yahoo Finance copper proxy collected. symbol=${symbol} current_date=${series.currentDate}${series.previousDate ? ` previous_date=${series.previousDate}` : ""}`,
    source: baseUrl,
    row: {
      trade_date: tradeDate,
      copper_close: series.current,
      collected_at: new Date().toISOString(),
    },
  };
}

function toSafeColumnToken(symbol) {
  return symbol.toLowerCase().replaceAll(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export async function collectYahooSemiconductorPeerFactors(tradeDate) {
  const baseUrl = getYahooBaseUrl();
  if (!isConfigured(baseUrl)) {
    return {
      collector: "collectYahooSemiconductorPeerFactors",
      status: "blocked",
      detail: "YAHOO_FINANCE_BASE_URL is missing.",
      source: baseUrl,
      row: null,
    };
  }

  const symbols = getYahooSemiconductorPeerSymbols();
  if (symbols.length === 0) {
    return {
      collector: "collectYahooSemiconductorPeerFactors",
      status: "blocked",
      detail: "YAHOO_SEMICONDUCTOR_PEER_SYMBOLS is missing.",
      source: baseUrl,
      row: null,
    };
  }

  const settled = await Promise.allSettled(
    symbols.map((symbol) => fetchYahooChartSeries(symbol, tradeDate)),
  );

  const completed = [];
  const row = {
    trade_date: tradeDate,
    collected_at: new Date().toISOString(),
  };

  for (let index = 0; index < settled.length; index += 1) {
    const symbol = symbols[index];
    const token = toSafeColumnToken(symbol);
    const result = settled[index];

    if (result.status !== "fulfilled" || !result.value) {
      continue;
    }

    completed.push({
      symbol,
      currentDate: result.value.currentDate,
      previousDate: result.value.previousDate,
    });
    row[`peer_${token}_close`] = result.value.current;
    row[`peer_${token}_return_1d`] = computeReturn(result.value.current, result.value.previous);
  }

  const peerReturns = completed
    .map(({ symbol }) => row[`peer_${toSafeColumnToken(symbol)}_return_1d`])
    .filter((value) => Number.isFinite(Number(value)))
    .map((value) => Number(value));

  if (completed.length === 0) {
    return {
      collector: "collectYahooSemiconductorPeerFactors",
      status: "empty",
      detail: `Yahoo Finance semiconductor peers returned no usable rows. symbols=${symbols.join(",")}`,
      source: baseUrl,
      row: null,
    };
  }

  row.semiconductor_peer_avg_return_1d = peerReturns.length > 0
    ? peerReturns.reduce((sum, value) => sum + value, 0) / peerReturns.length
    : null;

  return {
    collector: "collectYahooSemiconductorPeerFactors",
    status: "completed",
    detail: `Yahoo Finance semiconductor peers collected. symbols=${completed.map((item) => item.symbol).join(",")}`,
    source: baseUrl,
    row,
  };
}
