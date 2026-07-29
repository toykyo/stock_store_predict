export const BATCH_STEPS = [
  {
    name: "validate_trade_date",
    description: "Validate the requested trade date and skip weekends.",
    output: "In-memory validation result",
  },
  {
    name: "sync_stock_master",
    description: "Refresh KOSPI and KOSDAQ stock master payloads from KRX basic info APIs.",
    output: "stock_master upsert payload",
  },
  {
    name: "load_kiwoom_stock_info",
    description: "Collect Kiwoom stock info metadata and upName-based sector classification from REST API ka10100 when the monthly refresh window is due.",
    output: "stock_master metadata and stock_industry_classification upsert payload",
  },
  {
    name: "load_market_daily_factors",
    description: "Collect market-level factors from KRX index APIs, ECOS, FRED, China macro sources, Alpha Vantage, Yahoo Finance proxies, and semiconductor external driver feeds.",
    output: "market_daily_factors upsert payload",
  },
  {
    name: "load_stock_daily_snapshot",
    description: "Collect KOSPI and KOSDAQ daily stock OHLCV payloads by trade date.",
    output: "stock_daily_snapshot upsert payload",
  },
  {
    name: "load_kiwoom_foreign_ownership",
    description: "Collect stock-level foreign ownership snapshots from Kiwoom REST API ka10008.",
    output: "stock_foreign_ownership_daily upsert payload",
  },
  {
    name: "load_kiwoom_investor_flow_ranks",
    description: "Collect market-level institutional and foreign net-buy rank snapshots from Kiwoom REST API ka10131.",
    output: "stock_investor_flow_rank_snapshot upsert payload",
  },
  {
    name: "load_kiwoom_short_sale",
    description: "Collect stock-level short-sale trend snapshots from Kiwoom REST API ka10014.",
    output: "stock_short_sale_daily upsert payload",
  },
  {
    name: "load_kiwoom_themes",
    description: "Collect Kiwoom theme groups and theme component snapshots from ka90001 and ka90002.",
    output: "theme_group_snapshot and theme_component_snapshot upsert payload",
  },
  {
    name: "load_kiwoom_program_trading",
    description: "Collect stock-level program trading snapshots from Kiwoom REST API ka90004.",
    output: "stock_program_trading_daily upsert payload",
  },
  {
    name: "load_dart_disclosure_events",
    description: "Collect DART disclosure events for the trade date and persist raw disclosure rows.",
    output: "dart_disclosure_event upsert payload",
  },
  {
    name: "load_dart_financial_statements",
    description: "Collect DART financial statement raw rows for newly disclosed periodic filings on the trade date.",
    output: "stock_financial_statement_raw upsert payload",
  },
  {
    name: "build_stock_disclosure_daily",
    description: "Aggregate raw DART disclosures into stock-level daily disclosure features.",
    output: "stock_disclosure_daily rebuild result",
  },
  {
    name: "build_stock_financial_daily",
    description: "Rebuild normalized financial snapshots, ratios, and as-of daily financial judgement rows.",
    output: "stock_financial_snapshot / stock_financial_ratio_snapshot / stock_financial_asof_daily rebuild result",
  },
  {
    name: "build_sector_daily_snapshot",
    description: "Aggregate sector-level daily metrics from stock snapshots and index series.",
    output: "sector_daily_snapshot upsert payload",
  },
  {
    name: "build_stock_trait_profiles",
    description: "Build per-stock trait profiles and recommended driver maps from sector classification and recent themes.",
    output: "stock_trait_profile_daily upsert payload",
  },
  {
    name: "build_macro_daily",
    description: "Normalize market-wide macro indicators, macro event flags, and derived macro features.",
    output: "macro_indicator_daily / macro_event_calendar / macro_feature_daily rebuild result",
  },
  {
    name: "build_feature_target_daily",
    description: "Refresh derived feature and target tables for sector and stock prediction.",
    output: "feature/target rebuild result",
  },
  {
    name: "run_prediction_models",
    description: "Apply active baseline models to the latest feature rows and refresh prediction evaluations.",
    output: "prediction upsert payload",
  },
  {
    name: "run_quality_checks",
    description: "Validate duplicates, missing values, and row-count anomalies before downstream processing.",
    output: "quality report",
  },
];

export const SOURCE_MAP = {
  stock_master: ["유가증권종목기본정보", "코스닥종목기본정보"],
  stock_industry_classification: ["Kiwoom REST ka10100 upName"],
  market_daily_factors: ["KOSPI시리즈일별시세정보", "KOSDAQ시리즈일별시세정보", "ECOS", "FRED", "China macro sources", "Alpha Vantage", "Yahoo Finance", "Semiconductor external feeds", "Fed/BLS/BOK calendars"],
  semiconductor_external_factor_daily: ["CSV or JSON/API source for semiconductor external drivers"],
  stock_daily_snapshot: ["유가증권일별매매정보", "코스닥일별매매정보"],
  stock_foreign_ownership_daily: ["Kiwoom REST ka10008 (planned)"],
  stock_investor_flow_rank_snapshot: ["Kiwoom REST ka10131 (planned)"],
  stock_short_sale_daily: ["Kiwoom REST ka10014 (planned)"],
  theme_group_snapshot: ["Kiwoom REST ka90001 (planned)"],
  theme_component_snapshot: ["Kiwoom REST ka90002 (planned)"],
  stock_program_trading_daily: ["Kiwoom REST ka90004 (planned)"],
  dart_disclosure_event: ["OpenDART list.json"],
  stock_financial_statement_raw: ["OpenDART fnlttSinglAcntAll.json", "Derived from dart_disclosure_event periodic filings"],
  stock_financial_snapshot: ["Derived from stock_financial_statement_raw"],
  stock_financial_ratio_snapshot: ["Derived from stock_financial_snapshot"],
  stock_financial_asof_daily: ["Derived from stock_financial_ratio_snapshot + stock_daily_snapshot"],
  stock_disclosure_daily: ["Derived from dart_disclosure_event"],
  macro_indicator_daily: ["Derived from market_daily_factors normalized macro registry"],
  macro_event_calendar: ["Derived from market_daily_factors event flags"],
  macro_feature_daily: ["Derived from market_daily_factors and macro_indicator_daily"],
  sector_daily_snapshot: ["Derived from stock_daily_snapshot + stock_industry_classification"],
  stock_trait_profile_daily: ["Derived from stock_daily_snapshot + stock_industry_classification + theme_component_snapshot"],
  feature_target_daily: ["Derived from sector_daily_snapshot + stock_daily_snapshot + market_daily_factors + macro_feature_daily"],
  prediction_daily: ["Derived from active model_registry + latest feature tables"],
};
