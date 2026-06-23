import { closePool, withClient } from "./lib/db.mjs";
import {
  rebuildStockFinancialAsofDaily,
  rebuildStockFinancialRatioSnapshots,
  rebuildStockFinancialSnapshots,
} from "./repositories/dart-financial.mjs";

async function run() {
  const summary = await withClient(async (client) => {
    const snapshotCount = await rebuildStockFinancialSnapshots(client);
    const ratioCount = await rebuildStockFinancialRatioSnapshots(client);
    const asofCount = await rebuildStockFinancialAsofDaily(client);

    return {
      snapshotCount,
      ratioCount,
      asofCount,
    };
  });

  console.log(`Financial snapshots rebuilt: ${summary.snapshotCount}`);
  console.log(`Financial ratios rebuilt: ${summary.ratioCount}`);
  console.log(`Financial as-of rows rebuilt: ${summary.asofCount}`);
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
