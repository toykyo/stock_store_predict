import { getEnv } from "../lib/env.mjs";
import { asDecimalPercent, computeReturn, fetchJson, minusDays } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !value.startsWith("your-");
}

async function fetchFredSeries(seriesId, tradeDate) {
  const apiKey = getEnv("FRED_API_KEY");
  const baseUrl = getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred");
  if (!isConfigured(apiKey) || !seriesId) {
    return null;
  }

  const observationStart = minusDays(tradeDate, 10);
  const url = new URL(`${baseUrl}/series/observations`);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", observationStart);
  url.searchParams.set("observation_end", tradeDate);
  url.searchParams.set("sort_order", "desc");

  const payload = await fetchJson(url.toString());
  const observations = (payload.observations ?? []).filter((item) => item.value !== ".");
  const [current, previous] = observations;
  if (!current) {
    return null;
  }

  return {
    current: Number(current.value),
    previous: previous ? Number(previous.value) : null,
  };
}

async function fetchFredSeriesSafe(label, seriesId, tradeDate, failures) {
  try {
    return await fetchFredSeries(seriesId, tradeDate);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${label}=${message}`);
    return null;
  }
}

export async function collectFredFactors(tradeDate) {
  const apiKey = getEnv("FRED_API_KEY");
  if (!isConfigured(apiKey)) {
    return {
      collector: "collectFredFactors",
      status: "blocked",
      detail: "FRED_API_KEY is missing.",
      source: getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred"),
      row: null,
    };
  }

  const failures = [];
  const us10 = await fetchFredSeriesSafe("us10", getEnv("FRED_US10Y_SERIES_ID", "DGS10"), tradeDate, failures);
  const us2 = await fetchFredSeriesSafe("us2", getEnv("FRED_US2Y_SERIES_ID", "DGS2"), tradeDate, failures);
  const wti = await fetchFredSeriesSafe("wti", getEnv("FRED_WTI_SERIES_ID", "DCOILWTICO"), tradeDate, failures);
  const brent = await fetchFredSeriesSafe("brent", getEnv("FRED_BRENT_SERIES_ID", "DCOILBRENTEU"), tradeDate, failures);
  const sp500 = await fetchFredSeriesSafe("sp500", getEnv("FRED_SP500_SERIES_ID", "SP500"), tradeDate, failures);
  const nasdaq = await fetchFredSeriesSafe("nasdaq", getEnv("FRED_NASDAQ_SERIES_ID", "NASDAQCOM"), tradeDate, failures);
  const sox = await fetchFredSeriesSafe("sox", getEnv("FRED_SOX_SERIES_ID", "NASDAQSOX"), tradeDate, failures);
  const vix = await fetchFredSeriesSafe("vix", getEnv("FRED_VIX_SERIES_ID", "VIXCLS"), tradeDate, failures);
  const dxy = await fetchFredSeriesSafe("dxy", getEnv("FRED_DXY_SERIES_ID", "DTWEXBGS"), tradeDate, failures);
  const copper = await fetchFredSeriesSafe("copper", getEnv("FRED_COPPER_SERIES_ID", "PCOPP_USDM"), tradeDate, failures);
  const hasData = us10 || us2 || wti || brent || sp500 || nasdaq || sox || vix || dxy || copper;
  const detail = failures.length > 0
    ? `FRED factors collected with partial failures. ${failures.join(" | ")}`
    : "FRED factors collected.";

  return {
    collector: "collectFredFactors",
    status: hasData ? "completed" : failures.length > 0 ? "warning" : "empty",
    detail,
    source: getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred"),
    row: {
      trade_date: tradeDate,
      us_2y_yield: us2 ? asDecimalPercent(us2.current) : undefined,
      us_10y_yield: us10 ? asDecimalPercent(us10.current) : undefined,
      us_term_spread_10y_2y: us10 && us2 ? asDecimalPercent(us10.current - us2.current) : undefined,
      wti_close: wti?.current,
      brent_close: brent?.current,
      dxy_close: dxy?.current,
      sp500_return_1d: sp500 ? computeReturn(sp500.current, sp500.previous) : undefined,
      nasdaq_return_1d: nasdaq ? computeReturn(nasdaq.current, nasdaq.previous) : undefined,
      sox_return_1d: sox ? computeReturn(sox.current, sox.previous) : undefined,
      vix_close: vix?.current,
      vix_return_1d: vix ? computeReturn(vix.current, vix.previous) : undefined,
      copper_close: copper?.current,
      collected_at: new Date().toISOString(),
    },
  };
}
