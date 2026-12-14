import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchJson } from "./lib/http.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

const DEFAULT_FROM = "2024-01-01";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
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

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith("your-");
}

async function fetchFredSeries(seriesId, fromDate, toDate) {
  const apiKey = getEnv("FRED_API_KEY");
  if (!isConfigured(apiKey) || !seriesId) {
    throw new Error("FRED_API_KEY or FRED series configuration is missing.");
  }

  const baseUrl = getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred");
  const url = new URL(`${baseUrl}/series/observations`);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", fromDate);
  url.searchParams.set("observation_end", toDate);
  url.searchParams.set("sort_order", "asc");

  const payload = await fetchJson(url.toString());
  return (payload.observations ?? [])
    .filter((row) => row.value !== ".")
    .map((row) => ({ date: String(row.date), value: Number(row.value) }))
    .filter((row) => Number.isFinite(row.value));
}

function assignLatestValue(tradeDates, observations) {
  const values = new Map();
  let pointer = 0;
  let current = null;

  for (const tradeDate of tradeDates) {
    while (pointer < observations.length && observations[pointer].date <= tradeDate) {
      current = observations[pointer].value;
      pointer += 1;
    }
    values.set(tradeDate, current === null ? undefined : current / 100);
  }

  return values;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const fromDate = args.from ?? DEFAULT_FROM;
  const toDate = args.to ?? new Date().toISOString().slice(0, 10);

  const result = await withClient(async (client) => {
    const dateResult = await client.query(
      `
        select distinct trade_date::text as trade_date
        from stock_daily_snapshot
        where trade_date between $1::date and $2::date
        order by trade_date
      `,
      [fromDate, toDate],
    );
    const tradeDates = dateResult.rows.map((row) => row.trade_date.slice(0, 10));
    if (tradeDates.length === 0) {
      return { fromDate, toDate, tradeDateCount: 0, upserted: 0, macro: null };
    }

    const [highYield, breakeven, realYield] = await Promise.all([
      fetchFredSeries(getEnv("FRED_US_HIGH_YIELD_SPREAD_SERIES_ID", "BAMLH0A0HYM2"), fromDate, toDate),
      fetchFredSeries(getEnv("FRED_US_10Y_BREAKEVEN_INFLATION_SERIES_ID", "T10YIE"), fromDate, toDate),
      fetchFredSeries(getEnv("FRED_US_10Y_REAL_YIELD_SERIES_ID", "DFII10"), fromDate, toDate),
    ]);
    const highYieldByDate = assignLatestValue(tradeDates, highYield);
    const breakevenByDate = assignLatestValue(tradeDates, breakeven);
    const realYieldByDate = assignLatestValue(tradeDates, realYield);

    let upserted = 0;
    for (const tradeDate of tradeDates) {
      await upsertMarketDailyFactors(client, {
        trade_date: tradeDate,
        us_high_yield_spread: highYieldByDate.get(tradeDate),
        us_10y_breakeven_inflation: breakevenByDate.get(tradeDate),
        us_10y_real_yield: realYieldByDate.get(tradeDate),
      });
      upserted += 1;
    }

    return {
      fromDate,
      toDate,
      tradeDateCount: tradeDates.length,
      upserted,
      sourceRows: { highYield: highYield.length, breakeven: breakeven.length, realYield: realYield.length },
    };
  });

  const macro = result.upserted > 0
    ? await withClient((client) => refreshMacroLayer(client))
    : null;
  console.log(JSON.stringify({ ...result, macro }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
