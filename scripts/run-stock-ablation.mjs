import { mkdir, appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { closePool, withClient } from "./lib/db.mjs";
import { predictProbability, trainLogisticRegression } from "./lib/logistic-regression.mjs";
import { getTrainingDataset } from "./repositories/prediction-pipeline.mjs";

const STOCK_PREDICTION_TOP_SECTOR_COUNT = 5;
const ARTIFACT_DIR = "artifacts/ablation-history";
const HISTORY_FILE = "stock-ablation-history.jsonl";

const STOCK_FEATURE_SET = [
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
  "semiconductor_ai_capex_yoy_x_subgroup_semiconductor",
  "semiconductor_ai_capex_qoq_x_subgroup_semiconductor",
  "semiconductor_ai_capex_regime_x_subgroup_semiconductor",
  "semiconductor_tsmc_revenue_mom_x_subgroup_semiconductor",
  "semiconductor_tsmc_revenue_yoy_x_subgroup_semiconductor",
  "semiconductor_foundry_cycle_x_subgroup_semiconductor",
  "sox_return_1d_x_subgroup_semiconductor",
  "nasdaq_return_1d_x_subgroup_semiconductor",
  "usdkrw_return_1d_x_subgroup_semiconductor",
  "foreign_ownership_rate_change_1d_x_subgroup_semiconductor",
  "program_net_buy_ratio_1d_x_subgroup_semiconductor",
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
];

const FEATURE_GROUPS = {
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
    "semiconductor_ai_capex_yoy_x_subgroup_semiconductor",
    "semiconductor_ai_capex_qoq_x_subgroup_semiconductor",
    "semiconductor_ai_capex_regime_x_subgroup_semiconductor",
    "semiconductor_tsmc_revenue_mom_x_subgroup_semiconductor",
    "semiconductor_tsmc_revenue_yoy_x_subgroup_semiconductor",
    "semiconductor_foundry_cycle_x_subgroup_semiconductor",
    "sox_return_1d_x_subgroup_semiconductor",
    "nasdaq_return_1d_x_subgroup_semiconductor",
    "usdkrw_return_1d_x_subgroup_semiconductor",
    "foreign_ownership_rate_change_1d_x_subgroup_semiconductor",
    "program_net_buy_ratio_1d_x_subgroup_semiconductor",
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
  subgroup_meta: [
    "subgroup_confidence",
    "matched_by_override",
  ],
  subgroup_flags: [
    "subgroup_semiconductor_flag",
    "subgroup_semiconductor_memory_flag",
    "subgroup_semiconductor_equipment_flag",
    "subgroup_semiconductor_material_flag",
    "subgroup_semiconductor_osat_flag",
    "subgroup_semiconductor_test_flag",
  ],
  subgroup_interactions: [
    "sox_return_1d_x_subgroup_semiconductor",
    "nasdaq_return_1d_x_subgroup_semiconductor",
    "usdkrw_return_1d_x_subgroup_semiconductor",
    "foreign_ownership_rate_change_1d_x_subgroup_semiconductor",
    "program_net_buy_ratio_1d_x_subgroup_semiconductor",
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
  ],
  semiconductor_external: [
    "semiconductor_ai_capex_yoy_x_subgroup_semiconductor",
    "semiconductor_ai_capex_qoq_x_subgroup_semiconductor",
    "semiconductor_ai_capex_regime_x_subgroup_semiconductor",
    "semiconductor_tsmc_revenue_mom_x_subgroup_semiconductor",
    "semiconductor_tsmc_revenue_yoy_x_subgroup_semiconductor",
    "semiconductor_foundry_cycle_x_subgroup_semiconductor",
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

const EXPERIMENTS = [
  {
    id: "baseline_current",
    description: "Current active stock feature set as-is",
    excludeGroups: [],
  },
  {
    id: "drop_short_sale",
    description: "Exclude short-sale features",
    excludeGroups: ["short_sale"],
  },
  {
    id: "drop_program_trading",
    description: "Exclude program-trading features",
    excludeGroups: ["program_trading"],
  },
  {
    id: "drop_theme",
    description: "Exclude theme features",
    excludeGroups: ["theme"],
  },
  {
    id: "drop_foreign_ownership",
    description: "Exclude foreign-ownership features",
    excludeGroups: ["foreign_ownership"],
  },
  {
    id: "drop_investor_ratios",
    description: "Exclude investor-ratio features",
    excludeGroups: ["investor_ratios"],
  },
  {
    id: "drop_all_kiwoom_additions",
    description: "Exclude all Kiwoom-derived additions",
    excludeGroups: [
      "investor_ratios",
      "foreign_ownership",
      "short_sale",
      "program_trading",
      "theme",
    ],
  },
  {
    id: "drop_china_macro",
    description: "Exclude China macro features",
    excludeGroups: ["china_macro"],
  },
  {
    id: "drop_trait_flags",
    description: "Exclude stock trait flag features",
    excludeGroups: ["trait_flags"],
  },
  {
    id: "drop_subgroup",
    description: "Exclude subgroup features",
    excludeGroups: ["subgroup"],
  },
  {
    id: "drop_subgroup_meta",
    description: "Exclude subgroup meta features",
    excludeGroups: ["subgroup_meta"],
  },
  {
    id: "drop_subgroup_flags",
    description: "Exclude subgroup membership flags",
    excludeGroups: ["subgroup_flags"],
  },
  {
    id: "drop_subgroup_interactions",
    description: "Exclude subgroup interaction features",
    excludeGroups: ["subgroup_interactions"],
  },
  {
    id: "drop_semiconductor_external",
    description: "Exclude AI CAPEX and TSMC semiconductor external interactions",
    excludeGroups: ["semiconductor_external"],
  },
  {
    id: "drop_us_equity_vol",
    description: "Exclude Nasdaq/SOX/SP500/VIX-related features",
    excludeGroups: ["us_equity_vol"],
  },
];

function toDateText(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}

function chooseFeatureNames(rows, candidates) {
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

  return {
    selected,
    coverage,
    skipped: candidates.filter((name) => !selected.includes(name)),
  };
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

function flattenExcludedFeatures(excludeGroups) {
  return [...new Set(excludeGroups.flatMap((group) => FEATURE_GROUPS[group] ?? []))];
}

function roundMetric(value) {
  return Number.isFinite(value) ? Number(value.toFixed(6)) : value;
}

async function getActiveSectorModel(client) {
  const { rows } = await client.query(`
    select model_version, metadata
    from model_registry
    where model_type = 'sector'
      and status = 'active'
    order by created_at desc
    limit 1
  `);

  const model = rows[0]?.metadata?.model;
  if (!model) {
    throw new Error("Active sector model metadata is missing.");
  }

  return {
    modelVersion: rows[0].model_version,
    model,
  };
}

async function persistHistory(payload) {
  await mkdir(ARTIFACT_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(":", "").replaceAll(".", "");
  const filePath = join(ARTIFACT_DIR, `stock-ablation-${timestamp}.json`);
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await appendFile(join(ARTIFACT_DIR, HISTORY_FILE), `${JSON.stringify(payload)}\n`, "utf8");
  return filePath;
}

async function run() {
  const startedAt = new Date().toISOString();

  const payload = await withClient(async (client) => {
    const sectorSourceRows = await getTrainingDataset(client, "sector");
    const activeSector = await getActiveSectorModel(client);
    const selectedSectorKeySet = buildSelectedSectorKeySet(
      sectorSourceRows,
      activeSector.model,
      STOCK_PREDICTION_TOP_SECTOR_COUNT,
    );

    const stockSourceRows = await getTrainingDataset(client, "stock");
    const filteredStockRows = filterStockRowsBySelectedSectors(stockSourceRows, selectedSectorKeySet);

    const experiments = [];
    for (const experiment of EXPERIMENTS) {
      const excludedFeatures = flattenExcludedFeatures(experiment.excludeGroups);
      const candidateFeatures = STOCK_FEATURE_SET.filter((name) => !excludedFeatures.includes(name));
      const featureSelection = chooseFeatureNames(filteredStockRows, candidateFeatures);
      const { metrics } = trainLogisticRegression(filteredStockRows, featureSelection.selected, {
        learningRate: 0.03,
        iterations: 12,
        batchSize: 4096,
        l2: 0.0005,
        splitRatio: 0.8,
      });

      experiments.push({
        id: experiment.id,
        description: experiment.description,
        adjusted: {
          excludeGroups: experiment.excludeGroups,
          excludedFeatures,
          candidateFeatureCount: candidateFeatures.length,
          selectedFeatureCount: featureSelection.selected.length,
        },
        metrics: {
          trainingRows: metrics.trainingRows,
          validationRows: metrics.validationRows,
          accuracy: roundMetric(metrics.accuracy),
          auc: roundMetric(metrics.auc),
          topBucketHitRatio: roundMetric(metrics.topBucketHitRatio),
          topBucketAvgExcess: roundMetric(metrics.topBucketAvgExcess),
        },
        selectedFeatures: featureSelection.selected,
        skippedFeatures: featureSelection.skipped,
      });
    }

    experiments.sort((left, right) => right.metrics.topBucketAvgExcess - left.metrics.topBucketAvgExcess);

    return {
      startedAt,
      finishedAt: new Date().toISOString(),
      selectorSectorModelVersion: activeSector.modelVersion,
      selectedSectorCount: STOCK_PREDICTION_TOP_SECTOR_COUNT,
      selectedDateSectorPairs: selectedSectorKeySet.size,
      stockSourceRowCount: stockSourceRows.length,
      filteredStockRowCount: filteredStockRows.length,
      experiments,
    };
  });

  const filePath = await persistHistory(payload);
  console.log(JSON.stringify({ artifact: filePath, ...payload }, null, 2));
}

run()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
