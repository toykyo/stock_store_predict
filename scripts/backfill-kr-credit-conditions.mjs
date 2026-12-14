import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchJson } from "./lib/http.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

const DEFAULT_FROM = "2024-01-01";
const ECOS_MARKET_RATE_STAT_CODE = "817Y002";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const [key, inlineValue] = token.slice(2).split("=");
    const value = inlineValue ?? argv[index + 1];
    if (!value || (!inlineValue && value.startsWith("--"))) continue;
    args[key] = value;
    if (!inlineValue) index += 1;
  }
  return args;
}

function toCompactDate(dateText) {
  return dateText.replaceAll("-", "");
}

function toDateText(value) {
  if (value instanceof Date) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(value);
  }
  return String(value).slice(0, 10);
}

async function fetchEcosDailySeries(itemCode, fromDate, toDate) {
  const apiKey = getEnv("ECOS_API_KEY");
  if (!apiKey || apiKey.startsWith("your-")) {
    throw new Error("ECOS_API_KEY is missing.");
  }

  const baseUrl = getEnv("ECOS_BASE_URL", "https://ecos.bok.or.kr/api");
  const url = `${baseUrl}/StatisticSearch/${apiKey}/json/kr/1/1000/${ECOS_MARKET_RATE_STAT_CODE}/D/${toCompactDate(fromDate)}/${toCompactDate(toDate)}/${itemCode}/%3F/%3F`;
  const payload = await fetchJson(url);
  return (payload?.StatisticSearch?.row ?? [])
    .map((row) => ({ date: String(row.TIME ?? ""), value: Number(row.DATA_VALUE) }))
    .filter((row) => /^\d{8}$/.test(row.date) && Number.isFinite(row.value))
    .map((row) => ({ date: `${row.date.slice(0, 4)}-${row.date.slice(4, 6)}-${row.date.slice(6, 8)}`, value: row.value }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const fromDate = args.from ?? DEFAULT_FROM;
  const toDate = args.to ?? new Date().toISOString().slice(0, 10);

  const result = await withClient(async (client) => {
    const dateResult = await client.query(
      `select distinct trade_date from stock_daily_snapshot where trade_date between $1::date and $2::date order by trade_date`,
      [fromDate, toDate],
    );
    const tradeDates = dateResult.rows.map((row) => toDateText(row.trade_date));
    const [corporateAa, treasury3y, cp91d] = await Promise.all([
      fetchEcosDailySeries(getEnv("ECOS_KR_CORPORATE_AA_3Y_ITEM_CODE1", "010300000"), fromDate, toDate),
      fetchEcosDailySeries(getEnv("ECOS_KR_TREASURY_3Y_ITEM_CODE1", "010200000"), fromDate, toDate),
      fetchEcosDailySeries(getEnv("ECOS_KR_CP_91D_ITEM_CODE1", "010503000"), fromDate, toDate),
    ]);
    const corporateByDate = new Map(corporateAa.map((row) => [row.date, row.value]));
    const treasuryByDate = new Map(treasury3y.map((row) => [row.date, row.value]));
    const cpByDate = new Map(cp91d.map((row) => [row.date, row.value]));

    let upserted = 0;
    for (const tradeDate of tradeDates) {
      const corporate = corporateByDate.get(tradeDate);
      const treasury = treasuryByDate.get(tradeDate);
      const cp = cpByDate.get(tradeDate);
      if (!Number.isFinite(corporate) && !Number.isFinite(cp)) continue;
      await upsertMarketDailyFactors(client, {
        trade_date: tradeDate,
        kr_credit_spread_aa_minus_3y: Number.isFinite(corporate) && Number.isFinite(treasury)
          ? (corporate - treasury) / 100
          : undefined,
        kr_cp_91d_rate: Number.isFinite(cp) ? cp / 100 : undefined,
      });
      upserted += 1;
    }

    return {
      fromDate,
      toDate,
      tradeDateCount: tradeDates.length,
      upserted,
      sourceRows: { corporateAa: corporateAa.length, treasury3y: treasury3y.length, cp91d: cp91d.length },
    };
  });

  const macro = result.upserted > 0 ? await withClient((client) => refreshMacroLayer(client)) : null;
  console.log(JSON.stringify({ ...result, macro }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  })
  .finally(async () => closePool());
