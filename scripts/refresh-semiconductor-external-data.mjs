import { closePool, withClient } from "./lib/db.mjs";
import {
  collectSemiconductorAiCapexFactors,
  collectSemiconductorFoundryProxyFactors,
} from "./collectors/semiconductor-external.mjs";
import {
  upsertSemiconductorAiCapexEventRows,
  upsertSemiconductorExternalFactorRows,
} from "./repositories/semiconductor-external.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";
import { refreshMacroLayer } from "./repositories/macro-indicators.mjs";

function parseArgs(argv) {
  const args = {
    date: new Date().toISOString().slice(0, 10),
  };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--date" && argv[index + 1]) {
      args.date = argv[index + 1];
      index += 1;
    }
  }

  return args;
}

function mergeRows(...rows) {
  return rows.reduce((accumulator, row) => {
    if (!row) {
      return accumulator;
    }

    for (const [key, value] of Object.entries(row)) {
      if (value !== undefined) {
        accumulator[key] = value;
      }
    }

    return accumulator;
  }, {});
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tradeDate = args.date;

  const ai = await collectSemiconductorAiCapexFactors(tradeDate);
  const foundry = await collectSemiconductorFoundryProxyFactors(tradeDate);
  const rawRows = [...(ai.rows ?? []), ...(foundry.rows ?? [])];
  const mergedRow = mergeRows(
    { trade_date: tradeDate },
    ai.row,
    foundry.row,
  );

  await withClient(async (client) => {
    if (rawRows.length > 0) {
      await upsertSemiconductorExternalFactorRows(client, rawRows);
    }

    if ((ai.eventRows?.length ?? 0) > 0) {
      await upsertSemiconductorAiCapexEventRows(client, ai.eventRows);
    }

    if (Object.keys(mergedRow).length > 1) {
      await upsertMarketDailyFactors(client, mergedRow);
    }

    await refreshMacroLayer(client);
  });

  console.log(JSON.stringify({
    tradeDate,
    ai: {
      status: ai.status,
      detail: ai.detail,
      rawRows: ai.rows?.length ?? 0,
    },
    foundry: {
      status: foundry.status,
      detail: foundry.detail,
      rawRows: foundry.rows?.length ?? 0,
    },
    rawRows: rawRows.length,
    aiCapexEvents: ai.eventRows?.length ?? 0,
    marketColumnsApplied: Object.keys(mergedRow).filter((key) => key !== "trade_date"),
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
