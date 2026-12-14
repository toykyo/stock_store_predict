import { getEnv } from "../lib/env.mjs";
import { asDecimalPercent, computeReturn, fetchJson, minusDays } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !value.startsWith("your-");
}

async function fetchFredObservations(seriesId, tradeDate, lookbackDays = 10) {
  const apiKey = getEnv("FRED_API_KEY");
  const baseUrl = getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred");
  if (!isConfigured(apiKey) || !seriesId) {
    return [];
  }

  const observationStart = minusDays(tradeDate, lookbackDays);
  const url = new URL(`${baseUrl}/series/observations`);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", observationStart);
  url.searchParams.set("observation_end", tradeDate);
  url.searchParams.set("sort_order", "desc");

  const payload = await fetchJson(url.toString());
  return (payload.observations ?? [])
    .filter((item) => item.value !== ".")
    .map((item) => ({
      date: String(item.date),
      value: Number(item.value),
    }))
    .filter((item) => Number.isFinite(item.value));
}

async function fetchFredSeries(seriesId, tradeDate) {
  const observations = await fetchFredObservations(seriesId, tradeDate, 10);
  const [current, previous] = observations;
  if (!current) {
    return null;
  }

  return {
    current: current.value,
    previous: previous ? previous.value : null,
  };
}

function findClosestObservation(observations, targetDate) {
  if (!observations.length) {
    return null;
  }

  const targetMs = new Date(`${targetDate}T00:00:00Z`).getTime();
  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const observation of observations) {
    const currentMs = new Date(`${observation.date}T00:00:00Z`).getTime();
    if (!Number.isFinite(currentMs)) {
      continue;
    }

    const distance = Math.abs(currentMs - targetMs);
    if (distance < bestDistance) {
      best = observation;
      bestDistance = distance;
    }
  }

  return best;
}

async function fetchFredYoYSeries(seriesId, tradeDate) {
  const observations = await fetchFredObservations(seriesId, tradeDate, 430);
  const current = observations[0] ?? null;
  if (!current) {
    return null;
  }

  const priorYear = findClosestObservation(observations.slice(1), minusDays(tradeDate, 365));
  if (!priorYear || !Number.isFinite(priorYear.value) || priorYear.value === 0) {
    return {
      current: current.value,
      yoy: null,
    };
  }

  return {
    current: current.value,
    yoy: current.value / priorYear.value - 1,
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

async function fetchFredYoYSeriesSafe(label, seriesId, tradeDate, failures) {
  try {
    return await fetchFredYoYSeries(seriesId, tradeDate);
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
  const fedFunds = await fetchFredSeriesSafe("fedfunds", getEnv("FRED_FED_FUNDS_SERIES_ID", "FEDFUNDS"), tradeDate, failures);
  const fedBalanceSheet = await fetchFredSeriesSafe("walcl", getEnv("FRED_FED_BALANCE_SHEET_SERIES_ID", "WALCL"), tradeDate, failures);
  const usCpi = await fetchFredYoYSeriesSafe("uscpi", getEnv("FRED_US_CPI_SERIES_ID", "CPIAUCSL"), tradeDate, failures);
  const usCoreCpi = await fetchFredYoYSeriesSafe("uscorecpi", getEnv("FRED_US_CORE_CPI_SERIES_ID", "CPILFESL"), tradeDate, failures);
  const usUnemployment = await fetchFredSeriesSafe("usunrate", getEnv("FRED_US_UNEMPLOYMENT_SERIES_ID", "UNRATE"), tradeDate, failures);
  const usConsumerSentiment = await fetchFredSeriesSafe("umcsent", getEnv("FRED_US_CONSUMER_SENTIMENT_SERIES_ID", "UMCSENT"), tradeDate, failures);
  const usIndustrialProduction = await fetchFredYoYSeriesSafe("indpro", getEnv("FRED_US_INDUSTRIAL_PRODUCTION_SERIES_ID", "INDPRO"), tradeDate, failures);
  const usRetailSales = await fetchFredYoYSeriesSafe("rsafs", getEnv("FRED_US_RETAIL_SALES_SERIES_ID", "RSAFS"), tradeDate, failures);
  const usHighYieldSpread = await fetchFredSeriesSafe("ushyspread", getEnv("FRED_US_HIGH_YIELD_SPREAD_SERIES_ID", "BAMLH0A0HYM2"), tradeDate, failures);
  const usBreakevenInflation = await fetchFredSeriesSafe("usbreakeven", getEnv("FRED_US_10Y_BREAKEVEN_INFLATION_SERIES_ID", "T10YIE"), tradeDate, failures);
  const usReal10yYield = await fetchFredSeriesSafe("usreal10y", getEnv("FRED_US_10Y_REAL_YIELD_SERIES_ID", "DFII10"), tradeDate, failures);
  const hasData =
    us10 || us2 || wti || brent || sp500 || nasdaq || sox || vix || dxy || copper ||
    fedFunds || fedBalanceSheet || usCpi || usCoreCpi || usUnemployment || usConsumerSentiment || usIndustrialProduction || usRetailSales ||
    usHighYieldSpread || usBreakevenInflation || usReal10yYield;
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
      us_fed_funds_rate: fedFunds?.current,
      us_fed_balance_sheet: fedBalanceSheet?.current,
      us_cpi_yoy: usCpi?.yoy ?? undefined,
      us_core_cpi_yoy: usCoreCpi?.yoy ?? undefined,
      us_unemployment_rate: usUnemployment?.current,
      us_consumer_sentiment: usConsumerSentiment?.current,
      us_industrial_production_yoy: usIndustrialProduction?.yoy ?? undefined,
      us_retail_sales_yoy: usRetailSales?.yoy ?? undefined,
      us_high_yield_spread: usHighYieldSpread ? asDecimalPercent(usHighYieldSpread.current) : undefined,
      us_10y_breakeven_inflation: usBreakevenInflation ? asDecimalPercent(usBreakevenInflation.current) : undefined,
      us_10y_real_yield: usReal10yYield ? asDecimalPercent(usReal10yYield.current) : undefined,
      collected_at: new Date().toISOString(),
    },
  };
}
