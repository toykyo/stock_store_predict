import { closePool, withClient } from "./lib/db.mjs";
import { collectTsmcMonthlyRevenueHistory } from "./collectors/semiconductor-external.mjs";
import { upsertSemiconductorExternalFactorRows } from "./repositories/semiconductor-external.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

function parseArgs(argv) {
  const options = { from: "2024-01-01", to: new Date().toISOString().slice(0, 10) };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--from" && argv[index + 1]) {
      options.from = argv[++index];
    } else if (argv[index] === "--to" && argv[index + 1]) {
      options.to = argv[++index];
    }
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = await collectTsmcMonthlyRevenueHistory(options.from, options.to);
  if (result.rows.length > 0) {
    await withClient(async (client) => {
      await upsertSemiconductorExternalFactorRows(client, result.rows);

      const marketRows = new Map();
      for (const row of result.rows) {
        if (!marketRows.has(row.trade_date)) {
          marketRows.set(row.trade_date, { trade_date: row.trade_date });
        }
        marketRows.get(row.trade_date)[row.factor_key] = row.factor_value;
      }
      for (const marketRow of marketRows.values()) {
        await upsertMarketDailyFactors(client, marketRow);
      }

      await refreshMacroLayer(client);
    });
  }
  console.log(JSON.stringify({
    from: options.from,
    to: options.to,
    status: result.status,
    detail: result.detail,
    factorRows: result.rows.length,
    failedMonths: result.failedMonths,
  }, null, 2));
  if (result.status === "failed") {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
