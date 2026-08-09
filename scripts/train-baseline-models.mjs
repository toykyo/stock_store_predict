import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { predictProbability, trainLogisticRegression } from "./lib/logistic-regression.mjs";
import { getTrainingDataset, saveModelRegistry, saveTrainingRun } from "./repositories/prediction-pipeline.mjs";

const STOCK_PREDICTION_TOP_SECTOR_COUNT = 5;
// New automated sources stay out of production training until their historical backfill is complete.
const DEFAULT_STOCK_EXCLUDED_GROUPS = ["us_equity_vol"];
const BACKFILL_PENDING_FEATURES = [
  "us_fed_funds_rate",
  "us_fed_balance_sheet",
  "us_cpi_yoy",
  "us_core_cpi_yoy",
  "us_unemployment_rate",
  "us_consumer_sentiment",
  "us_industrial_production_yoy",
  "us_retail_sales_yoy",
  "gold_return_5d",
  "copper_return_5d",
  "china_proxy_return_1d",
  "china_proxy_return_5d",
  "china_pmi_manufacturing",
  "china_pmi_non_manufacturing",
  "china_cpi_yoy",
  "china_ppi_yoy",
  "china_industrial_production_yoy",
  "china_retail_sales_yoy",
  "gold_return_5d_x_defensive",
  "copper_return_5d_x_industrial",
  "china_proxy_return_5d_x_china_sensitive",
];

const FEATURE_SETS = {
  sector: [
    "sector_return_1d",
    "sector_return_5d",
    "sector_return_20d",
    "sector_volatility_20d",
    "sector_breadth_ratio",
    "sector_trading_value_ratio_5d",
    "sector_excess_vs_market_1d",
    "kospi_return_1d",
    "kosdaq_return_1d",
    "kosdaq_excess_return_vs_kospi",
    "usdkrw_return_1d",
    "dxy_close",
    "kr_10y_yield",
    "kr_3y_yield",
    "kr_10y_change_5d",
    "kr_term_spread_10y_3y",
    "us_10y_yield",
    "us_2y_yield",
    "us_10y_change_5d",
    "us_term_spread_10y_2y",
    "us_fed_funds_rate",
    "us_fed_balance_sheet",
    "us_cpi_yoy",
    "us_core_cpi_yoy",
    "us_unemployment_rate",
    "us_consumer_sentiment",
    "us_industrial_production_yoy",
    "us_retail_sales_yoy",
    "kr_export_yoy",
    "kr_consumer_sentiment",
    "kr_leading_index_cycle",
    "kr_unemployment_rate",
    "kr_manufacturing_bsi",
    "wti_return_5d",
    "brent_return_5d",
    "gold_return_5d",
    "copper_return_5d",
    "china_proxy_return_1d",
    "china_proxy_return_5d",
    "china_pmi_manufacturing",
    "china_pmi_non_manufacturing",
    "china_cpi_yoy",
    "china_ppi_yoy",
    "china_usdcny_close",
    "china_industrial_production_yoy",
    "china_retail_sales_yoy",
    "bdi_return_5d",
    "scfi_return_5d",
    "nasdaq_return_1d",
    "sox_return_1d",
    "sp500_return_1d",
    "vix_close",
    "vix_return_1d",
    "gold_return_5d_x_defensive",
    "copper_return_5d_x_industrial",
    "china_proxy_return_5d_x_china_sensitive",
    "sox_return_1d_x_semiconductor",
    "nasdaq_return_1d_x_semiconductor",
    "usdkrw_return_1d_x_export_electronics",
    "wti_return_5d_x_chemical",
    "brent_return_5d_x_chemical",
    "kr_term_spread_10y_3y_x_financial",
    "kr_3y_yield_x_financial",
    "nasdaq_return_1d_x_biotech",
    "us_2y_yield_x_biotech",
    "kr_3y_yield_x_construction",
    "kosdaq_excess_return_vs_kospi_x_content",
    "leader_stock_return_5d",
    "top3_market_cap_avg_return_5d",
    "top5_market_cap_avg_return_5d",
    "sector_up_ratio_5d",
    "sector_cross_sectional_volatility_5d",
    "sector_return_concentration_top3",
    "sector_trading_value_concentration_top5",
  ],
  stock: [
    "stock_return_1d",
    "stock_return_5d",
    "stock_return_20d",
    "stock_volatility_20d",
    "trading_value_ratio_5d",
    "market_cap_log",
    "stock_turnover_ratio",
    "relative_volume_5d",
    "relative_volume_20d",
    "price_vs_ma20",
    "price_vs_ma60",
    "price_distance_from_20d_high",
    "price_distance_from_60d_high",
    "relative_strength_vs_sector_20d",
    "stock_rank_in_sector_by_return_5d",
    "investor_net_buy_foreign_ratio_1d",
    "investor_net_buy_foreign_ratio_5d",
    "investor_net_buy_foreign_ratio_20d",
    "investor_net_buy_inst_ratio_1d",
    "investor_net_buy_inst_ratio_5d",
    "investor_net_buy_inst_ratio_20d",
    "investor_net_buy_retail_ratio_1d",
    "investor_net_buy_retail_ratio_5d",
    "investor_net_buy_retail_ratio_20d",
    "foreign_ownership_rate",
    "foreign_ownership_rate_change_1d",
    "foreign_ownership_rate_change_5d",
    "short_sale_trade_weight_1d",
    "short_sale_trade_weight_change_5d",
    "program_net_buy_ratio_1d",
    "program_trade_ratio_1d",
    "theme_count_10d",
    "top_theme_profit_rate_10d",
    "total_disclosure_count_1d",
    "periodic_disclosure_count_1d",
    "major_issue_disclosure_count_1d",
    "issuance_disclosure_count_1d",
    "equity_disclosure_count_1d",
    "other_disclosure_count_1d",
    "is_earnings_disclosure_day",
    "is_capital_raise_disclosure_day",
    "is_order_contract_disclosure_day",
    "is_major_corporate_action_day",
    "sector_return_1d",
    "sector_return_5d",
    "sector_breadth_ratio",
    "excess_vs_sector_1d",
    "excess_vs_sector_5d",
    "kospi_return_1d",
    "kosdaq_return_1d",
    "kosdaq_excess_return_vs_kospi",
    "usdkrw_return_1d",
    "dxy_close",
    "kr_10y_yield",
    "kr_3y_yield",
    "us_10y_yield",
    "us_2y_yield",
    "us_fed_funds_rate",
    "us_fed_balance_sheet",
    "us_cpi_yoy",
    "us_core_cpi_yoy",
    "us_unemployment_rate",
    "us_consumer_sentiment",
    "us_industrial_production_yoy",
    "us_retail_sales_yoy",
    "kr_export_yoy",
    "kr_consumer_sentiment",
    "kr_leading_index_cycle",
    "kr_unemployment_rate",
    "kr_manufacturing_bsi",
    "wti_return_5d",
    "brent_return_5d",
    "gold_return_5d",
    "copper_return_5d",
    "china_proxy_return_1d",
    "china_proxy_return_5d",
    "china_pmi_manufacturing",
    "china_pmi_non_manufacturing",
    "china_cpi_yoy",
    "china_ppi_yoy",
    "china_usdcny_close",
    "china_industrial_production_yoy",
    "china_retail_sales_yoy",
    "bdi_return_5d",
    "scfi_return_5d",
    "gold_return_5d_x_defensive",
    "copper_return_5d_x_industrial",
    "china_proxy_return_5d_x_china_sensitive",
    "trait_semiconductor_flag",
    "trait_chemical_material_flag",
    "trait_financial_flag",
    "trait_biotech_flag",
    "trait_construction_real_estate_flag",
    "trait_content_platform_flag",
    "trait_defensive_flag",
    "trait_industrial_flag",
    "trait_china_sensitive_flag",
    "trait_auto_transport_flag",
    "trait_theme_ai_flag",
    "trait_theme_secondary_battery_flag",
    "trait_theme_defense_flag",
    "subgroup_confidence",
    "matched_by_override",
    "subgroup_semiconductor_flag",
    "subgroup_semiconductor_memory_flag",
    "subgroup_semiconductor_foundry_flag",
    "subgroup_semiconductor_equipment_flag",
    "subgroup_semiconductor_material_flag",
    "subgroup_semiconductor_osat_flag",
    "subgroup_semiconductor_test_flag",
    "sox_return_1d_x_subgroup_semiconductor",
    "nasdaq_return_1d_x_subgroup_semiconductor",
    "usdkrw_return_1d_x_subgroup_semiconductor",
    "foreign_ownership_rate_change_1d_x_subgroup_semiconductor",
    "program_net_buy_ratio_1d_x_subgroup_semiconductor",
    "semiconductor_peer_avg_return_1d_x_subgroup_semiconductor",
    "semiconductor_peer_avg_return_3d_x_subgroup_semiconductor",
    "semiconductor_peer_avg_return_5d_x_subgroup_semiconductor",
    "semiconductor_peer_excess_vs_sox_1d_x_subgroup_semiconductor",
    "subgroup_rank_by_return_5d",
    "subgroup_rank_by_trading_value_ratio_5d",
    "subgroup_rank_by_program_net_buy_ratio_1d",
    "subgroup_rank_by_foreign_ownership_change_1d",
    "subgroup_rank_by_foreign_ownership_change_5d",
    "relative_strength_vs_semiconductor_group_5d",
    "foreign_ownership_change_1d_x_subgroup_memory",
    "program_net_buy_ratio_1d_x_subgroup_equipment",
    "usdkrw_return_1d_x_subgroup_material",
    "nasdaq_return_1d_x_subgroup_osat",
    "sox_return_1d_x_subgroup_test",
    "peer_tsm_return_1d_x_subgroup_foundry_logic",
    "nasdaq_return_1d_x_subgroup_foundry_logic",
    "usdkrw_return_1d_x_subgroup_foundry_logic",
    "relative_strength_vs_sector_20d_x_subgroup_foundry_logic",
    "stock_rank_in_sector_by_return_5d_x_subgroup_foundry_logic",
    "nasdaq_return_1d",
    "sox_return_1d",
    "sp500_return_1d",
    "vix_close",
    "vix_return_1d",
  ],
};

const STOCK_FEATURE_GROUPS = {
  backfill_pending: BACKFILL_PENDING_FEATURES,
  investor_ratios: [
    "investor_net_buy_foreign_ratio_1d",
    "investor_net_buy_foreign_ratio_5d",
    "investor_net_buy_foreign_ratio_20d",
    "investor_net_buy_inst_ratio_1d",
    "investor_net_buy_inst_ratio_5d",
    "investor_net_buy_inst_ratio_20d",
    "investor_net_buy_retail_ratio_1d",
    "investor_net_buy_retail_ratio_5d",
    "investor_net_buy_retail_ratio_20d",
  ],
  foreign_ownership: [
    "foreign_ownership_rate",
    "foreign_ownership_rate_change_1d",
    "foreign_ownership_rate_change_5d",
  ],
  short_sale: [
    "short_sale_trade_weight_1d",
    "short_sale_trade_weight_change_5d",
  ],
  program_trading: [
    "program_net_buy_ratio_1d",
    "program_trade_ratio_1d",
  ],
  theme: [
    "theme_count_10d",
    "top_theme_profit_rate_10d",
  ],
  china_macro: [
    "china_proxy_return_1d",
    "china_proxy_return_5d",
    "china_pmi_manufacturing",
    "china_pmi_non_manufacturing",
    "china_cpi_yoy",
    "china_ppi_yoy",
    "china_usdcny_close",
    "china_proxy_return_5d_x_china_sensitive",
  ],
  trait_flags: [
    "trait_semiconductor_flag",
    "trait_chemical_material_flag",
    "trait_financial_flag",
    "trait_biotech_flag",
    "trait_construction_real_estate_flag",
    "trait_content_platform_flag",
    "trait_defensive_flag",
    "trait_industrial_flag",
    "trait_china_sensitive_flag",
    "trait_auto_transport_flag",
    "trait_theme_ai_flag",
    "trait_theme_secondary_battery_flag",
    "trait_theme_defense_flag",
  ],
  subgroup: [
    "subgroup_confidence",
    "matched_by_override",
    "subgroup_semiconductor_flag",
    "subgroup_semiconductor_memory_flag",
    "subgroup_semiconductor_foundry_flag",
    "subgroup_semiconductor_equipment_flag",
    "subgroup_semiconductor_material_flag",
    "subgroup_semiconductor_osat_flag",
    "subgroup_semiconductor_test_flag",
    "sox_return_1d_x_subgroup_semiconductor",
    "nasdaq_return_1d_x_subgroup_semiconductor",
    "usdkrw_return_1d_x_subgroup_semiconductor",
    "foreign_ownership_rate_change_1d_x_subgroup_semiconductor",
    "program_net_buy_ratio_1d_x_subgroup_semiconductor",
    "semiconductor_peer_avg_return_1d_x_subgroup_semiconductor",
    "semiconductor_peer_avg_return_3d_x_subgroup_semiconductor",
    "semiconductor_peer_avg_return_5d_x_subgroup_semiconductor",
    "semiconductor_peer_excess_vs_sox_1d_x_subgroup_semiconductor",
    "subgroup_rank_by_return_5d",
    "subgroup_rank_by_trading_value_ratio_5d",
    "subgroup_rank_by_program_net_buy_ratio_1d",
    "subgroup_rank_by_foreign_ownership_change_1d",
    "subgroup_rank_by_foreign_ownership_change_5d",
    "relative_strength_vs_semiconductor_group_5d",
    "foreign_ownership_change_1d_x_subgroup_memory",
    "program_net_buy_ratio_1d_x_subgroup_equipment",
    "usdkrw_return_1d_x_subgroup_material",
    "nasdaq_return_1d_x_subgroup_osat",
    "sox_return_1d_x_subgroup_test",
    "peer_tsm_return_1d_x_subgroup_foundry_logic",
    "nasdaq_return_1d_x_subgroup_foundry_logic",
    "usdkrw_return_1d_x_subgroup_foundry_logic",
    "relative_strength_vs_sector_20d_x_subgroup_foundry_logic",
    "stock_rank_in_sector_by_return_5d_x_subgroup_foundry_logic",
  ],
  us_equity_vol: [
    "nasdaq_return_1d",
    "sox_return_1d",
    "sp500_return_1d",
    "vix_close",
    "vix_return_1d",
    "sox_return_1d_x_subgroup_semiconductor",
    "nasdaq_return_1d_x_subgroup_semiconductor",
    "nasdaq_return_1d_x_subgroup_osat",
    "sox_return_1d_x_subgroup_test",
  ],
};

function parseFeatureGroupOverrides(name) {
  const raw = getEnv(name, "");
  if (!raw) {
    return [];
  }

  return [...new Set(
    raw
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  )];
}

function isBackfillFeatureGroupEnabled() {
  return String(getEnv("MODEL_ENABLE_BACKFILLED_FEATURES", "false")).toLowerCase() === "true";
}

function getStockFeatureCandidates() {
  const backfillPendingGroups = isBackfillFeatureGroupEnabled() ? [] : ["backfill_pending"];
  const excludedGroups = [...new Set([
    ...DEFAULT_STOCK_EXCLUDED_GROUPS,
    ...backfillPendingGroups,
    ...parseFeatureGroupOverrides("STOCK_FEATURE_EXCLUDE_GROUPS"),
  ])];

  const excludedFeatures = [...new Set(
    excludedGroups.flatMap((group) => STOCK_FEATURE_GROUPS[group] ?? []),
  )];

  return {
    candidates: FEATURE_SETS.stock.filter((name) => !excludedFeatures.includes(name)),
    excludedGroups,
    excludedFeatures,
  };
}

function chooseFeatureNames(rows, candidates, options = {}) {
  const labeledRows = rows.filter((row) => row.label === 0 || row.label === 1);
  const thresholds = [0.95, 0.9, 0.8, 0.7, 0.6];
  const coverage = Object.fromEntries(
    candidates.map((name) => {
      const finiteCount = labeledRows.filter((row) => Number.isFinite(Number(row[name]))).length;
      return [name, labeledRows.length === 0 ? 0 : finiteCount / labeledRows.length];
    }),
  );

  let selected = [];
  for (const threshold of thresholds) {
    selected = candidates.filter((name) => coverage[name] >= threshold);
    if (selected.length >= 8) {
      break;
    }
  }

  if (selected.length === 0) {
    selected = candidates.filter((name) => coverage[name] > 0);
  }

  if (typeof options.shouldForceInclude === "function") {
    const forced = candidates.filter((name) => coverage[name] > 0 && options.shouldForceInclude(name, coverage[name]));
    selected = [...new Set([...selected, ...forced])];
  }

  return {
    selected,
    coverage,
    skipped: candidates.filter((name) => !selected.includes(name)),
  };
}

function toDateText(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}

function buildSelectedSectorKeySet(rows, model, topN) {
  const grouped = new Map();

  for (const row of rows) {
    const tradeDate = toDateText(row.trade_date);
    if (!grouped.has(tradeDate)) {
      grouped.set(tradeDate, []);
    }

    grouped.get(tradeDate).push({
      tradeDate,
      sectorCode: row.entity_key,
      probability: predictProbability(model, row),
    });
  }

  const selected = new Set();

  for (const [tradeDate, groupRows] of grouped.entries()) {
    groupRows
      .sort((left, right) => right.probability - left.probability)
      .slice(0, topN)
      .forEach((row) => {
        selected.add(`${tradeDate}|${row.sectorCode}`);
      });
  }

  return selected;
}

function filterStockRowsBySelectedSectors(rows, selectedSectorKeySet) {
  return rows.filter((row) => selectedSectorKeySet.has(`${toDateText(row.trade_date)}|${row.sector_code}`));
}

async function trainOneModel(client, modelType, sourceRows, metadataOverrides = {}) {
  const rows = sourceRows;
  const sectorBackfillExcluded = !isBackfillFeatureGroupEnabled();
  const stockFeatureConfig = modelType === "stock"
    ? getStockFeatureCandidates()
    : {
      candidates: sectorBackfillExcluded
        ? FEATURE_SETS[modelType].filter((name) => !BACKFILL_PENDING_FEATURES.includes(name))
        : FEATURE_SETS[modelType],
      excludedGroups: sectorBackfillExcluded ? ["backfill_pending"] : [],
      excludedFeatures: sectorBackfillExcluded
        ? BACKFILL_PENDING_FEATURES.filter((name) => FEATURE_SETS[modelType].includes(name))
        : [],
    };
  const featureSelection = chooseFeatureNames(rows, stockFeatureConfig.candidates, {
    shouldForceInclude: (name) => modelType === "sector" && name.includes("_x_"),
  });
  const featureNames = featureSelection.selected;
  const trainingRunId = `${modelType}-training-${Date.now()}`;
  const modelVersion = `${modelType}-baseline-${Date.now()}`;
  const startedAt = new Date().toISOString();

  const trainedFrom = rows[0]?.trade_date ?? null;
  const trainedTo = rows.at(-1)?.trade_date ?? null;

  try {
    const { model, metrics } = trainLogisticRegression(rows, featureNames, {
      learningRate: modelType === "stock" ? 0.03 : 0.05,
      iterations: modelType === "stock" ? 12 : 20,
      batchSize: modelType === "stock" ? 4096 : 2048,
      l2: 0.0005,
      splitRatio: 0.8,
    });

    await saveModelRegistry(client, {
      model_version: modelVersion,
      model_type: modelType,
      feature_version: "v1",
      horizon_days: 5,
      trained_from: trainedFrom,
      trained_to: trainedTo,
      status: "active",
      metadata: {
        algorithm: "logistic_regression",
        featureNames,
        skippedFeatureNames: featureSelection.skipped,
        featureCoverage: featureSelection.coverage,
        excludedFeatureGroups: stockFeatureConfig.excludedGroups,
        excludedFeatures: stockFeatureConfig.excludedFeatures,
        sourceRowCount: sourceRows.length,
        sampledRowCount: rows.length,
        model,
        metrics,
        ...metadataOverrides,
      },
    });

    await saveTrainingRun(client, {
      training_run_id: trainingRunId,
      model_version: modelVersion,
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      status: "completed",
      metrics_json: metrics,
    });

    return {
      modelType,
      modelVersion,
      metadata: {
        model,
      },
      metrics,
    };
  } catch (error) {
    await saveModelRegistry(client, {
      model_version: modelVersion,
      model_type: modelType,
      feature_version: "v1",
      horizon_days: 5,
      trained_from: trainedFrom,
      trained_to: trainedTo,
      status: "failed",
      metadata: {
        algorithm: "logistic_regression",
        featureNames,
        skippedFeatureNames: featureSelection.skipped,
        featureCoverage: featureSelection.coverage,
        excludedFeatureGroups: stockFeatureConfig.excludedGroups,
        excludedFeatures: stockFeatureConfig.excludedFeatures,
        sourceRowCount: sourceRows.length,
        sampledRowCount: rows.length,
        error: error instanceof Error ? error.message : String(error),
        ...metadataOverrides,
      },
    });

    await saveTrainingRun(client, {
      training_run_id: trainingRunId,
      model_version: modelVersion,
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      status: "failed",
      metrics_json: {
        error: error instanceof Error ? error.message : String(error),
      },
    });
    throw error;
  }
}

async function run() {
  const result = await withClient(async (client) => {
    const sectorSourceRows = await getTrainingDataset(client, "sector");
    const sector = await trainOneModel(client, "sector", sectorSourceRows);
    const sectorModel = sector.metadata?.model;

    const stockSourceRows = await getTrainingDataset(client, "stock");
    const selectedSectorKeySet = buildSelectedSectorKeySet(sectorSourceRows, sectorModel, STOCK_PREDICTION_TOP_SECTOR_COUNT);
    const filteredStockRows = filterStockRowsBySelectedSectors(stockSourceRows, selectedSectorKeySet);

    const stock = await trainOneModel(client, "stock", filteredStockRows, {
      selectionMode: "top_sectors_only",
      selectorModelType: "sector",
      selectorModelVersion: sector.modelVersion,
      selectedSectorCount: STOCK_PREDICTION_TOP_SECTOR_COUNT,
      selectedDateSectorPairs: selectedSectorKeySet.size,
      preFilterSourceRowCount: stockSourceRows.length,
    });
    return { sector, stock };
  });

  console.log(JSON.stringify(result, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
