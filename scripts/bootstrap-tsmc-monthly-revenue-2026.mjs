import { closePool, withClient } from "./lib/db.mjs";
import { upsertSemiconductorExternalFactorRows } from "./repositories/semiconductor-external.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

const OFFICIAL_SOURCE_NAME = "https://investor.tsmc.com/english/monthly-revenue/2026";
const OFFICIAL_SOURCE_MODE = "official_ir_manual_bootstrap";

const MONTHLY_ROWS = [
  { tradeDate: "2026-01-31", revenue: 401255, yoy: 0.368 },
  { tradeDate: "2026-02-28", revenue: 317657, yoy: 0.222 },
  { tradeDate: "2026-03-31", revenue: 415191, yoy: 0.452 },
  { tradeDate: "2026-04-30", revenue: 410726, yoy: 0.175 },
  { tradeDate: "2026-05-31", revenue: 416975, yoy: 0.301 },
  { tradeDate: "2026-06-30", revenue: 442680, yoy: 0.679 },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function computeMom(currentRevenue, previousRevenue) {
  if (!Number.isFinite(currentRevenue) || !Number.isFinite(previousRevenue) || previousRevenue === 0) {
    return null;
  }

  return currentRevenue / previousRevenue - 1;
}

function computeFoundryCycleScore(yoy, mom) {
  const yoyNorm = yoy === null ? 0 : clamp(yoy / 0.5, -1, 1);
  const momNorm = mom === null ? 0 : clamp(mom / 0.15, -1, 1);
  return clamp(0.5 + (0.3 * yoyNorm) + (0.2 * momNorm), 0, 1);
}

function buildFactorRows() {
  return MONTHLY_ROWS.flatMap((row, index) => {
    const previousRevenue = index > 0 ? MONTHLY_ROWS[index - 1].revenue : null;
    const mom = computeMom(row.revenue, previousRevenue);
    const score = computeFoundryCycleScore(row.yoy, mom);
    const seriesId = row.tradeDate.slice(0, 7);
    const common = {
      trade_date: row.tradeDate,
      source_name: OFFICIAL_SOURCE_NAME,
      source_series_id: seriesId,
      source_mode: OFFICIAL_SOURCE_MODE,
      note: "Bootstrapped from official TSMC 2026 monthly revenue page after runtime fetch was blocked by HTTP 403.",
      collected_at: new Date().toISOString(),
    };

    return [
      {
        ...common,
        factor_key: "semiconductor_tsmc_revenue_value",
        factor_value: row.revenue,
        factor_unit: "twd_mn",
      },
      {
        ...common,
        factor_key: "semiconductor_tsmc_revenue_yoy",
        factor_value: row.yoy,
        factor_unit: "ratio",
      },
      ...(mom === null
        ? []
        : [{
            ...common,
            factor_key: "semiconductor_tsmc_revenue_mom",
            factor_value: mom,
            factor_unit: "ratio",
          }]),
      {
        ...common,
        factor_key: "semiconductor_foundry_cycle_score",
        factor_value: score,
        factor_unit: "score",
      },
    ];
  });
}

async function main() {
  const factorRows = buildFactorRows();
  const latest = MONTHLY_ROWS.at(-1);
  const previous = MONTHLY_ROWS.at(-2);
  const latestMom = latest && previous ? computeMom(latest.revenue, previous.revenue) : null;
  const latestScore = latest ? computeFoundryCycleScore(latest.yoy, latestMom) : null;

  await withClient(async (client) => {
    await upsertSemiconductorExternalFactorRows(client, factorRows);
    await upsertMarketDailyFactors(client, {
      trade_date: "2026-07-13",
      semiconductor_tsmc_revenue_value: latest?.revenue ?? null,
      semiconductor_tsmc_revenue_mom: latestMom,
      semiconductor_tsmc_revenue_yoy: latest?.yoy ?? null,
      semiconductor_foundry_cycle_score: latestScore,
      collected_at: new Date().toISOString(),
    });
    await refreshMacroLayer(client);
  });

  console.log(JSON.stringify({
    source: OFFICIAL_SOURCE_NAME,
    insertedFactorRows: factorRows.length,
    latestAppliedTradeDate: "2026-07-13",
    latestRevenue: latest?.revenue ?? null,
    latestMom,
    latestYoy: latest?.yoy ?? null,
    latestScore,
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
