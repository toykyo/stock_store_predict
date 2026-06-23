import { closePool, withClient } from "./lib/db.mjs";
import { getMacroLayerStatus, refreshMacroLayer } from "./repositories/macro-indicators.mjs";

async function run() {
  const result = await withClient(async (client) => {
    const refreshCounts = await refreshMacroLayer(client);
    const layerStatus = await getMacroLayerStatus(client);
    return { refreshCounts, layerStatus };
  });

  console.log(
    `Macro layer refreshed. market_dates=${result.refreshCounts.marketDateCount} indicators=${result.refreshCounts.indicatorCount} events=${result.refreshCounts.eventCount} feature_rows=${result.layerStatus.featureRows} latest_macro_date=${result.layerStatus.latestFeatureTradeDate ?? "none"}`,
  );
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
