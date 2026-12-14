function chunkRows(rows, size = 500) {
  const batches = [];
  for (let index = 0; index < rows.length; index += size) {
    batches.push(rows.slice(index, index + size));
  }
  return batches;
}

async function ensureMacroTables(client) {
  await client.query(`
    alter table if exists market_daily_factors add column if not exists gold_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists gold_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists copper_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists china_proxy_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists china_proxy_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists china_pmi_manufacturing numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists china_pmi_non_manufacturing numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists china_cpi_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists china_ppi_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists china_usdcny_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists china_industrial_production_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists china_retail_sales_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists bdi_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists bdi_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists bdi_observed_date date;
    alter table if exists market_daily_factors add column if not exists scfi_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists scfi_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists scfi_observed_date date;
    alter table if exists market_daily_factors add column if not exists peer_nvda_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists peer_nvda_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists peer_tsm_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists peer_tsm_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists peer_asml_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists peer_asml_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists peer_mu_close numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists peer_mu_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_peer_avg_return_1d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_ai_capex_value numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_ai_capex_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_ai_capex_qoq numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_ai_capex_regime_score numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_tsmc_revenue_value numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_tsmc_revenue_mom numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_tsmc_revenue_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_foundry_cycle_score numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_dram_price_spot numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_dram_price_return_5d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_nand_price_spot numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_nand_price_return_5d numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_hbm_supply_signal numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists semiconductor_memory_cycle_score numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_fed_funds_rate numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists us_fed_balance_sheet numeric(24, 6);
    alter table if exists market_daily_factors add column if not exists us_cpi_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_core_cpi_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_unemployment_rate numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_consumer_sentiment numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists us_industrial_production_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_retail_sales_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_base_rate numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_credit_spread_aa_minus_3y numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_cp_91d_rate numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_cpi_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_m2_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_high_yield_spread numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_10y_breakeven_inflation numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists us_10y_real_yield numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_export_yoy numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_consumer_sentiment numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists kr_leading_index_cycle numeric(18, 6);
    alter table if exists market_daily_factors add column if not exists kr_unemployment_rate numeric(12, 6);
    alter table if exists market_daily_factors add column if not exists kr_manufacturing_bsi numeric(18, 6);

    create table if not exists macro_indicator_daily (
      trade_date date not null,
      indicator_key varchar(80) not null,
      indicator_name varchar(200) not null,
      category varchar(50) not null,
      value numeric(24, 6) not null,
      unit varchar(30),
      source varchar(80) not null,
      collected_at timestamp not null default current_timestamp,
      primary key (trade_date, indicator_key)
    );

    create table if not exists macro_event_calendar (
      event_date date not null,
      event_key varchar(80) not null,
      event_name varchar(200) not null,
      event_group varchar(50) not null,
      impact_scope varchar(20) not null default 'market',
      severity varchar(20) not null default 'medium',
      note text,
      source varchar(80) not null,
      collected_at timestamp not null default current_timestamp,
      primary key (event_date, event_key)
    );

    create table if not exists macro_feature_daily (
      trade_date date primary key,
      kospi_return_1d numeric(12, 6),
      kosdaq_return_1d numeric(12, 6),
      kosdaq_excess_return_vs_kospi numeric(12, 6),
      usdkrw_close numeric(18, 6),
      usdkrw_return_1d numeric(12, 6),
      usdkrw_return_5d numeric(12, 6),
      dxy_close numeric(18, 6),
      dxy_return_5d numeric(12, 6),
      kr_3y_yield numeric(12, 6),
      kr_10y_yield numeric(12, 6),
      kr_3y_change_5d numeric(12, 6),
      kr_10y_change_5d numeric(12, 6),
      kr_term_spread_10y_3y numeric(12, 6),
      us_2y_yield numeric(12, 6),
      us_10y_yield numeric(12, 6),
      us_2y_change_5d numeric(12, 6),
      us_10y_change_5d numeric(12, 6),
      us_term_spread_10y_2y numeric(12, 6),
      wti_close numeric(18, 6),
      wti_return_5d numeric(12, 6),
      brent_close numeric(18, 6),
      brent_return_5d numeric(12, 6),
      gold_close numeric(18, 6),
      gold_return_5d numeric(12, 6),
      copper_close numeric(18, 6),
      copper_return_5d numeric(12, 6),
      china_proxy_close numeric(18, 6),
      china_proxy_return_1d numeric(12, 6),
      china_proxy_return_5d numeric(12, 6),
      china_pmi_manufacturing numeric(12, 6),
      china_pmi_non_manufacturing numeric(12, 6),
      china_cpi_yoy numeric(12, 6),
      china_ppi_yoy numeric(12, 6),
      china_usdcny_close numeric(18, 6),
      china_industrial_production_yoy numeric(12, 6),
      china_retail_sales_yoy numeric(12, 6),
      bdi_close numeric(18, 6),
      bdi_return_5d numeric(12, 6),
      bdi_observed_date date,
      scfi_close numeric(18, 6),
      scfi_return_5d numeric(12, 6),
      scfi_observed_date date,
      peer_nvda_close numeric(18, 6),
      peer_nvda_return_1d numeric(12, 6),
      peer_tsm_close numeric(18, 6),
      peer_tsm_return_1d numeric(12, 6),
      peer_asml_close numeric(18, 6),
      peer_asml_return_1d numeric(12, 6),
      peer_mu_close numeric(18, 6),
      peer_mu_return_1d numeric(12, 6),
      semiconductor_peer_avg_return_1d numeric(12, 6),
      semiconductor_peer_avg_return_3d numeric(12, 6),
      semiconductor_peer_avg_return_5d numeric(12, 6),
      semiconductor_peer_excess_vs_sox_1d numeric(12, 6),
      semiconductor_ai_capex_value numeric(18, 6),
      semiconductor_ai_capex_yoy numeric(12, 6),
      semiconductor_ai_capex_qoq numeric(12, 6),
      semiconductor_ai_capex_regime_score numeric(12, 6),
      semiconductor_tsmc_revenue_value numeric(18, 6),
      semiconductor_tsmc_revenue_mom numeric(12, 6),
      semiconductor_tsmc_revenue_yoy numeric(12, 6),
      semiconductor_foundry_cycle_score numeric(12, 6),
      semiconductor_dram_price_spot numeric(18, 6),
      semiconductor_dram_price_return_5d numeric(12, 6),
      semiconductor_nand_price_spot numeric(18, 6),
      semiconductor_nand_price_return_5d numeric(12, 6),
      semiconductor_hbm_supply_signal numeric(12, 6),
      semiconductor_memory_cycle_score numeric(12, 6),
      sp500_return_1d numeric(12, 6),
      nasdaq_return_1d numeric(12, 6),
      sox_return_1d numeric(12, 6),
      vix_close numeric(18, 6),
      vix_return_1d numeric(12, 6),
      vix_return_5d numeric(12, 6),
      vkospi_close numeric(18, 6),
      us_fed_funds_rate numeric(18, 6),
      us_fed_balance_sheet numeric(24, 6),
      us_cpi_yoy numeric(12, 6),
      us_core_cpi_yoy numeric(12, 6),
      us_unemployment_rate numeric(12, 6),
      us_consumer_sentiment numeric(18, 6),
      us_industrial_production_yoy numeric(12, 6),
      us_retail_sales_yoy numeric(12, 6),
      kr_export_yoy numeric(12, 6),
      kr_consumer_sentiment numeric(18, 6),
      kr_leading_index_cycle numeric(18, 6),
      kr_unemployment_rate numeric(12, 6),
      kr_manufacturing_bsi numeric(18, 6),
      macro_risk_regime varchar(20),
      macro_liquidity_regime varchar(20),
      is_fomc_day smallint not null default 0,
      is_us_cpi_day smallint not null default 0,
      is_bok_rate_decision_day smallint not null default 0,
      is_option_expiry_day smallint not null default 0,
      is_quadruple_witching_day smallint not null default 0,
      is_month_end smallint not null default 0,
      is_quarter_end smallint not null default 0,
      is_holiday_before smallint not null default 0,
      is_holiday_after smallint not null default 0,
      collected_at timestamp not null default current_timestamp
    );

    alter table macro_feature_daily add column if not exists gold_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists gold_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists copper_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists copper_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_proxy_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists china_proxy_return_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_proxy_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_pmi_manufacturing numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_pmi_non_manufacturing numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_cpi_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_ppi_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_usdcny_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists china_industrial_production_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists china_retail_sales_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists bdi_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists bdi_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists bdi_observed_date date;
    alter table macro_feature_daily add column if not exists scfi_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists scfi_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists scfi_observed_date date;
    alter table macro_feature_daily add column if not exists peer_nvda_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists peer_nvda_return_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists peer_tsm_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists peer_tsm_return_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists peer_asml_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists peer_asml_return_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists peer_mu_close numeric(18, 6);
    alter table macro_feature_daily add column if not exists peer_mu_return_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_peer_avg_return_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_peer_avg_return_3d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_peer_avg_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_peer_excess_vs_sox_1d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_ai_capex_value numeric(18, 6);
    alter table macro_feature_daily add column if not exists semiconductor_ai_capex_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_ai_capex_qoq numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_ai_capex_regime_score numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_tsmc_revenue_value numeric(18, 6);
    alter table macro_feature_daily add column if not exists semiconductor_tsmc_revenue_mom numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_tsmc_revenue_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_foundry_cycle_score numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_dram_price_spot numeric(18, 6);
    alter table macro_feature_daily add column if not exists semiconductor_dram_price_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_nand_price_spot numeric(18, 6);
    alter table macro_feature_daily add column if not exists semiconductor_nand_price_return_5d numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_hbm_supply_signal numeric(12, 6);
    alter table macro_feature_daily add column if not exists semiconductor_memory_cycle_score numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_fed_funds_rate numeric(18, 6);
    alter table macro_feature_daily add column if not exists us_fed_balance_sheet numeric(24, 6);
    alter table macro_feature_daily add column if not exists us_cpi_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_core_cpi_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_unemployment_rate numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_consumer_sentiment numeric(18, 6);
    alter table macro_feature_daily add column if not exists us_industrial_production_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_retail_sales_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_base_rate numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_credit_spread_aa_minus_3y numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_cp_91d_rate numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_cpi_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_m2_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_high_yield_spread numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_10y_breakeven_inflation numeric(12, 6);
    alter table macro_feature_daily add column if not exists us_10y_real_yield numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_export_yoy numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_consumer_sentiment numeric(18, 6);
    alter table macro_feature_daily add column if not exists kr_leading_index_cycle numeric(18, 6);
    alter table macro_feature_daily add column if not exists kr_unemployment_rate numeric(12, 6);
    alter table macro_feature_daily add column if not exists kr_manufacturing_bsi numeric(18, 6);
  `);
}

const MARKET_FACTOR_INDICATOR_DEFINITIONS = [
  ["kospi_return_1d", "KOSPI 1D Return", "domestic_breadth", "ratio"],
  ["kosdaq_return_1d", "KOSDAQ 1D Return", "domestic_breadth", "ratio"],
  ["kosdaq_excess_return_vs_kospi", "KOSDAQ Excess vs KOSPI", "domestic_breadth", "ratio"],
  ["usdkrw_close", "USD/KRW Close", "fx", "level"],
  ["usdkrw_return_1d", "USD/KRW 1D Return", "fx", "ratio"],
  ["dxy_close", "DXY Close", "fx", "level"],
  ["kr_3y_yield", "Korea 3Y Yield", "rates_liquidity", "percent"],
  ["kr_10y_yield", "Korea 10Y Yield", "rates_liquidity", "percent"],
  ["kr_term_spread_10y_3y", "Korea Term Spread 10Y-3Y", "rates_liquidity", "spread"],
  ["us_2y_yield", "US 2Y Yield", "rates_liquidity", "percent"],
  ["us_10y_yield", "US 10Y Yield", "rates_liquidity", "percent"],
  ["us_term_spread_10y_2y", "US Term Spread 10Y-2Y", "rates_liquidity", "spread"],
  ["wti_close", "WTI Close", "energy", "level"],
  ["brent_close", "Brent Close", "energy", "level"],
  ["gold_close", "Gold Close", "precious_metal", "level"],
  ["copper_close", "Copper Close", "industrial_metal", "level"],
  ["china_proxy_close", "China Proxy Close", "china_proxy", "level"],
  ["china_pmi_manufacturing", "China Manufacturing PMI", "china_macro", "level"],
  ["china_pmi_non_manufacturing", "China Non-Manufacturing PMI", "china_macro", "level"],
  ["china_cpi_yoy", "China CPI YoY", "china_macro", "ratio"],
  ["china_ppi_yoy", "China PPI YoY", "china_macro", "ratio"],
  ["china_usdcny_close", "USD/CNY Close", "china_macro", "level"],
  ["china_industrial_production_yoy", "China Industrial Production YoY", "china_macro", "ratio"],
  ["china_retail_sales_yoy", "China Retail Sales YoY", "china_macro", "ratio"],
  ["bdi_close", "Baltic Dry Index Close", "freight", "level"],
  ["scfi_close", "Shanghai Containerized Freight Index Close", "freight", "level"],
  ["peer_nvda_close", "NVIDIA Close", "semiconductor_peer", "level"],
  ["peer_tsm_close", "TSMC Close", "semiconductor_peer", "level"],
  ["peer_asml_close", "ASML Close", "semiconductor_peer", "level"],
  ["peer_mu_close", "Micron Close", "semiconductor_peer", "level"],
  ["semiconductor_peer_avg_return_1d", "Semiconductor Peer Avg 1D Return", "semiconductor_peer", "ratio"],
  ["semiconductor_peer_avg_return_3d", "Semiconductor Peer Avg 3D Return", "semiconductor_peer", "ratio"],
  ["semiconductor_peer_avg_return_5d", "Semiconductor Peer Avg 5D Return", "semiconductor_peer", "ratio"],
  ["semiconductor_peer_excess_vs_sox_1d", "Semiconductor Peer Excess vs SOX 1D", "semiconductor_peer", "ratio"],
  ["semiconductor_ai_capex_value", "Semiconductor AI CAPEX Value", "semiconductor_external", "level"],
  ["semiconductor_ai_capex_yoy", "Semiconductor AI CAPEX YoY", "semiconductor_external", "ratio"],
  ["semiconductor_ai_capex_qoq", "Semiconductor AI CAPEX QoQ", "semiconductor_external", "ratio"],
  ["semiconductor_ai_capex_regime_score", "Semiconductor AI CAPEX Regime Score", "semiconductor_external", "score"],
  ["semiconductor_tsmc_revenue_value", "TSMC Revenue Value", "semiconductor_external", "level"],
  ["semiconductor_tsmc_revenue_mom", "TSMC Revenue MoM", "semiconductor_external", "ratio"],
  ["semiconductor_tsmc_revenue_yoy", "TSMC Revenue YoY", "semiconductor_external", "ratio"],
  ["semiconductor_foundry_cycle_score", "Semiconductor Foundry Cycle Score", "semiconductor_external", "score"],
  ["semiconductor_dram_price_spot", "Semiconductor DRAM Spot Price", "semiconductor_external", "level"],
  ["semiconductor_dram_price_return_5d", "Semiconductor DRAM 5D Return", "semiconductor_external", "ratio"],
  ["semiconductor_nand_price_spot", "Semiconductor NAND Spot Price", "semiconductor_external", "level"],
  ["semiconductor_nand_price_return_5d", "Semiconductor NAND 5D Return", "semiconductor_external", "ratio"],
  ["semiconductor_hbm_supply_signal", "Semiconductor HBM Supply Signal", "semiconductor_external", "score"],
  ["semiconductor_memory_cycle_score", "Semiconductor Memory Cycle Score", "semiconductor_external", "score"],
  ["sp500_return_1d", "S&P 500 1D Return", "us_equity", "ratio"],
  ["nasdaq_return_1d", "Nasdaq 1D Return", "us_equity", "ratio"],
  ["sox_return_1d", "SOX 1D Return", "semiconductor", "ratio"],
  ["vix_close", "VIX Close", "risk", "level"],
  ["vix_return_1d", "VIX 1D Return", "risk", "ratio"],
  ["vkospi_close", "VKOSPI Close", "risk", "level"],
  ["us_fed_funds_rate", "US Fed Funds Rate", "us_macro", "percent"],
  ["us_fed_balance_sheet", "Fed Balance Sheet", "us_macro", "level"],
  ["us_cpi_yoy", "US CPI YoY", "us_macro", "ratio"],
  ["us_core_cpi_yoy", "US Core CPI YoY", "us_macro", "ratio"],
  ["us_unemployment_rate", "US Unemployment Rate", "us_macro", "percent"],
  ["us_consumer_sentiment", "US Consumer Sentiment", "us_macro", "level"],
  ["us_industrial_production_yoy", "US Industrial Production YoY", "us_macro", "ratio"],
  ["us_retail_sales_yoy", "US Retail Sales YoY", "us_macro", "ratio"],
  ["us_high_yield_spread", "US High Yield Spread", "us_macro", "percent"],
  ["us_10y_breakeven_inflation", "US 10Y Breakeven Inflation", "us_macro", "percent"],
  ["us_10y_real_yield", "US 10Y Real Yield", "us_macro", "percent"],
  ["kr_export_yoy", "Korea Export YoY", "kr_macro", "ratio"],
  ["kr_base_rate", "Korea Base Rate", "kr_macro", "percent"],
  ["kr_credit_spread_aa_minus_3y", "Korea AA- Credit Spread", "kr_macro", "percent"],
  ["kr_cp_91d_rate", "Korea CP 91D Rate", "kr_macro", "percent"],
  ["kr_cpi_yoy", "Korea CPI YoY", "kr_macro", "ratio"],
  ["kr_m2_yoy", "Korea M2 YoY", "kr_macro", "ratio"],
  ["kr_consumer_sentiment", "Korea Consumer Sentiment", "kr_macro", "level"],
  ["kr_leading_index_cycle", "Korea Leading Index Cycle", "kr_macro", "level"],
  ["kr_unemployment_rate", "Korea Unemployment Rate", "kr_macro", "percent"],
  ["kr_manufacturing_bsi", "Korea Manufacturing BSI", "kr_macro", "level"],
];

const EVENT_DEFINITIONS = [
  ["is_fomc_day", "fomc", "FOMC Decision Day", "macro_calendar", "high"],
  ["is_us_cpi_day", "us_cpi", "US CPI Release Day", "macro_calendar", "high"],
  ["is_bok_rate_decision_day", "bok_rate_decision", "BoK Rate Decision Day", "macro_calendar", "high"],
  ["is_option_expiry_day", "option_expiry", "Option Expiry Day", "market_structure", "medium"],
  ["is_quadruple_witching_day", "quadruple_witching", "Quadruple Witching Day", "market_structure", "medium"],
  ["is_month_end", "month_end", "Month End", "calendar", "low"],
  ["is_quarter_end", "quarter_end", "Quarter End", "calendar", "medium"],
  ["is_holiday_before", "holiday_before", "Holiday Before Trading Day", "calendar", "low"],
  ["is_holiday_after", "holiday_after", "Holiday After Trading Day", "calendar", "low"],
];

export async function refreshMacroLayer(client) {
  await ensureMacroTables(client);

  const { rows: marketRows } = await client.query(`
    select
      trade_date,
      kospi_return_1d,
      kosdaq_return_1d,
      kosdaq_excess_return_vs_kospi,
      usdkrw_close,
      usdkrw_return_1d,
      dxy_close,
      kr_3y_yield,
      kr_base_rate,
      kr_credit_spread_aa_minus_3y,
      kr_cp_91d_rate,
      kr_cpi_yoy,
      kr_m2_yoy,
      kr_10y_yield,
      kr_term_spread_10y_3y,
      us_2y_yield,
      us_10y_yield,
      us_term_spread_10y_2y,
      wti_close,
      brent_close,
      gold_close,
      copper_close,
      china_proxy_close,
      china_proxy_return_1d,
      china_pmi_manufacturing,
      china_pmi_non_manufacturing,
      china_cpi_yoy,
      china_ppi_yoy,
      china_usdcny_close,
      china_industrial_production_yoy,
      china_retail_sales_yoy,
      bdi_close,
      bdi_return_1d,
      bdi_observed_date,
      scfi_close,
      scfi_return_1d,
      scfi_observed_date,
      peer_nvda_close,
      peer_nvda_return_1d,
      peer_tsm_close,
      peer_tsm_return_1d,
      peer_asml_close,
      peer_asml_return_1d,
      peer_mu_close,
      peer_mu_return_1d,
      semiconductor_peer_avg_return_1d,
      semiconductor_ai_capex_value,
      semiconductor_ai_capex_yoy,
      semiconductor_ai_capex_qoq,
      semiconductor_ai_capex_regime_score,
      semiconductor_tsmc_revenue_value,
      semiconductor_tsmc_revenue_mom,
      semiconductor_tsmc_revenue_yoy,
      semiconductor_foundry_cycle_score,
      semiconductor_dram_price_spot,
      semiconductor_dram_price_return_5d,
      semiconductor_nand_price_spot,
      semiconductor_nand_price_return_5d,
      semiconductor_hbm_supply_signal,
      semiconductor_memory_cycle_score,
      us_fed_funds_rate,
      us_fed_balance_sheet,
      us_cpi_yoy,
      us_core_cpi_yoy,
      us_unemployment_rate,
      us_consumer_sentiment,
      us_industrial_production_yoy,
      us_retail_sales_yoy,
      us_high_yield_spread,
      us_10y_breakeven_inflation,
      us_10y_real_yield,
      kr_export_yoy,
      kr_base_rate,
      kr_credit_spread_aa_minus_3y,
      kr_cp_91d_rate,
      kr_cpi_yoy,
      kr_m2_yoy,
      kr_consumer_sentiment,
      kr_leading_index_cycle,
      kr_unemployment_rate,
      kr_manufacturing_bsi,
      sp500_return_1d,
      nasdaq_return_1d,
      sox_return_1d,
      vix_close,
      vix_return_1d,
      vkospi_close,
      is_fomc_day,
      is_us_cpi_day,
      is_bok_rate_decision_day,
      is_option_expiry_day,
      is_quadruple_witching_day,
      is_month_end,
      is_quarter_end,
      is_holiday_before,
      is_holiday_after
    from market_daily_factors
    order by trade_date
  `);

  await client.query(`delete from macro_indicator_daily where source = 'market_daily_factors'`);
  await client.query(`delete from macro_event_calendar where source = 'market_daily_factors'`);
  await client.query(`truncate table macro_feature_daily`);

  const indicatorRows = [];
  const eventRows = [];

  for (const marketRow of marketRows) {
    for (const [columnName, indicatorKey, indicatorName, category, unit] of MARKET_FACTOR_INDICATOR_DEFINITIONS.map(
      ([key, name, categoryName, unitName]) => [key, key, name, categoryName, unitName],
    )) {
      const value = marketRow[columnName];
      if (value === null || value === undefined) {
        continue;
      }

      indicatorRows.push({
        trade_date: marketRow.trade_date,
        indicator_key: indicatorKey,
        indicator_name: indicatorName,
        category,
        value,
        unit,
      });
    }

    for (const [columnName, eventKey, eventName, eventGroup, severity] of EVENT_DEFINITIONS) {
      if (Number(marketRow[columnName] ?? 0) !== 1) {
        continue;
      }

      eventRows.push({
        event_date: marketRow.trade_date,
        event_key: eventKey,
        event_name: eventName,
        event_group: eventGroup,
        severity,
      });
    }
  }

  for (const batch of chunkRows(indicatorRows)) {
    const values = [];
    const placeholders = batch.map((row, index) => {
      const offset = index * 7;
      values.push(
        row.trade_date,
        row.indicator_key,
        row.indicator_name,
        row.category,
        row.value,
        row.unit,
        "market_daily_factors",
      );
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, current_timestamp)`;
    });

    await client.query(
      `
        insert into macro_indicator_daily (
          trade_date,
          indicator_key,
          indicator_name,
          category,
          value,
          unit,
          source,
          collected_at
        )
        values ${placeholders.join(", ")}
        on conflict (trade_date, indicator_key) do update
        set indicator_name = excluded.indicator_name,
            category = excluded.category,
            value = excluded.value,
            unit = excluded.unit,
            source = excluded.source,
            collected_at = current_timestamp
      `,
      values,
    );
  }

  for (const batch of chunkRows(eventRows)) {
    const values = [];
    const placeholders = batch.map((row, index) => {
      const offset = index * 8;
      values.push(
        row.event_date,
        row.event_key,
        row.event_name,
        row.event_group,
        "market",
        row.severity,
        null,
        "market_daily_factors",
      );
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, current_timestamp)`;
    });

    await client.query(
      `
        insert into macro_event_calendar (
          event_date,
          event_key,
          event_name,
          event_group,
          impact_scope,
          severity,
          note,
          source,
          collected_at
        )
        values ${placeholders.join(", ")}
        on conflict (event_date, event_key) do update
        set event_name = excluded.event_name,
            event_group = excluded.event_group,
            impact_scope = excluded.impact_scope,
            severity = excluded.severity,
            note = excluded.note,
            source = excluded.source,
            collected_at = current_timestamp
      `,
      values,
    );
  }

  await client.query(`
    insert into macro_feature_daily (
      trade_date,
      kospi_return_1d,
      kosdaq_return_1d,
      kosdaq_excess_return_vs_kospi,
      usdkrw_close,
      usdkrw_return_1d,
      usdkrw_return_5d,
      dxy_close,
      dxy_return_5d,
      kr_3y_yield,
      kr_10y_yield,
      kr_3y_change_5d,
      kr_10y_change_5d,
      kr_term_spread_10y_3y,
      us_2y_yield,
      us_10y_yield,
      us_2y_change_5d,
      us_10y_change_5d,
      us_term_spread_10y_2y,
      wti_close,
      wti_return_5d,
      brent_close,
      brent_return_5d,
      gold_close,
      gold_return_5d,
      copper_close,
      copper_return_5d,
      china_proxy_close,
      china_proxy_return_1d,
      china_proxy_return_5d,
      china_pmi_manufacturing,
      china_pmi_non_manufacturing,
      china_cpi_yoy,
      china_ppi_yoy,
      china_usdcny_close,
      china_industrial_production_yoy,
      china_retail_sales_yoy,
      bdi_close,
      bdi_return_5d,
      bdi_observed_date,
      scfi_close,
      scfi_return_5d,
      scfi_observed_date,
      peer_nvda_close,
      peer_nvda_return_1d,
      peer_tsm_close,
      peer_tsm_return_1d,
      peer_asml_close,
      peer_asml_return_1d,
      peer_mu_close,
      peer_mu_return_1d,
      semiconductor_peer_avg_return_1d,
      semiconductor_peer_avg_return_3d,
      semiconductor_peer_avg_return_5d,
      semiconductor_peer_excess_vs_sox_1d,
      semiconductor_ai_capex_value,
      semiconductor_ai_capex_yoy,
      semiconductor_ai_capex_qoq,
      semiconductor_ai_capex_regime_score,
      semiconductor_tsmc_revenue_value,
      semiconductor_tsmc_revenue_mom,
      semiconductor_tsmc_revenue_yoy,
      semiconductor_foundry_cycle_score,
      semiconductor_dram_price_spot,
      semiconductor_dram_price_return_5d,
      semiconductor_nand_price_spot,
      semiconductor_nand_price_return_5d,
      semiconductor_hbm_supply_signal,
      semiconductor_memory_cycle_score,
      us_fed_funds_rate,
      us_fed_balance_sheet,
      us_cpi_yoy,
      us_core_cpi_yoy,
      us_unemployment_rate,
      us_consumer_sentiment,
      us_industrial_production_yoy,
      us_retail_sales_yoy,
      us_high_yield_spread,
      us_10y_breakeven_inflation,
      us_10y_real_yield,
      kr_export_yoy,
      kr_base_rate,
      kr_credit_spread_aa_minus_3y,
      kr_cp_91d_rate,
      kr_cpi_yoy,
      kr_m2_yoy,
      kr_consumer_sentiment,
      kr_leading_index_cycle,
      kr_unemployment_rate,
      kr_manufacturing_bsi,
      sp500_return_1d,
      nasdaq_return_1d,
      sox_return_1d,
      vix_close,
      vix_return_1d,
      vix_return_5d,
      vkospi_close,
      macro_risk_regime,
      macro_liquidity_regime,
      is_fomc_day,
      is_us_cpi_day,
      is_bok_rate_decision_day,
      is_option_expiry_day,
      is_quadruple_witching_day,
      is_month_end,
      is_quarter_end,
      is_holiday_before,
      is_holiday_after,
      collected_at
    )
    with market_window as (
      select
        m.*,
        lag(m.usdkrw_close, 5) over (order by m.trade_date) as usdkrw_close_lag5,
        lag(m.dxy_close, 5) over (order by m.trade_date) as dxy_close_lag5,
        lag(m.kr_3y_yield, 5) over (order by m.trade_date) as kr_3y_yield_lag5,
        lag(m.kr_10y_yield, 5) over (order by m.trade_date) as kr_10y_yield_lag5,
        lag(m.us_2y_yield, 5) over (order by m.trade_date) as us_2y_yield_lag5,
        lag(m.us_10y_yield, 5) over (order by m.trade_date) as us_10y_yield_lag5,
        lag(m.wti_close, 5) over (order by m.trade_date) as wti_close_lag5,
        lag(m.brent_close, 5) over (order by m.trade_date) as brent_close_lag5,
        lag(m.vix_close, 5) over (order by m.trade_date) as vix_close_lag5,
        lag(m.gold_close, 5) over (order by m.trade_date) as gold_close_lag5,
        lag(m.copper_close, 5) over (order by m.trade_date) as copper_close_lag5,
        lag(m.china_proxy_close, 5) over (order by m.trade_date) as china_proxy_close_lag5,
        lag(m.bdi_close, 5) over (order by m.trade_date) as bdi_close_lag5,
        lag(m.scfi_close, 5) over (order by m.trade_date) as scfi_close_lag5,
        lag(m.semiconductor_peer_avg_return_1d, 2) over (order by m.trade_date) as semiconductor_peer_avg_return_1d_lag2,
        lag(m.semiconductor_peer_avg_return_1d, 4) over (order by m.trade_date) as semiconductor_peer_avg_return_1d_lag4
      from market_daily_factors m
    )
    select
      trade_date,
      kospi_return_1d,
      kosdaq_return_1d,
      kosdaq_excess_return_vs_kospi,
      usdkrw_close,
      usdkrw_return_1d,
      case when coalesce(usdkrw_close_lag5, 0) = 0 then null else usdkrw_close / usdkrw_close_lag5 - 1 end as usdkrw_return_5d,
      dxy_close,
      case when coalesce(dxy_close_lag5, 0) = 0 then null else dxy_close / dxy_close_lag5 - 1 end as dxy_return_5d,
      kr_3y_yield,
      kr_10y_yield,
      case when kr_3y_yield_lag5 is null then null else kr_3y_yield - kr_3y_yield_lag5 end as kr_3y_change_5d,
      case when kr_10y_yield_lag5 is null then null else kr_10y_yield - kr_10y_yield_lag5 end as kr_10y_change_5d,
      kr_term_spread_10y_3y,
      us_2y_yield,
      us_10y_yield,
      case when us_2y_yield_lag5 is null then null else us_2y_yield - us_2y_yield_lag5 end as us_2y_change_5d,
      case when us_10y_yield_lag5 is null then null else us_10y_yield - us_10y_yield_lag5 end as us_10y_change_5d,
      us_term_spread_10y_2y,
      wti_close,
      case when coalesce(wti_close_lag5, 0) = 0 then null else wti_close / wti_close_lag5 - 1 end as wti_return_5d,
      brent_close,
      case when coalesce(brent_close_lag5, 0) = 0 then null else brent_close / brent_close_lag5 - 1 end as brent_return_5d,
      gold_close,
      case when coalesce(gold_close_lag5, 0) = 0 then null else gold_close / gold_close_lag5 - 1 end as gold_return_5d,
      copper_close,
      case when coalesce(copper_close_lag5, 0) = 0 then null else copper_close / copper_close_lag5 - 1 end as copper_return_5d,
      china_proxy_close,
      china_proxy_return_1d,
      case when coalesce(china_proxy_close_lag5, 0) = 0 then null else china_proxy_close / china_proxy_close_lag5 - 1 end as china_proxy_return_5d,
      china_pmi_manufacturing,
      china_pmi_non_manufacturing,
      china_cpi_yoy,
      china_ppi_yoy,
      china_usdcny_close,
      china_industrial_production_yoy,
      china_retail_sales_yoy,
      bdi_close,
      case when coalesce(bdi_close_lag5, 0) = 0 then null else bdi_close / bdi_close_lag5 - 1 end as bdi_return_5d,
      bdi_observed_date,
      scfi_close,
      case when coalesce(scfi_close_lag5, 0) = 0 then null else scfi_close / scfi_close_lag5 - 1 end as scfi_return_5d,
      scfi_observed_date,
      peer_nvda_close,
      peer_nvda_return_1d,
      peer_tsm_close,
      peer_tsm_return_1d,
      peer_asml_close,
      peer_asml_return_1d,
      peer_mu_close,
      peer_mu_return_1d,
      semiconductor_peer_avg_return_1d,
      case
        when semiconductor_peer_avg_return_1d_lag2 is null then null
        else exp(sum(ln(1 + case when coalesce(semiconductor_peer_avg_return_1d, 0) > -1 then coalesce(semiconductor_peer_avg_return_1d, 0) else null end)) over (
          order by trade_date
          rows between 2 preceding and current row
        )) - 1
      end as semiconductor_peer_avg_return_3d,
      case
        when semiconductor_peer_avg_return_1d_lag4 is null then null
        else exp(sum(ln(1 + case when coalesce(semiconductor_peer_avg_return_1d, 0) > -1 then coalesce(semiconductor_peer_avg_return_1d, 0) else null end)) over (
          order by trade_date
          rows between 4 preceding and current row
        )) - 1
      end as semiconductor_peer_avg_return_5d,
      case
        when semiconductor_peer_avg_return_1d is null or sox_return_1d is null then null
        else semiconductor_peer_avg_return_1d - sox_return_1d
      end as semiconductor_peer_excess_vs_sox_1d,
      semiconductor_ai_capex_value,
      semiconductor_ai_capex_yoy,
      semiconductor_ai_capex_qoq,
      semiconductor_ai_capex_regime_score,
      semiconductor_tsmc_revenue_value,
      semiconductor_tsmc_revenue_mom,
      semiconductor_tsmc_revenue_yoy,
      semiconductor_foundry_cycle_score,
      semiconductor_dram_price_spot,
      semiconductor_dram_price_return_5d,
      semiconductor_nand_price_spot,
      semiconductor_nand_price_return_5d,
      semiconductor_hbm_supply_signal,
      semiconductor_memory_cycle_score,
      us_fed_funds_rate,
      us_fed_balance_sheet,
      us_cpi_yoy,
      us_core_cpi_yoy,
      us_unemployment_rate,
      us_consumer_sentiment,
      us_industrial_production_yoy,
      us_retail_sales_yoy,
      us_high_yield_spread,
      us_10y_breakeven_inflation,
      us_10y_real_yield,
      kr_export_yoy,
      kr_base_rate,
      kr_credit_spread_aa_minus_3y,
      kr_cp_91d_rate,
      kr_cpi_yoy,
      kr_m2_yoy,
      kr_consumer_sentiment,
      kr_leading_index_cycle,
      kr_unemployment_rate,
      kr_manufacturing_bsi,
      sp500_return_1d,
      nasdaq_return_1d,
      sox_return_1d,
      vix_close,
      vix_return_1d,
      case when coalesce(vix_close_lag5, 0) = 0 then null else vix_close / vix_close_lag5 - 1 end as vix_return_5d,
      vkospi_close,
      case
        when coalesce(vix_close, 0) >= 25 or coalesce(vix_return_1d, 0) >= 0.1 then 'risk_off'
        when coalesce(vix_close, 0) <= 15 and coalesce(sp500_return_1d, 0) >= 0 then 'risk_on'
        else 'neutral'
      end as macro_risk_regime,
      case
        when kr_term_spread_10y_3y is not null and kr_term_spread_10y_3y < 0 then 'tight'
        when us_term_spread_10y_2y is not null and us_term_spread_10y_2y < 0 then 'tight'
        when coalesce(kr_3y_yield_lag5, kr_3y_yield) is not null and coalesce(kr_3y_yield, 0) < coalesce(kr_3y_yield_lag5, 0) then 'easing'
        else 'neutral'
      end as macro_liquidity_regime,
      is_fomc_day,
      is_us_cpi_day,
      is_bok_rate_decision_day,
      is_option_expiry_day,
      is_quadruple_witching_day,
      is_month_end,
      is_quarter_end,
      is_holiday_before,
      is_holiday_after,
      current_timestamp
    from market_window
  `);

  return {
    marketDateCount: marketRows.length,
    indicatorCount: indicatorRows.length,
    eventCount: eventRows.length,
  };
}

export async function getMacroLayerStatus(client) {
  const [indicatorSummary, eventSummary, featureSummary] = await Promise.all([
    client.query(`
      select
        count(*)::integer as row_count,
        count(distinct indicator_key)::integer as indicator_count,
        max(trade_date) as latest_trade_date
      from macro_indicator_daily
    `),
    client.query(`
      select
        count(*)::integer as row_count,
        max(event_date) as latest_event_date
      from macro_event_calendar
    `),
    client.query(`
      select
        count(*)::integer as row_count,
        max(trade_date) as latest_trade_date
      from macro_feature_daily
    `),
  ]);

  return {
    indicatorRows: Number(indicatorSummary.rows[0]?.row_count ?? 0),
    distinctIndicators: Number(indicatorSummary.rows[0]?.indicator_count ?? 0),
    latestIndicatorTradeDate: indicatorSummary.rows[0]?.latest_trade_date ?? null,
    eventRows: Number(eventSummary.rows[0]?.row_count ?? 0),
    latestEventDate: eventSummary.rows[0]?.latest_event_date ?? null,
    featureRows: Number(featureSummary.rows[0]?.row_count ?? 0),
    latestFeatureTradeDate: featureSummary.rows[0]?.latest_trade_date ?? null,
  };
}
