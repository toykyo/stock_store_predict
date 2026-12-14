create table if not exists stock_master (
    ticker varchar(12) primary key,
    isin varchar(12),
    market varchar(10) not null,
    name_kr varchar(200) not null,
    name_en varchar(200),
    corp_name varchar(200),
    security_group_name varchar(100),
    market_segment_name varchar(100),
    security_type_name varchar(100),
    sector_code varchar(20),
    sector_name varchar(100),
    listing_date date,
    par_value numeric(18, 4),
    shares_outstanding bigint,
    status varchar(20) not null default 'active',
    created_at timestamp not null default current_timestamp,
    updated_at timestamp not null default current_timestamp
);

alter table stock_master add column if not exists name_en varchar(200);
alter table stock_master add column if not exists security_group_name varchar(100);
alter table stock_master add column if not exists market_segment_name varchar(100);
alter table stock_master add column if not exists security_type_name varchar(100);
alter table stock_master add column if not exists par_value numeric(18, 4);
alter table stock_master add column if not exists shares_outstanding bigint;
alter table stock_master add column if not exists kiwoom_market_name varchar(50);
alter table stock_master add column if not exists kiwoom_state varchar(200);
alter table stock_master add column if not exists kiwoom_order_warning varchar(20);
alter table stock_master add column if not exists kiwoom_up_name varchar(100);
alter table stock_master add column if not exists kiwoom_up_size_name varchar(100);
alter table stock_master add column if not exists kiwoom_company_class_name varchar(100);
alter table stock_master add column if not exists kiwoom_meta_collected_at timestamp;

create table if not exists market_daily_factors (
    trade_date date primary key,
    kospi_close numeric(18, 6),
    kospi_return_1d numeric(12, 6),
    kosdaq_close numeric(18, 6),
    kosdaq_return_1d numeric(12, 6),
    kosdaq_excess_return_vs_kospi numeric(12, 6),
    market_total_trading_value bigint,
    investor_net_buy_foreign_kospi bigint,
    investor_net_buy_foreign_kosdaq bigint,
    investor_net_buy_inst_kospi bigint,
    investor_net_buy_inst_kosdaq bigint,
    investor_net_buy_retail_kospi bigint,
    investor_net_buy_retail_kosdaq bigint,
    usdkrw_close numeric(18, 6),
    usdkrw_return_1d numeric(12, 6),
    dxy_close numeric(18, 6),
    kr_10y_yield numeric(12, 6),
    kr_3y_yield numeric(12, 6),
    kr_term_spread_10y_3y numeric(12, 6),
    us_2y_yield numeric(12, 6),
    us_10y_yield numeric(12, 6),
    us_term_spread_10y_2y numeric(12, 6),
    wti_close numeric(18, 6),
    brent_close numeric(18, 6),
    nasdaq_return_1d numeric(12, 6),
    sox_return_1d numeric(12, 6),
    vix_close numeric(18, 6),
    vix_return_1d numeric(12, 6),
    sp500_return_1d numeric(12, 6),
    vkospi_close numeric(18, 6),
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

alter table market_daily_factors add column if not exists sp500_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists kosdaq_excess_return_vs_kospi numeric(12, 6);
alter table market_daily_factors add column if not exists dxy_close numeric(18, 6);
alter table market_daily_factors add column if not exists kr_3y_yield numeric(12, 6);
alter table market_daily_factors add column if not exists kr_base_rate numeric(12, 6);
alter table market_daily_factors add column if not exists kr_credit_spread_aa_minus_3y numeric(12, 6);
alter table market_daily_factors add column if not exists kr_cp_91d_rate numeric(12, 6);
alter table market_daily_factors add column if not exists kr_cpi_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists kr_m2_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists kr_term_spread_10y_3y numeric(12, 6);
alter table market_daily_factors add column if not exists us_2y_yield numeric(12, 6);
alter table market_daily_factors add column if not exists us_term_spread_10y_2y numeric(12, 6);
alter table market_daily_factors add column if not exists brent_close numeric(18, 6);
alter table market_daily_factors add column if not exists nasdaq_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists sox_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists vix_close numeric(18, 6);
alter table market_daily_factors add column if not exists vix_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists gold_close numeric(18, 6);
alter table market_daily_factors add column if not exists gold_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists copper_close numeric(18, 6);
alter table market_daily_factors add column if not exists china_proxy_close numeric(18, 6);
alter table market_daily_factors add column if not exists china_proxy_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists china_pmi_manufacturing numeric(12, 6);
alter table market_daily_factors add column if not exists china_pmi_non_manufacturing numeric(12, 6);
alter table market_daily_factors add column if not exists china_cpi_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists china_ppi_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists china_usdcny_close numeric(18, 6);
alter table market_daily_factors add column if not exists china_industrial_production_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists china_retail_sales_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists bdi_close numeric(18, 6);
alter table market_daily_factors add column if not exists bdi_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists bdi_observed_date date;
alter table market_daily_factors add column if not exists scfi_close numeric(18, 6);
alter table market_daily_factors add column if not exists scfi_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists scfi_observed_date date;
alter table market_daily_factors add column if not exists peer_nvda_close numeric(18, 6);
alter table market_daily_factors add column if not exists peer_nvda_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists peer_tsm_close numeric(18, 6);
alter table market_daily_factors add column if not exists peer_tsm_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists peer_asml_close numeric(18, 6);
alter table market_daily_factors add column if not exists peer_asml_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists peer_mu_close numeric(18, 6);
alter table market_daily_factors add column if not exists peer_mu_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_peer_avg_return_1d numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_ai_capex_value numeric(18, 6);
alter table market_daily_factors add column if not exists semiconductor_ai_capex_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_ai_capex_qoq numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_ai_capex_regime_score numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_tsmc_revenue_value numeric(18, 6);
alter table market_daily_factors add column if not exists semiconductor_tsmc_revenue_mom numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_tsmc_revenue_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists semiconductor_foundry_cycle_score numeric(12, 6);
alter table market_daily_factors add column if not exists us_fed_funds_rate numeric(18, 6);
alter table market_daily_factors add column if not exists us_fed_balance_sheet numeric(24, 6);
alter table market_daily_factors add column if not exists us_cpi_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists us_core_cpi_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists us_unemployment_rate numeric(12, 6);
alter table market_daily_factors add column if not exists us_consumer_sentiment numeric(18, 6);
alter table market_daily_factors add column if not exists us_industrial_production_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists us_retail_sales_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists us_high_yield_spread numeric(12, 6);
alter table market_daily_factors add column if not exists us_10y_breakeven_inflation numeric(12, 6);
alter table market_daily_factors add column if not exists us_10y_real_yield numeric(12, 6);
alter table market_daily_factors add column if not exists kr_export_yoy numeric(12, 6);
alter table market_daily_factors add column if not exists kr_consumer_sentiment numeric(18, 6);
alter table market_daily_factors add column if not exists kr_leading_index_cycle numeric(18, 6);
alter table market_daily_factors add column if not exists kr_unemployment_rate numeric(12, 6);
alter table market_daily_factors add column if not exists kr_manufacturing_bsi numeric(18, 6);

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

-- Release events keep the scheduled, pre-release, and realized states separate.
-- Consensus remains null until a licensed provider is connected.
create table if not exists macro_release_event (
    release_event_id bigserial primary key,
    provider_event_key varchar(160) not null,
    scheduled_at timestamp not null,
    country_code varchar(12) not null,
    indicator_key varchar(100) not null,
    event_name varchar(200) not null,
    importance varchar(20) not null default 'medium',
    release_status varchar(30) not null default 'scheduled',
    consensus_value numeric(18, 6),
    consensus_source varchar(80),
    consensus_checked_at timestamp,
    actual_value numeric(18, 6),
    previous_value numeric(18, 6),
    outcome_class varchar(20),
    source_url text,
    source_name varchar(120) not null,
    collected_at timestamp not null default current_timestamp,
    unique (provider_event_key, scheduled_at)
);

-- Raw rows imported from a user-provided external calendar CSV.  This audit
-- layer keeps the source values separate from the model-ready event mapping.
create table if not exists macro_calendar_external_import_raw (
    raw_import_id bigserial primary key,
    source_name varchar(80) not null,
    row_fingerprint varchar(64) not null,
    source_file text not null,
    event_date date not null,
    event_time varchar(40),
    currency_code varchar(12),
    impact varchar(20),
    event_name varchar(240) not null,
    actual_text varchar(80),
    forecast_text varchar(80),
    previous_text varchar(80),
    raw_payload jsonb not null,
    imported_at timestamp not null default current_timestamp,
    unique (source_name, row_fingerprint)
);

create index if not exists macro_calendar_external_import_raw_date_idx
    on macro_calendar_external_import_raw (event_date, source_name);

create table if not exists macro_release_scenario (
    release_event_id bigint not null references macro_release_event(release_event_id) on delete cascade,
    scenario_key varchar(20) not null,
    macro_summary text not null,
    factor_impacts_json jsonb not null default '[]'::jsonb,
    sector_impacts_json jsonb not null default '[]'::jsonb,
    stock_direction varchar(20) not null default 'neutral',
    confidence numeric(6, 4),
    llm_model varchar(120),
    created_at timestamp not null default current_timestamp,
    primary key (release_event_id, scenario_key)
);

create table if not exists macro_release_model_alignment (
    release_event_id bigint not null references macro_release_event(release_event_id) on delete cascade,
    model_version varchar(120) not null,
    model_type varchar(30) not null,
    prediction_date date not null,
    alignment_status varchar(30) not null,
    rationale text not null,
    created_at timestamp not null default current_timestamp,
    primary key (release_event_id, model_version, model_type, prediction_date)
);

create table if not exists semiconductor_external_factor_daily (
    trade_date date not null,
    factor_key varchar(120) not null,
    factor_value numeric(24, 6),
    factor_unit varchar(40),
    source_name text,
    source_series_id text,
    source_mode varchar(30),
    note text,
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, factor_key)
);

create table if not exists semiconductor_ai_capex_event (
    company varchar(20) not null,
    concept_name varchar(160) not null,
    fiscal_year integer not null,
    fiscal_period varchar(10) not null,
    form varchar(20),
    period_end date not null,
    announcement_date date not null,
    capex_value numeric(24, 6) not null,
    source_url text,
    note text,
    collected_at timestamp not null default current_timestamp,
    primary key (company, concept_name, fiscal_year, fiscal_period, period_end)
);

alter table semiconductor_external_factor_daily alter column source_name type text;
alter table semiconductor_external_factor_daily alter column source_series_id type text;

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
    sp500_return_1d numeric(12, 6),
    nasdaq_return_1d numeric(12, 6),
    sox_return_1d numeric(12, 6),
    vix_close numeric(18, 6),
    vix_return_1d numeric(12, 6),
    vix_return_5d numeric(12, 6),
    vkospi_close numeric(18, 6),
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
alter table macro_feature_daily add column if not exists semiconductor_ai_capex_value numeric(18, 6);
alter table macro_feature_daily add column if not exists semiconductor_ai_capex_yoy numeric(12, 6);
alter table macro_feature_daily add column if not exists semiconductor_ai_capex_qoq numeric(12, 6);
alter table macro_feature_daily add column if not exists semiconductor_ai_capex_regime_score numeric(12, 6);
alter table macro_feature_daily add column if not exists semiconductor_tsmc_revenue_value numeric(18, 6);
alter table macro_feature_daily add column if not exists semiconductor_tsmc_revenue_mom numeric(12, 6);
alter table macro_feature_daily add column if not exists semiconductor_tsmc_revenue_yoy numeric(12, 6);
alter table macro_feature_daily add column if not exists semiconductor_foundry_cycle_score numeric(12, 6);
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
alter table macro_feature_daily add column if not exists us_high_yield_spread numeric(12, 6);
alter table macro_feature_daily add column if not exists us_10y_breakeven_inflation numeric(12, 6);
alter table macro_feature_daily add column if not exists us_10y_real_yield numeric(12, 6);
alter table macro_feature_daily add column if not exists kr_export_yoy numeric(12, 6);
alter table macro_feature_daily add column if not exists kr_consumer_sentiment numeric(18, 6);
alter table macro_feature_daily add column if not exists kr_leading_index_cycle numeric(18, 6);
alter table macro_feature_daily add column if not exists kr_unemployment_rate numeric(12, 6);
alter table macro_feature_daily add column if not exists kr_manufacturing_bsi numeric(18, 6);

create table if not exists stock_daily_snapshot (
    trade_date date not null,
    ticker varchar(12) not null,
    market varchar(10) not null,
    name_kr varchar(200) not null,
    market_segment_name varchar(100),
    sector_code varchar(20),
    sector_name varchar(100),
    open_price numeric(18, 4),
    high_price numeric(18, 4),
    low_price numeric(18, 4),
    close_price numeric(18, 4) not null,
    change_price numeric(18, 4),
    change_rate numeric(12, 6),
    volume bigint,
    trading_value bigint,
    market_cap bigint,
    shares_outstanding bigint,
    foreign_ownership_rate numeric(8, 6),
    investor_net_buy_foreign bigint,
    investor_net_buy_inst bigint,
    investor_net_buy_retail bigint,
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker),
    constraint fk_stock_daily_snapshot_ticker
        foreign key (ticker) references stock_master (ticker)
);

alter table stock_daily_snapshot add column if not exists market_segment_name varchar(100);


create table if not exists stock_industry_classification (
    ticker varchar(12) not null,
    market varchar(10) not null,
    name_kr varchar(200),
    sector_code varchar(20),
    sector_name varchar(100),
    industry_code varchar(20),
    industry_name varchar(100),
    source varchar(50) not null,
    effective_from date not null,
    effective_to date,
    is_current smallint not null default 1,
    collected_at timestamp not null default current_timestamp,
    primary key (ticker, source, effective_from),
    constraint fk_stock_industry_classification_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists dart_corp_code_map (
    corp_code varchar(8) primary key,
    ticker varchar(12),
    corp_name varchar(200) not null,
    modify_date date,
    is_active smallint not null default 1,
    collected_at timestamp not null default current_timestamp
);

create table if not exists dart_disclosure_event (
    receipt_no varchar(20) primary key,
    ticker varchar(12),
    corp_code varchar(8) not null,
    corp_name varchar(200) not null,
    report_name varchar(300) not null,
    filed_date date not null,
    submitter_name varchar(200),
    remark varchar(100),
    disclosure_type_code varchar(1),
    disclosure_type_name varchar(100),
    disclosure_detail_code varchar(4),
    disclosure_detail_name varchar(200),
    event_category varchar(100),
    is_final_report smallint not null default 0,
    collected_at timestamp not null default current_timestamp,
    constraint fk_dart_disclosure_event_corp_code
        foreign key (corp_code) references dart_corp_code_map (corp_code)
);

create table if not exists stock_disclosure_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    corp_code varchar(8),
    total_disclosure_count integer not null default 0,
    periodic_disclosure_count integer not null default 0,
    major_issue_disclosure_count integer not null default 0,
    issuance_disclosure_count integer not null default 0,
    equity_disclosure_count integer not null default 0,
    other_disclosure_count integer not null default 0,
    is_earnings_disclosure_day smallint not null default 0,
    is_capital_raise_disclosure_day smallint not null default 0,
    is_order_contract_disclosure_day smallint not null default 0,
    is_major_corporate_action_day smallint not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker),
    constraint fk_stock_disclosure_daily_ticker
        foreign key (ticker) references stock_master (ticker),
    constraint fk_stock_disclosure_daily_corp_code
        foreign key (corp_code) references dart_corp_code_map (corp_code)
);

create table if not exists stock_financial_statement_raw (
    ticker varchar(12) not null,
    corp_code varchar(8),
    report_code varchar(20) not null,
    report_name varchar(200),
    fiscal_year integer not null,
    fiscal_quarter integer not null,
    statement_type varchar(20) not null,
    fs_type varchar(10) not null,
    report_date date not null,
    disclosed_at date not null,
    currency varchar(10),
    raw_row_key varchar(700),
    account_id varchar(255) not null,
    account_name varchar(300) not null,
    account_name_en varchar(300),
    account_detail varchar(500),
    line_order integer,
    amount_current numeric(24, 4),
    amount_prior numeric(24, 4),
    amount_prior_year numeric(24, 4),
    source_payload_json jsonb not null default '{}'::jsonb,
    collected_at timestamp not null default current_timestamp,
    primary key (ticker, report_code, statement_type, raw_row_key),
    constraint fk_stock_financial_statement_raw_ticker
        foreign key (ticker) references stock_master (ticker),
    constraint fk_stock_financial_statement_raw_corp_code
        foreign key (corp_code) references dart_corp_code_map (corp_code)
);

alter table stock_financial_statement_raw add column if not exists raw_row_key varchar(700);
alter table stock_financial_statement_raw alter column account_id type varchar(255);
alter table stock_financial_statement_raw add column if not exists account_detail varchar(500);
alter table stock_financial_statement_raw add column if not exists line_order integer;
update stock_financial_statement_raw
set raw_row_key = concat_ws('|', fs_type, account_id, account_name)
where raw_row_key is null;
alter table stock_financial_statement_raw drop constraint if exists stock_financial_statement_raw_pkey;
alter table stock_financial_statement_raw add primary key (ticker, report_code, statement_type, raw_row_key);

create table if not exists stock_financial_snapshot (
    ticker varchar(12) not null,
    statement_type varchar(20) not null,
    fiscal_year integer not null,
    fiscal_quarter integer not null,
    report_date date not null,
    disclosed_at date not null,
    assets_total numeric(24, 4),
    liabilities_total numeric(24, 4),
    equity_total numeric(24, 4),
    capital_stock numeric(24, 4),
    capital_surplus numeric(24, 4),
    retained_earnings numeric(24, 4),
    accumulated_oci numeric(24, 4),
    current_assets numeric(24, 4),
    current_liabilities numeric(24, 4),
    quick_assets numeric(24, 4),
    cash_and_equivalents numeric(24, 4),
    accounts_receivable numeric(24, 4),
    inventory numeric(24, 4),
    accounts_payable numeric(24, 4),
    borrowings_total numeric(24, 4),
    short_term_borrowings numeric(24, 4),
    long_term_borrowings numeric(24, 4),
    revenue numeric(24, 4),
    cogs numeric(24, 4),
    gross_profit numeric(24, 4),
    operating_income numeric(24, 4),
    pre_tax_income numeric(24, 4),
    net_income numeric(24, 4),
    interest_expense numeric(24, 4),
    depreciation_amortization numeric(24, 4),
    operating_cash_flow numeric(24, 4),
    capex numeric(24, 4),
    ebitda numeric(24, 4),
    data_quality_flag varchar(40),
    collected_at timestamp not null default current_timestamp,
    primary key (ticker, statement_type, fiscal_year, fiscal_quarter),
    constraint fk_stock_financial_snapshot_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists stock_financial_ratio_snapshot (
    ticker varchar(12) not null,
    statement_type varchar(20) not null,
    fiscal_year integer not null,
    fiscal_quarter integer not null,
    report_date date not null,
    disclosed_at date not null,
    capital_retention_ratio numeric(18, 6),
    capital_surplus_to_borrowings_ratio numeric(18, 6),
    debt_to_equity_ratio numeric(18, 6),
    effective_interest_rate numeric(18, 6),
    current_ratio numeric(18, 6),
    quick_ratio numeric(18, 6),
    interest_coverage_ratio numeric(18, 6),
    payables_turnover numeric(18, 6),
    receivables_turnover numeric(18, 6),
    inventory_turnover numeric(18, 6),
    receivables_days numeric(18, 6),
    inventory_days numeric(18, 6),
    operating_cycle_days numeric(18, 6),
    asset_turnover numeric(18, 6),
    gross_margin numeric(18, 6),
    operating_margin numeric(18, 6),
    net_margin numeric(18, 6),
    roe numeric(18, 6),
    book_value numeric(24, 4),
    earnings_value numeric(24, 4),
    enterprise_value numeric(24, 4),
    ebitda_value numeric(24, 4),
    data_quality_flag varchar(40),
    collected_at timestamp not null default current_timestamp,
    primary key (ticker, statement_type, fiscal_year, fiscal_quarter),
    constraint fk_stock_financial_ratio_snapshot_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists stock_financial_asof_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    source_statement_type varchar(20),
    source_fiscal_year integer,
    source_fiscal_quarter integer,
    source_report_date date,
    source_disclosed_at date,
    capital_retention_ratio numeric(18, 6),
    debt_to_equity_ratio numeric(18, 6),
    effective_interest_rate numeric(18, 6),
    current_ratio numeric(18, 6),
    quick_ratio numeric(18, 6),
    interest_coverage_ratio numeric(18, 6),
    receivables_turnover numeric(18, 6),
    inventory_turnover numeric(18, 6),
    operating_cycle_days numeric(18, 6),
    asset_turnover numeric(18, 6),
    gross_margin numeric(18, 6),
    operating_margin numeric(18, 6),
    net_margin numeric(18, 6),
    roe numeric(18, 6),
    book_to_market numeric(18, 6),
    earnings_yield numeric(18, 6),
    ev_to_ebitda numeric(18, 6),
    low_current_ratio_flag smallint not null default 0,
    low_quick_ratio_flag smallint not null default 0,
    high_debt_ratio_flag smallint not null default 0,
    low_interest_coverage_flag smallint not null default 0,
    weak_retained_earnings_flag smallint not null default 0,
    long_operating_cycle_flag smallint not null default 0,
    balance_sheet_quality_score numeric(18, 6),
    operating_efficiency_score numeric(18, 6),
    profitability_quality_score numeric(18, 6),
    valuation_score numeric(18, 6),
    financial_risk_score numeric(18, 6),
    pre_filter_status varchar(20),
    financial_judgement varchar(20),
    financial_reason_summary text,
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker),
    constraint fk_stock_financial_asof_daily_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists stock_foreign_ownership_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    close_price numeric(18, 4),
    price_change numeric(18, 4),
    volume bigint,
    foreign_holding_change_shares bigint,
    foreign_holding_shares bigint,
    foreign_ownership_rate numeric(12, 6),
    foreign_available_shares bigint,
    foreign_limit_shares bigint,
    foreign_limit_change_shares bigint,
    foreign_limit_exhaustion_rate numeric(12, 6),
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker),
    constraint fk_stock_foreign_ownership_daily_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists stock_investor_flow_rank_snapshot (
    query_date date not null,
    market varchar(10) not null,
    period_days integer not null,
    amount_or_quantity_type varchar(10) not null,
    exchange_type varchar(10) not null,
    ticker varchar(12) not null,
    stock_name varchar(200),
    rank integer,
    period_price_change_rate numeric(12, 6),
    inst_net_buy_amt_mil numeric(18, 2),
    inst_net_buy_qty bigint,
    inst_cont_buy_days integer,
    inst_cont_buy_qty bigint,
    inst_cont_buy_amt_mil numeric(18, 2),
    foreign_net_buy_qty bigint,
    foreign_net_buy_amt_mil numeric(18, 2),
    foreign_cont_buy_days integer,
    foreign_cont_buy_qty bigint,
    foreign_cont_buy_amt_mil numeric(18, 2),
    total_net_buy_qty bigint,
    total_net_buy_amt_mil numeric(18, 2),
    total_cont_buy_days integer,
    total_cont_net_buy_qty bigint,
    total_cont_buy_amt_mil numeric(18, 2),
    collected_at timestamp not null default current_timestamp,
    primary key (query_date, market, period_days, amount_or_quantity_type, exchange_type, ticker),
    constraint fk_stock_investor_flow_rank_snapshot_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists stock_short_sale_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    close_price numeric(18, 4),
    price_change numeric(18, 4),
    price_change_sign varchar(4),
    price_change_rate numeric(12, 6),
    volume bigint,
    short_sale_qty bigint,
    cumulative_short_sale_qty bigint,
    short_sale_trade_weight numeric(12, 6),
    short_sale_trade_value_thousand numeric(18, 2),
    short_sale_avg_price numeric(18, 4),
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker),
    constraint fk_stock_short_sale_daily_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists theme_group_snapshot (
    query_date date not null,
    days_back integer not null,
    rise_or_profit_type varchar(20) not null,
    exchange_type varchar(10) not null,
    theme_group_code varchar(20) not null,
    theme_name varchar(100) not null,
    stock_count integer,
    price_change_sign varchar(4),
    price_change_rate numeric(12, 6),
    rising_stock_count integer,
    falling_stock_count integer,
    period_profit_rate numeric(12, 6),
    main_stock_name varchar(200),
    collected_at timestamp not null default current_timestamp,
    primary key (query_date, days_back, rise_or_profit_type, exchange_type, theme_group_code)
);

create table if not exists theme_component_snapshot (
    query_date date not null,
    days_back integer not null,
    exchange_type varchar(10) not null,
    theme_group_code varchar(20) not null,
    ticker varchar(12) not null,
    stock_name varchar(200),
    current_price numeric(18, 4),
    price_change_sign varchar(4),
    price_change numeric(18, 4),
    price_change_rate numeric(12, 6),
    accumulated_volume bigint,
    sell_offer_price numeric(18, 4),
    sell_offer_size bigint,
    buy_bid_price numeric(18, 4),
    buy_bid_size bigint,
    period_profit_rate numeric(12, 6),
    collected_at timestamp not null default current_timestamp,
    primary key (query_date, days_back, exchange_type, theme_group_code, ticker),
    constraint fk_theme_component_snapshot_ticker
        foreign key (ticker) references stock_master (ticker)
);

create table if not exists stock_program_trading_daily (
    trade_date date not null,
    market varchar(10) not null,
    exchange_type varchar(10) not null,
    ticker varchar(12) not null,
    stock_name varchar(200),
    current_price numeric(18, 4),
    price_change_sign varchar(4),
    price_change numeric(18, 4),
    buy_execution_qty_thousand numeric(18, 3),
    buy_execution_amt_mil numeric(18, 2),
    sell_execution_qty_thousand numeric(18, 3),
    sell_execution_amt_mil numeric(18, 2),
    net_buy_amt_mil numeric(18, 2),
    all_trade_ratio numeric(12, 6),
    total_buy_execution_qty_thousand numeric(18, 3),
    total_buy_execution_amt_mil numeric(18, 2),
    total_sell_execution_qty_thousand numeric(18, 3),
    total_sell_execution_amt_mil numeric(18, 2),
    total_net_buy_amt_mil numeric(18, 2),
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, market, exchange_type, ticker),
    constraint fk_stock_program_trading_daily_ticker
        foreign key (ticker) references stock_master (ticker)
);

alter table stock_feature_daily add column if not exists total_disclosure_count_1d integer;
alter table stock_feature_daily add column if not exists periodic_disclosure_count_1d integer;
alter table stock_feature_daily add column if not exists major_issue_disclosure_count_1d integer;
alter table stock_feature_daily add column if not exists issuance_disclosure_count_1d integer;
alter table stock_feature_daily add column if not exists equity_disclosure_count_1d integer;
alter table stock_feature_daily add column if not exists other_disclosure_count_1d integer;
alter table stock_feature_daily add column if not exists is_earnings_disclosure_day smallint;
alter table stock_feature_daily add column if not exists is_capital_raise_disclosure_day smallint;
alter table stock_feature_daily add column if not exists is_order_contract_disclosure_day smallint;
alter table stock_feature_daily add column if not exists is_major_corporate_action_day smallint;
create table if not exists sector_daily_snapshot (
    trade_date date not null,
    market varchar(10) not null,
    sector_code varchar(20) not null,
    sector_name varchar(100) not null,
    stock_count integer not null,
    advancers_count integer,
    decliners_count integer,
    flat_count integer,
    sector_return_1d numeric(12, 6),
    sector_trading_value bigint,
    sector_market_cap bigint,
    sector_avg_change_rate numeric(12, 6),
    sector_median_change_rate numeric(12, 6),
    sector_breadth_ratio numeric(12, 6),
    top_stock_ticker varchar(12),
    top_stock_name varchar(200),
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, sector_code)
);

create table if not exists sector_feature_daily (
    trade_date date not null,
    market varchar(10) not null,
    sector_code varchar(20) not null,
    sector_name varchar(100) not null,
    sector_return_1d numeric(12, 6),
    sector_return_5d numeric(12, 6),
    sector_return_20d numeric(12, 6),
    sector_volatility_20d numeric(12, 6),
    sector_breadth_ratio numeric(12, 6),
    sector_trading_value_ratio_5d numeric(12, 6),
    sector_market_cap bigint,
    sector_excess_vs_market_1d numeric(12, 6),
    kospi_return_1d numeric(12, 6),
    kosdaq_return_1d numeric(12, 6),
    kosdaq_excess_return_vs_kospi numeric(12, 6),
    usdkrw_return_1d numeric(12, 6),
    dxy_close numeric(18, 6),
    kr_10y_yield numeric(12, 6),
    kr_3y_yield numeric(12, 6),
    kr_10y_change_5d numeric(12, 6),
    us_10y_yield numeric(12, 6),
    us_2y_yield numeric(12, 6),
    us_10y_change_5d numeric(12, 6),
    us_term_spread_10y_2y numeric(12, 6),
    kr_term_spread_10y_3y numeric(12, 6),
    us_fed_funds_rate numeric(18, 6),
    us_fed_balance_sheet numeric(24, 6),
    us_cpi_yoy numeric(12, 6),
    us_core_cpi_yoy numeric(12, 6),
    us_unemployment_rate numeric(12, 6),
    us_consumer_sentiment numeric(18, 6),
    us_industrial_production_yoy numeric(12, 6),
    us_retail_sales_yoy numeric(12, 6),
    wti_return_5d numeric(12, 6),
    brent_return_5d numeric(12, 6),
    nasdaq_return_1d numeric(12, 6),
    sox_return_1d numeric(12, 6),
    vix_close numeric(18, 6),
    vix_return_1d numeric(12, 6),
    sp500_return_1d numeric(12, 6),
    sox_return_1d_x_semiconductor numeric(12, 6),
    nasdaq_return_1d_x_semiconductor numeric(12, 6),
    usdkrw_return_1d_x_export_electronics numeric(12, 6),
    wti_return_5d_x_chemical numeric(12, 6),
    brent_return_5d_x_chemical numeric(12, 6),
    kr_term_spread_10y_3y_x_financial numeric(12, 6),
    kr_3y_yield_x_financial numeric(12, 6),
    nasdaq_return_1d_x_biotech numeric(12, 6),
    us_2y_yield_x_biotech numeric(12, 6),
    kr_3y_yield_x_construction numeric(12, 6),
    kosdaq_excess_return_vs_kospi_x_content numeric(12, 6),
    leader_stock_return_5d numeric(12, 6),
    top3_market_cap_avg_return_5d numeric(12, 6),
    top5_market_cap_avg_return_5d numeric(12, 6),
    sector_up_ratio_5d numeric(12, 6),
    sector_cross_sectional_volatility_5d numeric(12, 6),
    sector_return_concentration_top3 numeric(12, 6),
    sector_trading_value_concentration_top5 numeric(12, 6),
    is_month_end smallint not null default 0,
    is_quarter_end smallint not null default 0,
    is_holiday_before smallint not null default 0,
    is_holiday_after smallint not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (trade_date, sector_code)
);

create table if not exists stock_trait_profile_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    market varchar(10) not null,
    sector_code varchar(20),
    sector_name varchar(100),
    subgroup_key varchar(80),
    subgroup_label varchar(200),
    subgroup_confidence numeric(8, 6),
    subgroup_classification_level varchar(20),
    matched_by_override smallint not null default 0,
    trait_flags_json jsonb not null default '{}'::jsonb,
    recommended_driver_keys_json jsonb not null default '[]'::jsonb,
    recommended_collection_keys_json jsonb not null default '[]'::jsonb,
    source_summary text,
    collected_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker),
    constraint fk_stock_trait_profile_daily_ticker
        foreign key (ticker) references stock_master (ticker)
);

alter table stock_trait_profile_daily add column if not exists subgroup_key varchar(80);
alter table stock_trait_profile_daily add column if not exists subgroup_label varchar(200);
alter table stock_trait_profile_daily add column if not exists subgroup_confidence numeric(8, 6);
alter table stock_trait_profile_daily add column if not exists subgroup_classification_level varchar(20);
alter table stock_trait_profile_daily add column if not exists matched_by_override smallint not null default 0;

create table if not exists stock_subgroup_override (
    ticker varchar(12) not null,
    subgroup_key varchar(80) not null,
    subgroup_label varchar(200),
    classification_level varchar(20) not null default 'strict',
    is_active smallint not null default 1,
    note text,
    source varchar(40) not null default 'manual',
    created_at timestamp not null default current_timestamp,
    updated_at timestamp not null default current_timestamp,
    primary key (ticker),
    constraint fk_stock_subgroup_override_ticker
        foreign key (ticker) references stock_master (ticker)
);

alter table sector_feature_daily add column if not exists kosdaq_excess_return_vs_kospi numeric(12, 6);
alter table sector_feature_daily add column if not exists dxy_close numeric(18, 6);
alter table sector_feature_daily add column if not exists kr_3y_yield numeric(12, 6);
alter table sector_feature_daily add column if not exists us_2y_yield numeric(12, 6);
alter table sector_feature_daily add column if not exists us_term_spread_10y_2y numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_term_spread_10y_3y numeric(12, 6);
alter table sector_feature_daily add column if not exists us_fed_funds_rate numeric(18, 6);
alter table sector_feature_daily add column if not exists us_fed_balance_sheet numeric(24, 6);
alter table sector_feature_daily add column if not exists us_cpi_yoy numeric(12, 6);
alter table sector_feature_daily add column if not exists us_core_cpi_yoy numeric(12, 6);
alter table sector_feature_daily add column if not exists us_unemployment_rate numeric(12, 6);
alter table sector_feature_daily add column if not exists us_consumer_sentiment numeric(18, 6);
alter table sector_feature_daily add column if not exists us_industrial_production_yoy numeric(12, 6);
alter table sector_feature_daily add column if not exists us_retail_sales_yoy numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_base_rate numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_credit_spread_aa_minus_3y numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_cp_91d_rate numeric(12, 6);
alter table sector_feature_daily add column if not exists us_high_yield_spread numeric(12, 6);
alter table sector_feature_daily add column if not exists us_10y_breakeven_inflation numeric(12, 6);
alter table sector_feature_daily add column if not exists us_10y_real_yield numeric(12, 6);
alter table sector_feature_daily add column if not exists brent_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists nasdaq_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists sox_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists vix_close numeric(18, 6);
alter table sector_feature_daily add column if not exists vix_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists gold_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists copper_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists china_proxy_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists china_proxy_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists china_industrial_production_yoy numeric(12, 6);
alter table sector_feature_daily add column if not exists china_retail_sales_yoy numeric(12, 6);
alter table sector_feature_daily add column if not exists bdi_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists scfi_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists peer_nvda_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists peer_tsm_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists peer_asml_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists peer_mu_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists semiconductor_peer_avg_return_1d numeric(12, 6);
alter table sector_feature_daily add column if not exists gold_return_5d_x_defensive numeric(12, 6);
alter table sector_feature_daily add column if not exists copper_return_5d_x_industrial numeric(12, 6);
alter table sector_feature_daily add column if not exists china_proxy_return_5d_x_china_sensitive numeric(12, 6);
alter table sector_feature_daily add column if not exists sox_return_1d_x_semiconductor numeric(12, 6);
alter table sector_feature_daily add column if not exists nasdaq_return_1d_x_semiconductor numeric(12, 6);
alter table sector_feature_daily add column if not exists usdkrw_return_1d_x_export_electronics numeric(12, 6);
alter table sector_feature_daily add column if not exists wti_return_5d_x_chemical numeric(12, 6);
alter table sector_feature_daily add column if not exists brent_return_5d_x_chemical numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_term_spread_10y_3y_x_financial numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_3y_yield_x_financial numeric(12, 6);
alter table sector_feature_daily add column if not exists nasdaq_return_1d_x_biotech numeric(12, 6);
alter table sector_feature_daily add column if not exists us_2y_yield_x_biotech numeric(12, 6);
alter table sector_feature_daily add column if not exists kr_3y_yield_x_construction numeric(12, 6);
alter table sector_feature_daily add column if not exists kosdaq_excess_return_vs_kospi_x_content numeric(12, 6);
alter table sector_feature_daily add column if not exists leader_stock_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists top3_market_cap_avg_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists top5_market_cap_avg_return_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists sector_up_ratio_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists sector_cross_sectional_volatility_5d numeric(12, 6);
alter table sector_feature_daily add column if not exists sector_return_concentration_top3 numeric(12, 6);
alter table sector_feature_daily add column if not exists sector_trading_value_concentration_top5 numeric(12, 6);

create table if not exists sector_target_daily (
    trade_date date not null,
    market varchar(10) not null,
    sector_code varchar(20) not null,
    sector_name varchar(100) not null,
    sector_return_5d_fwd numeric(12, 6),
    market_return_5d_fwd numeric(12, 6),
    sector_excess_return_5d_fwd numeric(12, 6),
    is_excess_vs_market_5d_fwd smallint,
    created_at timestamp not null default current_timestamp,
    primary key (trade_date, sector_code)
);

create table if not exists stock_feature_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    market varchar(10) not null,
    sector_code varchar(20),
    sector_name varchar(100),
    subgroup_key varchar(80),
    subgroup_confidence numeric(8, 6),
    matched_by_override smallint not null default 0,
    close_price numeric(18, 4),
    stock_return_1d numeric(12, 6),
    stock_return_5d numeric(12, 6),
    stock_return_20d numeric(12, 6),
    stock_volatility_20d numeric(12, 6),
    trading_value_ratio_5d numeric(12, 6),
    avg_trading_value_20d numeric(18, 2),
    trading_day_coverage_60d numeric(12, 6),
    market_cap_log numeric(18, 6),
    stock_turnover_ratio numeric(12, 6),
    relative_volume_5d numeric(12, 6),
    relative_volume_20d numeric(12, 6),
    price_vs_ma20 numeric(12, 6),
    price_vs_ma60 numeric(12, 6),
    price_distance_from_20d_high numeric(12, 6),
    price_distance_from_60d_high numeric(12, 6),
    relative_strength_vs_sector_20d numeric(12, 6),
    stock_rank_in_sector_by_return_5d numeric(12, 6),
    investor_net_buy_foreign_ratio_1d numeric(12, 6),
    investor_net_buy_foreign_ratio_5d numeric(12, 6),
    investor_net_buy_foreign_ratio_20d numeric(12, 6),
    investor_net_buy_inst_ratio_1d numeric(12, 6),
    investor_net_buy_inst_ratio_5d numeric(12, 6),
    investor_net_buy_inst_ratio_20d numeric(12, 6),
    investor_net_buy_retail_ratio_1d numeric(12, 6),
    investor_net_buy_retail_ratio_5d numeric(12, 6),
    investor_net_buy_retail_ratio_20d numeric(12, 6),
    foreign_ownership_rate numeric(8, 6),
    foreign_ownership_rate_change_1d numeric(12, 6),
    foreign_ownership_rate_change_5d numeric(12, 6),
    short_sale_trade_weight_1d numeric(12, 6),
    short_sale_trade_weight_change_5d numeric(12, 6),
    program_net_buy_ratio_1d numeric(12, 6),
    program_trade_ratio_1d numeric(12, 6),
    theme_count_10d numeric(12, 6),
    top_theme_profit_rate_10d numeric(12, 6),
    market_cap bigint,
    sector_return_1d numeric(12, 6),
    sector_return_5d numeric(12, 6),
    sector_breadth_ratio numeric(12, 6),
    excess_vs_sector_1d numeric(12, 6),
    excess_vs_sector_5d numeric(12, 6),
    kospi_return_1d numeric(12, 6),
    kosdaq_return_1d numeric(12, 6),
    kosdaq_excess_return_vs_kospi numeric(12, 6),
    usdkrw_return_1d numeric(12, 6),
    dxy_close numeric(18, 6),
    kr_10y_yield numeric(12, 6),
    kr_3y_yield numeric(12, 6),
    us_2y_yield numeric(12, 6),
    us_10y_yield numeric(12, 6),
    us_fed_funds_rate numeric(18, 6),
    us_fed_balance_sheet numeric(24, 6),
    us_cpi_yoy numeric(12, 6),
    us_core_cpi_yoy numeric(12, 6),
    us_unemployment_rate numeric(12, 6),
    us_consumer_sentiment numeric(18, 6),
    us_industrial_production_yoy numeric(12, 6),
    us_retail_sales_yoy numeric(12, 6),
    wti_return_5d numeric(12, 6),
    brent_return_5d numeric(12, 6),
    nasdaq_return_1d numeric(12, 6),
    sox_return_1d numeric(12, 6),
    vix_close numeric(18, 6),
    vix_return_1d numeric(12, 6),
    sp500_return_1d numeric(12, 6),
    peer_nvda_return_1d numeric(12, 6),
    peer_tsm_return_1d numeric(12, 6),
    peer_asml_return_1d numeric(12, 6),
    peer_mu_return_1d numeric(12, 6),
    semiconductor_peer_avg_return_1d numeric(12, 6),
    trait_semiconductor_flag numeric(12, 6),
    trait_chemical_material_flag numeric(12, 6),
    trait_financial_flag numeric(12, 6),
    trait_biotech_flag numeric(12, 6),
    trait_construction_real_estate_flag numeric(12, 6),
    trait_content_platform_flag numeric(12, 6),
    trait_defensive_flag numeric(12, 6),
    trait_industrial_flag numeric(12, 6),
    trait_china_sensitive_flag numeric(12, 6),
    trait_auto_transport_flag numeric(12, 6),
    trait_theme_ai_flag numeric(12, 6),
    trait_theme_secondary_battery_flag numeric(12, 6),
    trait_theme_defense_flag numeric(12, 6),
    subgroup_semiconductor_flag numeric(12, 6),
    subgroup_semiconductor_memory_flag numeric(12, 6),
    subgroup_semiconductor_equipment_flag numeric(12, 6),
    subgroup_semiconductor_material_flag numeric(12, 6),
    subgroup_semiconductor_osat_flag numeric(12, 6),
    subgroup_semiconductor_test_flag numeric(12, 6),
    sox_return_1d_x_subgroup_semiconductor numeric(12, 6),
    nasdaq_return_1d_x_subgroup_semiconductor numeric(12, 6),
    usdkrw_return_1d_x_subgroup_semiconductor numeric(12, 6),
    foreign_ownership_rate_change_1d_x_subgroup_semiconductor numeric(12, 6),
    program_net_buy_ratio_1d_x_subgroup_semiconductor numeric(12, 6),
    semiconductor_peer_avg_return_1d_x_subgroup_semiconductor numeric(12, 6),
    is_month_end smallint not null default 0,
    is_quarter_end smallint not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker)
);

alter table stock_feature_daily add column if not exists kosdaq_excess_return_vs_kospi numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_key varchar(80);
alter table stock_feature_daily add column if not exists subgroup_confidence numeric(8, 6);
alter table stock_feature_daily add column if not exists matched_by_override smallint not null default 0;
alter table stock_feature_daily add column if not exists dxy_close numeric(18, 6);
alter table stock_feature_daily add column if not exists kr_3y_yield numeric(12, 6);
alter table stock_feature_daily add column if not exists us_2y_yield numeric(12, 6);
alter table stock_feature_daily add column if not exists us_fed_funds_rate numeric(18, 6);
alter table stock_feature_daily add column if not exists us_fed_balance_sheet numeric(24, 6);
alter table stock_feature_daily add column if not exists us_cpi_yoy numeric(12, 6);
alter table stock_feature_daily add column if not exists us_core_cpi_yoy numeric(12, 6);
alter table stock_feature_daily add column if not exists us_unemployment_rate numeric(12, 6);
alter table stock_feature_daily add column if not exists us_consumer_sentiment numeric(18, 6);
alter table stock_feature_daily add column if not exists us_industrial_production_yoy numeric(12, 6);
alter table stock_feature_daily add column if not exists us_retail_sales_yoy numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_base_rate numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_credit_spread_aa_minus_3y numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_cp_91d_rate numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_credit_spread_x_financial numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_credit_spread_x_construction numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_credit_spread_x_high_debt numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_cp_91d_rate_x_financial numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_cp_91d_rate_x_construction numeric(12, 6);
alter table stock_feature_daily add column if not exists kr_cp_91d_rate_x_high_debt numeric(12, 6);
alter table stock_feature_daily add column if not exists us_high_yield_spread numeric(12, 6);
alter table stock_feature_daily add column if not exists us_10y_breakeven_inflation numeric(12, 6);
alter table stock_feature_daily add column if not exists us_10y_real_yield numeric(12, 6);
alter table stock_feature_daily add column if not exists brent_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists nasdaq_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists sox_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists vix_close numeric(18, 6);
alter table stock_feature_daily add column if not exists vix_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists gold_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists copper_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists china_proxy_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists china_proxy_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists china_industrial_production_yoy numeric(12, 6);
alter table stock_feature_daily add column if not exists china_retail_sales_yoy numeric(12, 6);
alter table stock_feature_daily add column if not exists bdi_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists scfi_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists peer_nvda_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists peer_tsm_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists peer_asml_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists peer_mu_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists semiconductor_peer_avg_return_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists gold_return_5d_x_defensive numeric(12, 6);
alter table stock_feature_daily add column if not exists copper_return_5d_x_industrial numeric(12, 6);
alter table stock_feature_daily add column if not exists china_proxy_return_5d_x_china_sensitive numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_semiconductor_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_chemical_material_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_financial_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_biotech_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_construction_real_estate_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_content_platform_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_defensive_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_industrial_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_china_sensitive_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_auto_transport_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_theme_ai_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_theme_secondary_battery_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists trait_theme_defense_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_semiconductor_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_semiconductor_memory_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_semiconductor_equipment_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_semiconductor_material_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_semiconductor_osat_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists subgroup_semiconductor_test_flag numeric(12, 6);
alter table stock_feature_daily add column if not exists sox_return_1d_x_subgroup_semiconductor numeric(12, 6);
alter table stock_feature_daily add column if not exists nasdaq_return_1d_x_subgroup_semiconductor numeric(12, 6);
alter table stock_feature_daily add column if not exists usdkrw_return_1d_x_subgroup_semiconductor numeric(12, 6);
alter table stock_feature_daily add column if not exists foreign_ownership_rate_change_1d_x_subgroup_semiconductor numeric(12, 6);
alter table stock_feature_daily add column if not exists program_net_buy_ratio_1d_x_subgroup_semiconductor numeric(12, 6);
alter table stock_feature_daily add column if not exists semiconductor_peer_avg_return_1d_x_subgroup_semiconductor numeric(12, 6);
alter table stock_feature_daily add column if not exists avg_trading_value_20d numeric(18, 2);
alter table stock_feature_daily add column if not exists trading_day_coverage_60d numeric(12, 6);
alter table stock_feature_daily add column if not exists market_cap_log numeric(18, 6);
alter table stock_feature_daily add column if not exists stock_turnover_ratio numeric(12, 6);
alter table stock_feature_daily add column if not exists relative_volume_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists relative_volume_20d numeric(12, 6);
alter table stock_feature_daily add column if not exists price_vs_ma20 numeric(12, 6);
alter table stock_feature_daily add column if not exists price_vs_ma60 numeric(12, 6);
alter table stock_feature_daily add column if not exists price_distance_from_20d_high numeric(12, 6);
alter table stock_feature_daily add column if not exists price_distance_from_60d_high numeric(12, 6);
alter table stock_feature_daily add column if not exists relative_strength_vs_sector_20d numeric(12, 6);
alter table stock_feature_daily add column if not exists stock_rank_in_sector_by_return_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_foreign_ratio_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_foreign_ratio_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_foreign_ratio_20d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_inst_ratio_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_inst_ratio_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_inst_ratio_20d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_retail_ratio_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_retail_ratio_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists investor_net_buy_retail_ratio_20d numeric(12, 6);
alter table stock_feature_daily add column if not exists foreign_ownership_rate numeric(8, 6);
alter table stock_feature_daily add column if not exists foreign_ownership_rate_change_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists foreign_ownership_rate_change_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists short_sale_trade_weight_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists short_sale_trade_weight_change_5d numeric(12, 6);
alter table stock_feature_daily add column if not exists program_net_buy_ratio_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists program_trade_ratio_1d numeric(12, 6);
alter table stock_feature_daily add column if not exists theme_count_10d numeric(12, 6);
alter table stock_feature_daily add column if not exists top_theme_profit_rate_10d numeric(12, 6);

create table if not exists stock_target_daily (
    trade_date date not null,
    ticker varchar(12) not null,
    market varchar(10) not null,
    sector_code varchar(20),
    sector_name varchar(100),
    stock_return_1d_fwd numeric(12, 6),
    stock_return_5d_fwd numeric(12, 6),
    sector_return_5d_fwd numeric(12, 6),
    stock_excess_return_5d_fwd numeric(12, 6),
    is_excess_vs_sector_5d_fwd smallint,
    created_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker)
);

alter table stock_target_daily add column if not exists stock_return_1d_fwd numeric(12, 6);

create table if not exists model_registry (
    model_version varchar(80) primary key,
    model_type varchar(40) not null,
    feature_version varchar(40) not null,
    horizon_days integer not null default 5,
    trained_from date,
    trained_to date,
    status varchar(20) not null,
    created_at timestamp not null default current_timestamp,
    metadata jsonb not null default '{}'::jsonb
);

create table if not exists model_training_run (
    training_run_id varchar(80) primary key,
    model_version varchar(80) not null,
    started_at timestamp not null,
    finished_at timestamp,
    status varchar(20) not null,
    metrics_json jsonb not null default '{}'::jsonb,
    constraint fk_model_training_run_model_version
        foreign key (model_version) references model_registry (model_version)
);

create table if not exists sector_prediction_daily (
    prediction_date date not null,
    sector_code varchar(20) not null,
    sector_name varchar(100) not null,
    model_version varchar(80) not null,
    probability numeric(12, 6) not null,
    expected_return numeric(12, 6),
    score numeric(12, 6) not null,
    rank integer not null,
    created_at timestamp not null default current_timestamp,
    primary key (prediction_date, sector_code, model_version),
    constraint fk_sector_prediction_daily_model_version
        foreign key (model_version) references model_registry (model_version)
);

create table if not exists stock_prediction_daily (
    prediction_date date not null,
    ticker varchar(12) not null,
    sector_code varchar(20),
    sector_name varchar(100),
    model_version varchar(80) not null,
    probability numeric(12, 6) not null,
    expected_return numeric(12, 6),
    score numeric(12, 6) not null,
    rank integer not null,
    strategy_type varchar(20),
    strategy_rank integer,
    strategy_reason text,
    pre_filter_status varchar(20),
    financial_judgement varchar(20),
    financial_risk_score numeric(18, 6),
    financial_reason_summary text,
    created_at timestamp not null default current_timestamp,
    primary key (prediction_date, ticker, model_version),
    constraint fk_stock_prediction_daily_model_version
        foreign key (model_version) references model_registry (model_version)
);

alter table stock_prediction_daily add column if not exists pre_filter_status varchar(20);
alter table stock_prediction_daily add column if not exists financial_judgement varchar(20);
alter table stock_prediction_daily add column if not exists financial_risk_score numeric(18, 6);
alter table stock_prediction_daily add column if not exists financial_reason_summary text;
alter table stock_prediction_daily add column if not exists strategy_type varchar(20);
alter table stock_prediction_daily add column if not exists strategy_rank integer;
alter table stock_prediction_daily add column if not exists strategy_reason text;
alter table sector_prediction_daily add column if not exists expected_return numeric(12, 6);
alter table stock_prediction_daily add column if not exists expected_return numeric(12, 6);
alter table stock_financial_asof_daily add column if not exists financial_reason_summary text;

create table if not exists prediction_evaluation_daily (
    prediction_date date not null,
    entity_type varchar(20) not null,
    entity_key varchar(40) not null,
    model_version varchar(80) not null,
    predicted_probability numeric(12, 6) not null,
    actual_return_1d numeric(12, 6),
    actual_return_5d numeric(12, 6),
    actual_excess_return_5d numeric(12, 6),
    hit_flag smallint,
    created_at timestamp not null default current_timestamp,
    primary key (prediction_date, entity_type, entity_key, model_version),
    constraint fk_prediction_evaluation_daily_model_version
        foreign key (model_version) references model_registry (model_version)
);

alter table prediction_evaluation_daily add column if not exists actual_return_1d numeric(12, 6);

create table if not exists model_adjustment_log (
    adjustment_id varchar(80) primary key,
    adjustment_scope varchar(20) not null,
    policy_key varchar(80) not null,
    previous_value text,
    new_value text,
    reason text not null,
    applied_by varchar(80) not null default 'manual',
    applied_at timestamp not null default current_timestamp
);

create table if not exists batch_run_log (
    run_id varchar(64) primary key,
    mode varchar(20) not null,
    trade_date date,
    started_at timestamp not null,
    finished_at timestamp,
    status varchar(20) not null,
    step_count integer not null default 0,
    notes text
);

create table if not exists batch_step_log (
    run_id varchar(64) not null,
    step_name varchar(100) not null,
    step_order integer not null,
    status varchar(20) not null,
    started_at timestamp not null,
    finished_at timestamp,
    notes text,
    primary key (run_id, step_name),
    constraint fk_batch_step_log_run_id
        foreign key (run_id) references batch_run_log (run_id)
);

create table if not exists economic_news_article (
    article_id bigserial primary key,
    source_name varchar(120) not null,
    source_url text not null unique,
    title text not null,
    published_at timestamp,
    content_excerpt text,
    language_code varchar(10),
    collected_at timestamp not null default current_timestamp
);

alter table economic_news_article add column if not exists title_fingerprint varchar(64);

create table if not exists economic_news_topic (
    topic_id bigserial primary key,
    topic_date date not null,
    topic_key varchar(120) not null,
    title text not null,
    summary text not null,
    event_stage varchar(30) not null default 'developing',
    source_count integer not null default 0,
    llm_model varchar(120),
    confidence numeric(6, 4),
    importance numeric(6, 4),
    market_bias varchar(20) not null default 'neutral',
    created_at timestamp not null default current_timestamp,
    unique (topic_date, topic_key)
);

alter table economic_news_topic add column if not exists importance numeric(6, 4);
alter table economic_news_topic add column if not exists market_bias varchar(20) not null default 'neutral';
alter table economic_news_topic add column if not exists title_ko text;
alter table economic_news_topic add column if not exists summary_ko text;

create table if not exists economic_news_topic_article (
    topic_id bigint not null references economic_news_topic(topic_id) on delete cascade,
    article_id bigint not null references economic_news_article(article_id) on delete cascade,
    primary key (topic_id, article_id)
);

create table if not exists economic_news_factor_impact (
    topic_id bigint not null references economic_news_topic(topic_id) on delete cascade,
    factor_key varchar(100) not null,
    direction varchar(20) not null,
    expected_start_days integer not null default 0,
    expected_peak_days integer,
    expected_duration_days integer,
    trigger_condition text,
    rationale text not null,
    confidence numeric(6, 4),
    primary key (topic_id, factor_key)
);

create table if not exists economic_news_stock_attention (
    topic_id bigint not null references economic_news_topic(topic_id) on delete cascade,
    ticker varchar(12) not null references stock_master(ticker),
    attention_type varchar(30) not null,
    relevance_score numeric(6, 4),
    impact_direction varchar(20) not null default 'neutral',
    impact_strength numeric(6, 4),
    rationale text not null,
    primary key (topic_id, ticker, attention_type)
);

alter table economic_news_stock_attention add column if not exists impact_direction varchar(20) not null default 'neutral';
alter table economic_news_stock_attention add column if not exists impact_strength numeric(6, 4);

-- Daily, point-in-time news signals. These are kept separate from raw articles so
-- model inputs can be rebuilt without rereading RSS feeds or LLM responses.
create table if not exists news_market_signal_daily (
    trade_date date primary key,
    topic_count integer not null default 0,
    news_intensity numeric(12, 6) not null default 0,
    market_bias_score numeric(12, 6) not null default 0,
    semiconductor_signal numeric(12, 6) not null default 0,
    china_signal numeric(12, 6) not null default 0,
    oil_signal numeric(12, 6) not null default 0,
    fx_signal numeric(12, 6) not null default 0,
    rate_signal numeric(12, 6) not null default 0,
    created_at timestamp not null default current_timestamp
);

create table if not exists stock_news_signal_daily (
    trade_date date not null,
    ticker varchar(12) not null references stock_master(ticker),
    news_attention_score numeric(12, 6) not null default 0,
    news_signal_score numeric(12, 6) not null default 0,
    topic_count integer not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (trade_date, ticker)
);


create index if not exists idx_stock_industry_classification_current
    on stock_industry_classification (ticker, is_current);

create unique index if not exists idx_economic_news_article_title_fingerprint
    on economic_news_article (title_fingerprint)
    where title_fingerprint is not null;

create index if not exists idx_stock_industry_classification_sector
    on stock_industry_classification (sector_name, industry_name);

create index if not exists idx_stock_industry_classification_market
    on stock_industry_classification (market);
create index if not exists idx_dart_corp_code_map_ticker
    on dart_corp_code_map (ticker, is_active);

create index if not exists idx_dart_disclosure_event_filed_date
    on dart_disclosure_event (filed_date, ticker);

create index if not exists idx_dart_disclosure_event_category
    on dart_disclosure_event (event_category, filed_date desc);

create index if not exists idx_stock_disclosure_daily_trade_date
    on stock_disclosure_daily (trade_date, ticker);

create index if not exists idx_stock_financial_statement_raw_ticker_disclosed_at
    on stock_financial_statement_raw (ticker, disclosed_at desc, statement_type, fs_type);

create index if not exists idx_stock_financial_statement_raw_corp_code
    on stock_financial_statement_raw (corp_code, disclosed_at desc);

create index if not exists idx_stock_financial_snapshot_ticker_report
    on stock_financial_snapshot (ticker, disclosed_at desc, statement_type);

create index if not exists idx_stock_financial_ratio_snapshot_ticker_report
    on stock_financial_ratio_snapshot (ticker, disclosed_at desc, statement_type);

create index if not exists idx_stock_financial_asof_daily_trade_date
    on stock_financial_asof_daily (trade_date, ticker);

create index if not exists idx_stock_foreign_ownership_daily_ticker_date
    on stock_foreign_ownership_daily (ticker, trade_date);

create index if not exists idx_stock_investor_flow_rank_snapshot_query_date
    on stock_investor_flow_rank_snapshot (query_date, period_days, market, amount_or_quantity_type);

create index if not exists idx_stock_short_sale_daily_ticker_date
    on stock_short_sale_daily (ticker, trade_date);

create index if not exists idx_theme_group_snapshot_query_date
    on theme_group_snapshot (query_date, theme_group_code);

create index if not exists idx_theme_component_snapshot_query_date
    on theme_component_snapshot (query_date, theme_group_code, ticker);

create index if not exists idx_stock_program_trading_daily_trade_date
    on stock_program_trading_daily (trade_date, market, ticker);

create index if not exists idx_stock_daily_snapshot_ticker_date
    on stock_daily_snapshot (ticker, trade_date);

create index if not exists idx_stock_daily_snapshot_sector_date
    on stock_daily_snapshot (sector_code, trade_date);

create index if not exists idx_sector_daily_snapshot_sector_date
    on sector_daily_snapshot (sector_code, trade_date);

create index if not exists idx_market_daily_factors_trade_date
    on market_daily_factors (trade_date);

create index if not exists idx_semiconductor_external_factor_key_date
    on semiconductor_external_factor_daily (factor_key, trade_date desc);

create index if not exists idx_semiconductor_ai_capex_event_announcement
    on semiconductor_ai_capex_event (announcement_date desc, company);

create index if not exists idx_macro_indicator_daily_category_date
    on macro_indicator_daily (category, trade_date, indicator_key);

create index if not exists idx_macro_event_calendar_date
    on macro_event_calendar (event_date, event_group, event_key);

create index if not exists idx_macro_feature_daily_trade_date
    on macro_feature_daily (trade_date);

create index if not exists idx_sector_feature_daily_trade_date
    on sector_feature_daily (trade_date, sector_code);

create index if not exists idx_stock_trait_profile_daily_trade_date
    on stock_trait_profile_daily (trade_date, ticker);

create index if not exists idx_stock_trait_profile_daily_subgroup
    on stock_trait_profile_daily (trade_date, subgroup_key, matched_by_override);

create index if not exists idx_stock_subgroup_override_subgroup
    on stock_subgroup_override (subgroup_key, classification_level, is_active);

create index if not exists idx_stock_feature_daily_trade_date
    on stock_feature_daily (trade_date, ticker);

create index if not exists idx_sector_target_daily_trade_date
    on sector_target_daily (trade_date, sector_code);

create index if not exists idx_stock_target_daily_trade_date
    on stock_target_daily (trade_date, ticker);

create index if not exists idx_model_registry_model_type_status
    on model_registry (model_type, status, created_at desc);

create table if not exists naver_industry_factor_requirement (
    naver_sector varchar(120) not null,
    profile_key varchar(80) not null,
    mapping_status varchar(24) not null default 'mapped',
    factor_key varchar(100) not null,
    factor_name varchar(200) not null,
    unit varchar(40),
    cadence varchar(40) not null,
    collection_status varchar(24) not null,
    source_provider varchar(160) not null,
    source_url text,
    source_table varchar(80),
    source_field varchar(100),
    rationale text,
    updated_at timestamp not null default current_timestamp,
    primary key (naver_sector, factor_key)
);

alter table naver_industry_factor_requirement add column if not exists source_table varchar(80);

create table if not exists industry_factor_observation (
    factor_key varchar(100) not null,
    as_of_date date not null,
    source_observed_date date,
    value numeric(28, 10) not null,
    unit varchar(40),
    source_provider varchar(160) not null,
    source_reference text,
    collected_at timestamp not null default current_timestamp,
    raw_payload jsonb not null default '{}'::jsonb,
    primary key (factor_key, as_of_date, source_provider)
);

create index if not exists idx_industry_factor_observation_date
    on industry_factor_observation (factor_key, as_of_date desc);

create index if not exists idx_naver_industry_factor_requirement_profile
    on naver_industry_factor_requirement (profile_key, collection_status, naver_sector);

create index if not exists idx_sector_prediction_daily_prediction_date
    on sector_prediction_daily (prediction_date, rank);

create index if not exists idx_stock_prediction_daily_prediction_date
    on stock_prediction_daily (prediction_date, rank);

create index if not exists idx_stock_prediction_daily_model_date_ticker
    on stock_prediction_daily (model_version, prediction_date, ticker);

create index if not exists idx_economic_news_topic_date
    on economic_news_topic (topic_date desc, created_at desc);

create index if not exists idx_economic_news_factor_impact_factor
    on economic_news_factor_impact (factor_key, topic_id);

create index if not exists idx_economic_news_stock_attention_ticker
    on economic_news_stock_attention (ticker, attention_type, topic_id);

create index if not exists idx_prediction_evaluation_daily_prediction_date
    on prediction_evaluation_daily (prediction_date, entity_type, model_version);

create index if not exists idx_model_adjustment_log_applied_at
    on model_adjustment_log (applied_at desc, adjustment_scope, policy_key);
