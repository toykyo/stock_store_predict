import { modelVersionSuffix } from "../../forex-factory-collector/model_version_suffix.mjs";
import { attachStockIndustryNews } from "../../forex-factory-collector/stock_industry_news.mjs";
import { getNaverIndustryDataProfile, FACTORS } from "./config/naver-industry-data.mjs";
import {SECTOR_KOSIS_PROXY_CODES} from "./config/industry-kosis-proxy-registry.mjs";
import { fitMaturedRows, getFeedbackSummary } from "../../forex-factory-collector/model_feedback.mjs";
import { chartSignals, STOCK_CHART_SIGNAL_FEATURES,
  decideStockChartSignalCandidate } from "../../forex-factory-collector/stock_chart_signals.mjs";
import { INDUSTRY_FEATURE_NAMES, TAXONOMY_VERSION } from "./config/model-industries.mjs";
import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fillBoundedFeatureGaps } from "./lib/stale-feature-fallback.mjs";
import { RELEASE_INDICATORS } from "./lib/macro-release-signals.mjs";
import { predictProbability, trainLogisticRegression } from "./lib/logistic-regression.mjs";
import { getTrainingDataset, MACRO_RELEASE_FEATURE_NAMES, saveModelRegistry, saveTrainingRun } from "./repositories/prediction-pipeline.mjs";

const STOCK_PREDICTION_TOP_SECTOR_COUNT = 5;
const MAX_STOCK_TRAINING_ROWS = Number(getEnv("MODEL_MAX_STOCK_TRAINING_ROWS", "50000"));
const MODEL_RECENCY_HALF_LIFE_DAYS = Number(getEnv("MODEL_RECENCY_HALF_LIFE_DAYS", "365"));
const NAVER_SEMICONDUCTOR_INDUSTRY_NO = "278";
const SEMICONDUCTOR_EXTERNAL_FEATURES = [
  "semiconductor_ai_capex_yoy",
  "semiconductor_ai_capex_qoq",
  "semiconductor_ai_capex_regime_score",
  "semiconductor_tsmc_revenue_mom",
  "semiconductor_tsmc_revenue_yoy",
  "semiconductor_foundry_cycle_score",
];
// New automated sources stay out of production training until their historical backfill is complete.
const DEFAULT_STOCK_EXCLUDED_GROUPS = ["us_equity_vol", "kr_credit_conditions_raw"];
// Broad market credit levels degraded validation accuracy; retain only targeted interactions.
const RAW_KR_CREDIT_CONDITION_FEATURES = [
  "kr_credit_spread_aa_minus_3y",
  "kr_cp_91d_rate",
];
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
    "kr_base_rate",
    "kr_credit_spread_aa_minus_3y",
    "kr_cp_91d_rate",
    "kr_cpi_yoy",
    "kr_m2_yoy",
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
    "us_high_yield_spread",
    "us_10y_breakeven_inflation",
    "us_10y_real_yield",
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
    ...MACRO_RELEASE_FEATURE_NAMES,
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
    "kr_base_rate",
    "kr_credit_spread_aa_minus_3y",
    "kr_cp_91d_rate",
    "kr_credit_spread_x_financial",
    "kr_credit_spread_x_construction",
    "kr_credit_spread_x_high_debt",
    "kr_cp_91d_rate_x_financial",
    "kr_cp_91d_rate_x_construction",
    "kr_cp_91d_rate_x_high_debt",
    "kr_cpi_yoy",
    "kr_m2_yoy",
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
    "us_high_yield_spread",
    "us_10y_breakeven_inflation",
    "us_10y_real_yield",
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
  kr_credit_conditions_raw: RAW_KR_CREDIT_CONDITION_FEATURES,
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

function getStockFeatureCandidates({ naverIndustryNo = null, naverSector = null, inheritedIndustryFeatures = [] } = {}) {
  naverSector = String(naverSector ?? "").trim();
  const isNaverSemiconductor = naverSector === "반도체와반도체장비"
    || String(naverIndustryNo ?? "") === NAVER_SEMICONDUCTOR_INDUSTRY_NO;
  const isNaverChemical = naverSector === "화학";
  const backfillPendingGroups = isBackfillFeatureGroupEnabled() ? [] : ["backfill_pending"];
  const excludedGroups = [...new Set([
    "kr_credit_conditions_raw",
    ...backfillPendingGroups,
    ...parseFeatureGroupOverrides("STOCK_FEATURE_EXCLUDE_GROUPS"),
  ])];
  const excludedFeatures = [...new Set(
    excludedGroups.flatMap((group) => STOCK_FEATURE_GROUPS[group] ?? []),
  )];

  const industryOnlyFeatures = new Set([
    ...INDUSTRY_FEATURE_NAMES,
    ...BACKFILL_PENDING_FEATURES,
    ...STOCK_FEATURE_GROUPS.trait_flags,
    ...STOCK_FEATURE_GROUPS.subgroup,
    ...STOCK_FEATURE_GROUPS.us_equity_vol,
    ...SEMICONDUCTOR_EXTERNAL_FEATURES,
    "wti_return_5d",
    "brent_return_5d",
    "copper_return_5d_x_industrial",
    "china_proxy_return_5d_x_china_sensitive",
    "gold_return_5d_x_defensive",
    "kr_credit_spread_x_financial",
    "kr_credit_spread_x_construction",
    "kr_credit_spread_x_high_debt",
    "kr_cp_91d_rate_x_financial",
    "kr_cp_91d_rate_x_construction",
    "kr_cp_91d_rate_x_high_debt",
    "usdkrw_return_1d_x_export_electronics",
    "sox_return_1d_x_semiconductor",
    "nasdaq_return_1d_x_semiconductor",
    "nasdaq_return_1d_x_osat",
    "sox_return_1d_x_test",
  ]);
  const naverProfile = getNaverIndustryDataProfile(naverSector);
  // Chemical's current factor set is retained until its forecast record is reviewed.
  // A collector becoming available must not silently add another chemical input.
  const universalFactors = new Set(["kosdaq_excess_return_vs_kospi", "usdkrw_return_1d", "us_2y_yield", "nasdaq_return_1d"]);
  const mappedIndustryCandidates = isNaverChemical ? [] : naverProfile.factors.filter(name =>
    ["collected", "partial"].includes(FACTORS[name]?.status)
    && (naverSector !== "기계" || inheritedIndustryFeatures.includes(name))
    && (naverSector !== "전기장비" || inheritedIndustryFeatures.includes(name))
    && (naverSector !== "통신장비" || inheritedIndustryFeatures.includes(name))
    && (!name.startsWith("ksic_") || inheritedIndustryFeatures.includes(name))
    && (!Object.hasOwn(SECTOR_KOSIS_PROXY_CODES, naverSector) || universalFactors.has(name) || inheritedIndustryFeatures.includes(name))
    && (!['소프트웨어', 'IT서비스'].includes(naverSector) || inheritedIndustryFeatures.includes(name)));
  const commonCandidates = FEATURE_SETS.stock.filter((name) => (
    (!Object.hasOwn(FACTORS, name) || universalFactors.has(name))
    &&
    !industryOnlyFeatures.has(name)
    && !name.startsWith("semiconductor_")
    && !name.startsWith("peer_")
    && !name.includes("_x_")
  ));
  const semiconductorCandidates = isNaverSemiconductor
    ? [
      "sox_return_1d",
      "nasdaq_return_1d",
      ...STOCK_FEATURE_GROUPS.subgroup,
      ...SEMICONDUCTOR_EXTERNAL_FEATURES,
    ]
    : [];
  const chemicalCandidates = isNaverChemical
    ? ["wti_return_5d", "brent_return_5d", "wti_naphtha_spread", "naphtha_dubai_spread"]
    : [];
  const industrySpecificCandidates = new Set([...semiconductorCandidates, ...chemicalCandidates, ...mappedIndustryCandidates]);

  return {
    candidates: [
      ...commonCandidates,
      ...MACRO_RELEASE_FEATURE_NAMES,
      ...semiconductorCandidates,
      ...chemicalCandidates,
      ...mappedIndustryCandidates,
      ...inheritedIndustryFeatures,
    ].filter((name, index, all) => all.indexOf(name) === index && (!excludedFeatures.includes(name) || inheritedIndustryFeatures.includes(name))),
    excludedGroups,
    excludedFeatures,
    industrySpecificCandidates,
    requiredCandidates: [...new Set([...(isNaverChemical ? ["wti_naphtha_spread", "naphtha_dubai_spread"] : []), ...inheritedIndustryFeatures])],
    industryFeatureProfile: naverProfile.key,
  };
}

function chooseFeatureNames(rows, candidates, options = {}) {
  const labeledRows = rows.filter((row) => row.label === 0 || row.label === 1);
  const thresholds = [0.95, 0.9, 0.8, 0.7, 0.6];
  const coverage = Object.fromEntries(
    candidates.map((name) => {
      const finiteCount = labeledRows.filter((row) => row[name] !== null && row[name] !== undefined && row[name] !== "" && Number.isFinite(Number(row[name]))).length;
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

function stableTickerHash(value) {
  let hash = 2166136261;
  for (const character of String(value ?? "")) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function toEpochDay(value) {
  const date = value instanceof Date ? value : new Date(String(value));
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) ? Math.floor(timestamp / 86400000) : null;
}

function applyRecencyWeights(rows) {
  if (!Number.isFinite(MODEL_RECENCY_HALF_LIFE_DAYS) || MODEL_RECENCY_HALF_LIFE_DAYS <= 0 || rows.length === 0) {
    return rows;
  }

  const latestEpochDay = Math.max(...rows.map((row) => toEpochDay(row.trade_date)).filter((value) => value !== null));
  if (!Number.isFinite(latestEpochDay)) {
    return rows;
  }

  return rows.map((row) => {
    const epochDay = toEpochDay(row.trade_date);
    const ageDays = epochDay === null ? 0 : Math.max(0, latestEpochDay - epochDay);
    return {
      ...row,
      sample_weight: Math.pow(0.5, ageDays / MODEL_RECENCY_HALF_LIFE_DAYS),
    };
  });
}

async function getLatestFeatureDate(client, modelType) {
  const table = modelType === "sector" ? "sector_feature_daily" : "stock_feature_daily";
  const { rows } = await client.query(`select max(trade_date)::text as trade_date from ${table}`);
  return rows[0]?.trade_date ? String(rows[0].trade_date).slice(0, 10) : null;
}

function sampleStockTrainingRows(rows, modelType) {
  if (!modelType.startsWith("stock") || !Number.isFinite(MAX_STOCK_TRAINING_ROWS) || rows.length <= MAX_STOCK_TRAINING_ROWS) {
    return rows;
  }

  const byDate = new Map();
  for (const row of rows) {
    const date = toDateText(row.trade_date);
    if (!byDate.has(date)) {
      byDate.set(date, []);
    }
    byDate.get(date).push(row);
  }

  const perDateLimit = Math.max(1, Math.floor(MAX_STOCK_TRAINING_ROWS / byDate.size));
  const sampled = [];
  for (const dateRows of byDate.values()) {
    dateRows
      .sort((left, right) => stableTickerHash(left.entity_key) - stableTickerHash(right.entity_key))
      .slice(0, perDateLimit)
      .forEach((row) => sampled.push(row));
  }
  return sampled;
}

async function trainOneModel(client, modelType, sourceRows, metadataOverrides = {}, activate = true) {
  const rows = applyRecencyWeights(sampleStockTrainingRows(sourceRows, modelType));
  const dataAsOf = await getLatestFeatureDate(client, modelType);
  const sectorBackfillExcluded = !isBackfillFeatureGroupEnabled();
  const horizonDays = modelType === "stock_1d" ? 1 : modelType === "stock_20d" ? 20 : modelType === "stock_60d" ? 60 : 5;
  const industryModel = modelType.startsWith("stock") && metadataOverrides.selectionMode === "industry_selected_stock" && metadataOverrides.naverSector
    ? (await client.query(`select model_version, metadata->'featureNames' as feature_names
        from model_registry where status='active' and model_type=$1 and metadata->>'naverSector'=$2
        order by created_at desc limit 1`, [`naver_industry_${horizonDays}d`, metadataOverrides.naverSector])).rows[0]
    : null;
  const inheritedIndustryFeatures = Array.isArray(industryModel?.feature_names) ? industryModel.feature_names : [];
  const stockFeatureConfig = modelType.startsWith("stock")
    ? getStockFeatureCandidates({
      naverIndustryNo: metadataOverrides.naverIndustryNo,
      naverSector: metadataOverrides.naverSector,
      inheritedIndustryFeatures,
    })
    : {
      candidates: FEATURE_SETS[modelType].filter((name) => ![
        ...(sectorBackfillExcluded ? BACKFILL_PENDING_FEATURES : []),
        ...RAW_KR_CREDIT_CONDITION_FEATURES,
      ].includes(name)),
      excludedGroups: [
        ...(sectorBackfillExcluded ? ["backfill_pending"] : []),
        "kr_credit_conditions_raw",
      ],
      excludedFeatures: [
        ...(sectorBackfillExcluded ? BACKFILL_PENDING_FEATURES : []),
        ...RAW_KR_CREDIT_CONDITION_FEATURES,
      ].filter((name) => FEATURE_SETS[modelType].includes(name)),
    };
  if (metadataOverrides.selectionMode === "industry_selected_stock") fillBoundedFeatureGaps(rows);
  const featureSelection = chooseFeatureNames(rows, stockFeatureConfig.candidates, {
    shouldForceInclude: (name, coverage) => (
      (modelType === "sector" && coverage > 0 && name.includes("_x_"))
      || (stockFeatureConfig.industrySpecificCandidates?.has(name) && coverage >= 0.75)
    ),
  });
  const recentFeatureRows = metadataOverrides.selectionMode === "industry_selected_stock" && metadataOverrides.ticker
    ? (await client.query(`select to_jsonb(feature) as values
        from stock_feature_daily feature where feature.ticker=$1
          and feature.trade_date<=$2::date order by feature.trade_date desc limit 4`,
      [metadataOverrides.ticker, dataAsOf])).rows.reverse().map((row) => row.values)
    : [];
  const latestFallbacks = fillBoundedFeatureGaps(recentFeatureRows)
    .filter((entry) => entry.tradeDate === dataAsOf);
  const latestFeatureValues = recentFeatureRows.at(-1)?.trade_date === dataAsOf
    ? recentFeatureRows.at(-1) : null;
  // Historical coverage alone is insufficient: an optional input must also
  // exist on the date when this model will issue its next prediction.
  const latestUnavailableCandidates = latestFeatureValues
    ? featureSelection.selected.filter((name) => Object.hasOwn(latestFeatureValues, name)
      && (latestFeatureValues[name] === null || latestFeatureValues[name] === undefined
        || !Number.isFinite(Number(latestFeatureValues[name]))))
    : [];
  let featureNames = [...new Set([
    ...featureSelection.selected.filter((name) => !latestUnavailableCandidates.includes(name)),
    ...(stockFeatureConfig.requiredCandidates ?? []),
  ])];
  const completeTrainingRows = rows.filter((row) => (
    (row.label === 0 || row.label === 1)
    && featureNames.every((name) => row[name] !== null && row[name] !== undefined && row[name] !== "" && Number.isFinite(Number(row[name])))
  ));
  const trainingRunId = `${modelType}-training-${Date.now()}`;
  const modelVersion = `${modelType}-baseline-${modelVersionSuffix()}`;
  const startedAt = new Date().toISOString();

  const trainedFrom = rows[0]?.trade_date ?? null;
  const trainedTo = rows.at(-1)?.trade_date ?? null;

  try {
    if (metadataOverrides.selectionMode === "industry_selected_stock") {
      if (!latestFeatureValues) {
        throw new Error(`No current stock feature row for ${metadataOverrides.ticker} on ${dataAsOf}`);
      }
      const missingRequired = stockFeatureConfig.requiredCandidates?.filter((name) => !(name in (rows.at(-1) ?? {})) || featureSelection.coverage[name] === 0) ?? [];
      if (missingRequired.length) {
        throw new Error(`Active industry factors unavailable for ${metadataOverrides.ticker} ${horizonDays}D: ${missingRequired.join(", ")}`);
      }
    }
    if (metadataOverrides.selectionMode === "industry_selected_stock" && completeTrainingRows.length < 120) {
      throw new Error(`Not enough complete-case rows for industry-selected model (required: 120, available: ${completeTrainingRows.length}).`);
    }
    const fit = metadataOverrides.selectionMode === "industry_selected_stock"
      ? (input, names, options) => fitMaturedRows(input, names, horizonDays, options)
      : trainLogisticRegression;
    const feedback = metadataOverrides.ticker
      ? await getFeedbackSummary(client, {ticker:metadataOverrides.ticker,horizon:horizonDays,asOf:dataAsOf})
      : null;
    const fitOptions = {
      learningRate: modelType.startsWith("stock") ? 0.03 : 0.05,
      iterations: modelType.startsWith("stock") ? 12 : 20,
      batchSize: modelType.startsWith("stock") ? 4096 : 2048,
      l2: 0.0005,
      splitRatio: 0.8,
    };
    let chosenFit = fit(completeTrainingRows, featureNames, fitOptions);
    let chosenTrainingRows = completeTrainingRows;
    let chartSignalTrial = { decision: "not_applicable", apply: false };
    if (metadataOverrides.selectionMode === "industry_selected_stock") {
      const latestSignals = chartSignals(latestFeatureValues);
      const chartComparableRows = completeTrainingRows.filter((row) =>
        STOCK_CHART_SIGNAL_FEATURES.every((name) => row[name] !== null && row[name] !== undefined
          && Number.isFinite(Number(row[name]))));
      const latestComplete = STOCK_CHART_SIGNAL_FEATURES.every((name) =>
        latestSignals[name] !== null && Number.isFinite(Number(latestSignals[name])));
      if (latestComplete && chartComparableRows.length >= 120) {
        try {
          const candidateNames = [...featureNames, ...STOCK_CHART_SIGNAL_FEATURES];
          const matchedBaseFit = chartComparableRows.length === completeTrainingRows.length
            ? chosenFit : fit(chartComparableRows, featureNames, fitOptions);
          const candidateFit = fit(chartComparableRows, candidateNames, fitOptions);
          chartSignalTrial = { ...decideStockChartSignalCandidate(matchedBaseFit.metrics, candidateFit.metrics),
            matchedRows: chartComparableRows.length, baseRows: completeTrainingRows.length };
          if (chartSignalTrial.apply) {
            featureNames = candidateNames;
            chosenFit = candidateFit;
            chosenTrainingRows = chartComparableRows;
          }
        } catch (error) {
          chartSignalTrial = { decision: "candidate_fit_failed", apply: false,
            error: error instanceof Error ? error.message : String(error) };
        }
      } else {
        chartSignalTrial = { decision: "insufficient_chart_inputs", apply: false,
          matchedRows: chartComparableRows.length, baseRows: completeTrainingRows.length,
          latestComplete };
      }
    }
    const { model, metrics } = chosenFit;

    await saveModelRegistry(client, {
      model_version: modelVersion,
      model_type: modelType,
      feature_version: "v2",
      horizon_days: modelType === "stock_1d" ? 1 : modelType === "stock_20d" ? 20 : modelType === "stock_60d" ? 60 : 5,
      trained_from: trainedFrom,
      trained_to: trainedTo,
      status: activate ? "active" : "candidate",
      metadata: {
        algorithm: "logistic_regression",
        chartSignalTrial,
        feedback,
        modelIndustryTaxonomy: TAXONOMY_VERSION,
        modelIndustryMode: "asof",
        featureNames,
        inheritedIndustryModelVersion: industryModel?.model_version ?? null,
        inheritedIndustryFeatures,
        macroReleaseFeatures: {
          sourceTable: "macro_release_signal_daily",
          indicators: RELEASE_INDICATORS.map(({ key, country }) => ({ key, country })),
          fields: ["event_<indicator>_surprise", "event_<indicator>_present"],
          surprise: "actual-minus-forecast, decayed by half every five trading sessions",
          availableForTradingDays: 20,
        },
        skippedFeatureNames: [...new Set([...featureSelection.skipped, ...latestUnavailableCandidates])].filter((name) => !featureNames.includes(name)),
        latestFeatureFallbacks: latestFallbacks.filter((entry) => featureNames.includes(entry.feature)),
        featureCoverage: featureSelection.coverage,
        excludedFeatureGroups: stockFeatureConfig.excludedGroups,
        excludedFeatures: stockFeatureConfig.excludedFeatures,
        sourceRowCount: sourceRows.length,
        sampledRowCount: rows.length,
        usableTrainingRowCount: chosenTrainingRows.length,
        industryFeatureProfile: stockFeatureConfig.industryFeatureProfile ?? null,
        dataAsOf,
        recencyWeighting: {
          enabled: Number.isFinite(MODEL_RECENCY_HALF_LIFE_DAYS) && MODEL_RECENCY_HALF_LIFE_DAYS > 0,
          halfLifeDays: MODEL_RECENCY_HALF_LIFE_DAYS,
        },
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
        chartSignalTrial,
      },
      metrics,
    };
  } catch (error) {
    console.error(JSON.stringify({ diagnostic: "individual-training-failure", modelType, ticker: metadataOverrides.ticker ?? null, sourceRows: sourceRows.length, usableRows: rows.length, selectedFeatures: featureNames.length, positiveLabels: rows.filter((row) => Number(row.label) === 1).length, negativeLabels: rows.filter((row) => Number(row.label) === 0).length, error: error instanceof Error ? error.message : String(error) }));
    await saveModelRegistry(client, {
      model_version: modelVersion,
      model_type: modelType,
      feature_version: "v1",
      horizon_days: modelType === "stock_1d" ? 1 : modelType === "stock_20d" ? 20 : modelType === "stock_60d" ? 60 : 5,
      trained_from: trainedFrom,
      trained_to: trainedTo,
      status: "failed",
      metadata: {
        algorithm: "logistic_regression",
        modelIndustryTaxonomy: TAXONOMY_VERSION,
        modelIndustryMode: "asof",
        featureNames,
        skippedFeatureNames: [...new Set([...featureSelection.skipped, ...latestUnavailableCandidates])],
        featureCoverage: featureSelection.coverage,
        excludedFeatureGroups: stockFeatureConfig.excludedGroups,
        excludedFeatures: stockFeatureConfig.excludedFeatures,
        sourceRowCount: sourceRows.length,
        sampledRowCount: rows.length,
        usableTrainingRowCount: completeTrainingRows.length,
        industryFeatureProfile: stockFeatureConfig.industryFeatureProfile ?? null,
        dataAsOf,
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
  const requestedModelType = process.argv
    .find((argument) => argument.startsWith("--modelType="))
    ?.split("=")[1] ?? null;
  const activate = !process.argv.includes("--candidate");
  const requestedTicker = process.argv.find((argument) => argument.startsWith("--ticker="))?.split("=")[1] ?? null;
  const requestedBusinessGroup = process.argv.find((argument) => argument.startsWith("--businessGroup="))?.split("=")[1] ?? null;
  const requestedNaverSector = process.argv.find((argument) => argument.startsWith("--naverSector="))?.split("=")[1] ?? null;
  const requestedNaverIndustryNo = process.argv.find((argument) => argument.startsWith("--naverIndustryNo="))?.split("=")[1] ?? null;
  const result = await withClient(async (client) => {
    if (requestedTicker && requestedModelType?.startsWith("stock")) {
      const sourceRows = await getTrainingDataset(client, requestedModelType, { ticker: requestedTicker, businessGroup: requestedBusinessGroup, selectedIndustryModel: true });
      await attachStockIndustryNews(client, sourceRows);
      return { stock: await trainOneModel(client, requestedModelType, sourceRows, { selectionMode: "industry_selected_stock", ticker: requestedTicker, businessGroup: requestedBusinessGroup, officialIndustrySource: "NAVER", naverIndustryNo: requestedNaverIndustryNo, naverSector: requestedNaverSector }, activate) };
    }
    if (requestedModelType === "stock_1d") {
      const stockOneDaySourceRows = await getTrainingDataset(client, "stock_1d");
      const stockOneDay = await trainOneModel(client, "stock_1d", stockOneDaySourceRows, {
        selectionMode: "all_financially_eligible_stocks",
        predictionTiming: "after_close_for_next_trading_day",
      }, activate);
      return { stockOneDay };
    }

    if (requestedModelType === "stock") {
      const stockSourceRows = await getTrainingDataset(client, "stock");
      const stock = await trainOneModel(client, "stock", stockSourceRows, {
        selectionMode: "all_financially_eligible_stocks",
      }, activate);
      return { stock };
    }

    const sectorSourceRows = await getTrainingDataset(client, "sector");
    const sector = await trainOneModel(client, "sector", sectorSourceRows, {}, activate);
    const stockSourceRows = await getTrainingDataset(client, "stock");
    const stock = await trainOneModel(client, "stock", stockSourceRows, {
      selectionMode: "all_financially_eligible_stocks",
    }, activate);
    const stockOneDaySourceRows = await getTrainingDataset(client, "stock_1d");
    const stockOneDay = await trainOneModel(client, "stock_1d", stockOneDaySourceRows, {
      selectionMode: "all_financially_eligible_stocks",
      predictionTiming: "after_close_for_next_trading_day",
    }, activate);
    return { sector, stock, stockOneDay };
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
