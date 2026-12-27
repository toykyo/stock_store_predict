import { attachMemoryCollectionStatus } from "./memory-catalog-status";
import { unstable_cache } from "next/cache";
import { mapVariableCatalog } from "./variable-catalog-mapper";
﻿import { Pool, type PoolClient } from "pg";

import type {
  CredentialReminderStatus,
  CurrentSectorStockRow,
  EvaluationBackfillStatus,
  MacroTrendDetail,
  MarketFactorExplorer,
  NewsIntelligenceBriefing,
  OperationsStatus,
  MonitoringOverview,
  PredictedSectorStockRow,
  PredictionHistoryDetail,
  PredictionHistoryRow,
  SemiconductorExternalStatus,
  SectorDetail,
} from "./shared";

let pool: Pool | undefined;

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
    });
  }

  return pool;
}

function toDateText(value: unknown) {
  if (!value) {
    return null;
  }

  const formatSeoulDate = (date: Date) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  };

  if (value instanceof Date) {
    return formatSeoulDate(value);
  }

  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? text.slice(0, 10) : formatSeoulDate(parsed);
}

function toNumber(value: unknown) {
  if (value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toFlag(value: unknown) {
  return Number(value ?? 0) === 1;
}

function buildTopStockBadges(row: Record<string, unknown>) {
  const badges: string[] = [];

  if (row.kiwoom_up_name) {
    badges.push(String(row.kiwoom_up_name));
  }

  const traitBadgePairs: Array<[string, boolean]> = [
    ["SEMICON", toFlag(row.trait_semiconductor_flag)],
    ["CHINA", toFlag(row.trait_china_sensitive_flag)],
    ["INDUSTRIAL", toFlag(row.trait_industrial_flag)],
    ["CHEMICAL", toFlag(row.trait_chemical_material_flag)],
    ["FINANCE", toFlag(row.trait_financial_flag)],
    ["BIOTECH", toFlag(row.trait_biotech_flag)],
    ["AUTO", toFlag(row.trait_auto_transport_flag)],
    ["CONTENT", toFlag(row.trait_content_platform_flag)],
    ["DEFENSIVE", toFlag(row.trait_defensive_flag)],
    ["AI THEME", toFlag(row.trait_theme_ai_flag)],
    ["2ND BATTERY", toFlag(row.trait_theme_secondary_battery_flag)],
    ["DEFENSE THEME", toFlag(row.trait_theme_defense_flag)],
  ];

  for (const [label, enabled] of traitBadgePairs) {
    if (enabled) {
      badges.push(label);
    }
  }

  return badges.slice(0, 5);
}

function daysBetweenInclusive(from: string | null, to: string | null) {
  if (!from || !to) {
    return null;
  }

  const fromDate = new Date(`${from}T00:00:00Z`);
  const toDate = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    return null;
  }

  const diffMs = toDate.getTime() - fromDate.getTime();
  return diffMs < 0 ? null : Math.floor(diffMs / 86400000) + 1;
}

function parseDateOnly(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function diffDays(from: Date, to: Date) {
  const fromUtc = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const toUtc = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.floor((toUtc - fromUtc) / 86400000);
}

function getTodayDateText() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getKiwoomCredentialReminderStatus(): CredentialReminderStatus | null {
  const issuedAt = process.env.KIWOOM_CREDENTIAL_ISSUED_AT?.trim() ?? "";
  const issuedDate = parseDateOnly(issuedAt);
  if (!issuedDate) {
    return null;
  }

  const validDays = Number(process.env.KIWOOM_CREDENTIAL_VALID_DAYS ?? "90");
  const reminderLeadDays = Number(process.env.KIWOOM_CREDENTIAL_REMINDER_DAYS ?? "0");
  const normalizedValidDays = Number.isFinite(validDays) && validDays > 0 ? validDays : 90;
  const normalizedReminderLeadDays =
    Number.isFinite(reminderLeadDays) && reminderLeadDays >= 0 ? reminderLeadDays : 0;

  const expiresDate = addDays(issuedDate, normalizedValidDays);
  const todayText = getTodayDateText();
  const todayDate = parseDateOnly(todayText);
  if (!todayDate) {
    return null;
  }

  const daysUntilExpiry = diffDays(todayDate, expiresDate);
  const isExpired = daysUntilExpiry < 0;
  const isReminderWindow = daysUntilExpiry <= normalizedReminderLeadDays;

  return {
    service: "Kiwoom App Key / Secret Key",
    issuedAt,
    expiresAt: expiresDate.toISOString().slice(0, 10),
    validDays: normalizedValidDays,
    reminderLeadDays: normalizedReminderLeadDays,
    today: todayText,
    daysUntilExpiry,
    isReminderWindow,
    isExpired,
  };
}

const STOCK_FINANCIAL_REASON_FALLBACK_SQL = `
  coalesce(
    fa.financial_reason_summary,
    case
      when coalesce(fa.financial_judgement, 'unavailable') = 'unavailable' then null
      when coalesce(fa.low_interest_coverage_flag, 0) = 0
       and coalesce(fa.high_debt_ratio_flag, 0) = 0
       and coalesce(fa.low_current_ratio_flag, 0) = 0
       and coalesce(fa.low_quick_ratio_flag, 0) = 0
       and coalesce(fa.weak_retained_earnings_flag, 0) = 0
       and coalesce(fa.long_operating_cycle_flag, 0) = 0
       and coalesce(fa.financial_judgement, '') = 'pass'
      then '주요 재무 경고 없음'
      else concat_ws(', ',
        case when coalesce(fa.low_interest_coverage_flag, 0) = 1 then '이자보상배율 부족' end,
        case when coalesce(fa.high_debt_ratio_flag, 0) = 1 then '부채비율 높음' end,
        case when coalesce(fa.low_current_ratio_flag, 0) = 1 then '유동비율 낮음' end,
        case when coalesce(fa.low_quick_ratio_flag, 0) = 1 then '당좌비율 낮음' end,
        case when coalesce(fa.weak_retained_earnings_flag, 0) = 1 then '이익잉여금 취약' end,
        case when coalesce(fa.long_operating_cycle_flag, 0) = 1 then '영업주기 장기화' end,
        case
          when coalesce(fa.financial_judgement, '') in ('review', 'reject')
           and coalesce(fa.profitability_quality_score, 100) < 45
          then '수익성 추가 확인 필요'
        end
      )
    end
  )
`;

function toFeatureInfluences(metadata: Record<string, unknown>) {
  const featureNames = Array.isArray(metadata.featureNames) ? metadata.featureNames : [];
  const model = metadata.model as { weights?: unknown } | undefined;
  const weights = Array.isArray(model?.weights) ? model.weights : [];

  const rows = featureNames
    .map((featureName, index) => ({
      featureName: String(featureName),
      weight: toNumber(weights[index]) ?? 0,
    }))
    .filter((row) => row.weight !== 0);

  const maxAbs = rows.reduce((accumulator, row) => Math.max(accumulator, Math.abs(row.weight)), 0);

  return rows
    .map((row) => ({
      featureName: row.featureName,
      weight: row.weight,
      normalizedMagnitude: maxAbs > 0 ? Math.abs(row.weight) / maxAbs : 0,
      direction: row.weight >= 0 ? "positive" as const : "negative" as const,
    }))
    .sort((left, right) => Math.abs(right.weight) - Math.abs(left.weight));
}

function getCurrentPolicies() {
  return [
    {
      scope: "sector" as const,
      policyKey: "sector_top_rank_cutoff",
      label: "Sector top rank cutoff",
      value: "Top 5",
      note: "Sector history and evaluation use top 5 sector predictions.",
    },
    {
      scope: "stock" as const,
      policyKey: "stock_top_rank_cutoff",
      label: "Stock top rank cutoff",
      value: "Top 20",
      note: "Prediction history and evaluation use top 20 stock predictions.",
    },
    {
      scope: "stock" as const,
      policyKey: "stock_selection_mode",
      label: "Stock selection mode",
      value: "All financially filtered stocks",
      note: "Stock model competes across the full financially filtered universe. Sector predictions are now reference-only.",
    },
    {
      scope: "stock" as const,
      policyKey: "stock_strategy_split",
      label: "Stock strategy split",
      value: "Trend / Rebound / Neutral",
      note: "Latest predictions are stored once, then separated into strategy buckets for independent ranking and monitoring.",
    },
    {
      scope: "stock" as const,
      policyKey: "stock_financial_rerank",
      label: "Stock rerank",
      value: "program_net_buy=0.03, trade_ratio=0.02",
      note: "Final stock rank uses probability plus split same-day program-trading adjustments.",
    },
    {
      scope: "stock" as const,
      policyKey: "stock_filter_v2",
      label: "Stock filter",
      value: "Liquidity + cap + price + coverage",
      note: "20D avg trading value >= 5?? market cap >= 300?? close >= 1000, coverage >= 80%.",
    },
    {
      scope: "service" as const,
      policyKey: "nightly_schedule",
      label: "Nightly schedule",
      value: "00:30 Asia/Seoul",
      note: "Backfill, train, evaluate, predict run nightly.",
    },
  ];
}

async function queryLatestAdjustments(client: PoolClient): Promise<{ rows: Record<string, unknown>[] }> {
  try {
    return await client.query(`
      select adjustment_id, adjustment_scope, policy_key, previous_value, new_value, reason, applied_by, applied_at
      from model_adjustment_log
      order by applied_at desc
      limit 12
    `);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "42P01"
    ) {
      return { rows: [] };
    }

    throw error;
  }
}

async function getEvaluationBackfillStatus(
  client: PoolClient,
  activeModels: Array<{ modelVersion: string; modelType: string }>,
): Promise<EvaluationBackfillStatus> {
  const activeSectorModelVersion = activeModels.find((entry) => entry.modelType === "sector")?.modelVersion ?? null;
  const activeStockModelVersion = activeModels.find((entry) => entry.modelType === "stock")?.modelVersion ?? null;

  const [progressResult, runningResult, autovacuumResult] = await Promise.all([
    client.query(
      `
        with active as (
          select model_version, model_type
          from model_registry
          where status = 'active'
            and model_type in ('sector', 'stock')
        )
        select * from (
          select
            'sector'::varchar as model_type,
            a.model_version,
            count(e.*)::integer as eval_count,
            min(e.prediction_date) as eval_min,
            max(e.prediction_date) as eval_max,
            (
              select max(prediction_date)
              from sector_prediction_daily p
              where p.model_version = a.model_version
            ) as max_prediction_date
          from active a
          left join prediction_evaluation_daily e
            on e.model_version = a.model_version
           and e.entity_type = 'sector'
          where a.model_type = 'sector'
          group by a.model_version

          union all

          select
            'stock'::varchar as model_type,
            a.model_version,
            count(e.*)::integer as eval_count,
            min(e.prediction_date) as eval_min,
            max(e.prediction_date) as eval_max,
            (
              select max(prediction_date)
              from stock_prediction_daily p
              where p.model_version = a.model_version
            ) as max_prediction_date
          from active a
          left join prediction_evaluation_daily e
            on e.model_version = a.model_version
           and e.entity_type = 'stock'
          where a.model_type = 'stock'
          group by a.model_version
        ) s
        order by model_type
      `,
    ),
    client.query(
      `
        select
          count(*)::integer as running_query_count,
          min(query_start) as started_at,
          max(extract(epoch from current_timestamp - query_start))::integer as elapsed_seconds
        from pg_stat_activity
        where datname = current_database()
          and pid <> pg_backend_pid()
          and (
            query ilike 'insert into prediction_evaluation_daily%'
            or query ilike 'delete from prediction_evaluation_daily%'
            or query ilike 'insert into sector_prediction_daily%'
            or query ilike 'delete from sector_prediction_daily%'
            or query ilike 'insert into stock_prediction_daily%'
            or query ilike 'delete from stock_prediction_daily%'
          )
      `,
    ),
    client.query(
      `
        select
          count(*)::integer as autovacuum_count,
          min(query_start) as started_at,
          max(extract(epoch from current_timestamp - query_start))::integer as elapsed_seconds
        from pg_stat_activity
        where datname = current_database()
          and pid <> pg_backend_pid()
          and query ilike 'autovacuum: VACUUM%prediction_evaluation_daily%'
      `,
    ),
  ]);

  const runningRow = runningResult.rows[0] ?? {};
  const autovacuumRow = autovacuumResult.rows[0] ?? {};
  const items: EvaluationBackfillStatus["items"] = progressResult.rows.map((row) => {
    const modelType = String(row.model_type) === "sector" ? "sector" : "stock";
    const evalMin = toDateText(row.eval_min);
    const evalMax = toDateText(row.eval_max);
    const maxPredictionDate = toDateText(row.max_prediction_date);
    const progressDays = daysBetweenInclusive(evalMin, evalMax);
    const totalDays = daysBetweenInclusive(evalMin, maxPredictionDate);

    return {
      modelType,
      modelVersion: String(row.model_version),
      evalCount: Number(row.eval_count ?? 0),
      evalMin,
      evalMax,
      maxPredictionDate,
      isComplete: Boolean(maxPredictionDate) && evalMax === maxPredictionDate,
      progressDays,
      totalDays,
    };
  });

  return {
    isRunning: Number(runningRow.running_query_count ?? 0) > 0,
    runningQueryCount: Number(runningRow.running_query_count ?? 0),
    startedAt: runningRow.started_at ? new Date(String(runningRow.started_at)).toISOString() : null,
    elapsedSeconds: toNumber(runningRow.elapsed_seconds),
    isAutovacuumRunning: Number(autovacuumRow.autovacuum_count ?? 0) > 0,
    autovacuumCount: Number(autovacuumRow.autovacuum_count ?? 0),
    autovacuumStartedAt: autovacuumRow.started_at ? new Date(String(autovacuumRow.started_at)).toISOString() : null,
    autovacuumElapsedSeconds: toNumber(autovacuumRow.elapsed_seconds),
    items: items.filter((item) =>
      item.modelVersion === activeSectorModelVersion || item.modelVersion === activeStockModelVersion,
    ),
  };
}

export async function getSemiconductorExternalStatus(): Promise<SemiconductorExternalStatus> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for semiconductor external status.");
  }

  const client = await getPool().connect();

  try {
    const [summaryResult, latestMacroResult, factorResult] = await Promise.all([
      client.query(`
        select
          count(*)::integer as factor_row_count,
          max(trade_date) as latest_trade_date
        from semiconductor_external_factor_daily
      `),
      client.query(`
        select
          trade_date,
          semiconductor_ai_capex_value,
          semiconductor_ai_capex_yoy,
          semiconductor_ai_capex_qoq,
          semiconductor_ai_capex_regime_score,
          semiconductor_tsmc_revenue_value,
          semiconductor_tsmc_revenue_mom,
          semiconductor_tsmc_revenue_yoy,
          semiconductor_foundry_cycle_score
        from macro_feature_daily
        where
          semiconductor_ai_capex_value is not null
          or semiconductor_tsmc_revenue_value is not null
        order by trade_date desc
        limit 1
      `),
      client.query(`
        with latest_factor as (
          select
            factor_key,
            factor_value,
            factor_unit,
            source_name,
            source_mode,
            trade_date,
            row_number() over (partition by factor_key order by trade_date desc, collected_at desc) as rn
          from semiconductor_external_factor_daily
        )
        select
          factor_key,
          factor_value,
          factor_unit,
          source_name,
          source_mode,
          trade_date
        from latest_factor
        where rn = 1
        order by factor_key
      `),
    ]);

    const summaryRow = summaryResult.rows[0] ?? {};
    const latestMacroRow = latestMacroResult.rows[0] ?? {};

    return {
      latestTradeDate: toDateText(summaryRow.latest_trade_date),
      factorRowCount: Number(summaryRow.factor_row_count ?? 0),
      aiCapexValue: toNumber(latestMacroRow.semiconductor_ai_capex_value),
      aiCapexYoy: toNumber(latestMacroRow.semiconductor_ai_capex_yoy),
      aiCapexQoq: toNumber(latestMacroRow.semiconductor_ai_capex_qoq),
      aiCapexRegimeScore: toNumber(latestMacroRow.semiconductor_ai_capex_regime_score),
      tsmcRevenueValue: toNumber(latestMacroRow.semiconductor_tsmc_revenue_value),
      tsmcRevenueMom: toNumber(latestMacroRow.semiconductor_tsmc_revenue_mom),
      tsmcRevenueYoy: toNumber(latestMacroRow.semiconductor_tsmc_revenue_yoy),
      foundryCycleScore: toNumber(latestMacroRow.semiconductor_foundry_cycle_score),
      latestFactors: factorResult.rows.map((row) => ({
        factorKey: String(row.factor_key),
        latestTradeDate: toDateText(row.trade_date),
        latestValue: toNumber(row.factor_value),
        factorUnit: row.factor_unit ? String(row.factor_unit) : null,
        sourceName: row.source_name ? String(row.source_name) : null,
        sourceMode: row.source_mode ? String(row.source_mode) : null,
      })),
    };
  } finally {
    client.release();
  }
}

export async function getMacroTrendDetail(): Promise<MacroTrendDetail> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for macro trend detail.");
  }

  const client = await getPool().connect();

  try {
    const result = await client.query(
      `
        select
          m.trade_date,
          m.kospi_close,
          m.kosdaq_close,
          f.usdkrw_close,
          f.usdkrw_return_1d,
          f.usdkrw_return_5d,
          f.wti_close,
          f.wti_return_5d,
          f.brent_close,
          f.brent_return_5d
        from macro_feature_daily f
        join market_daily_factors m
          on m.trade_date = f.trade_date
        where f.usdkrw_close is not null
           or f.wti_close is not null
           or f.brent_close is not null
        order by m.trade_date asc
      `,
    );

    const history = result.rows
      .map((row) => ({
        tradeDate: toDateText(row.trade_date),
        kospiClose: toNumber(row.kospi_close),
        kosdaqClose: toNumber(row.kosdaq_close),
        usdkrwClose: toNumber(row.usdkrw_close),
        usdkrwReturn1d: toNumber(row.usdkrw_return_1d),
        usdkrwReturn5d: toNumber(row.usdkrw_return_5d),
        wtiClose: toNumber(row.wti_close),
        wtiReturn5d: toNumber(row.wti_return_5d),
        brentClose: toNumber(row.brent_close),
        brentReturn5d: toNumber(row.brent_return_5d),
      }))
      .filter((row): row is NonNullable<typeof row> & { tradeDate: string } => Boolean(row.tradeDate));

    const latest = history.at(-1) ?? null;

    return {
      latestTradeDate: latest?.tradeDate ?? null,
      latestKospiClose: latest?.kospiClose ?? null,
      latestKosdaqClose: latest?.kosdaqClose ?? null,
      latestUsdkrwClose: latest?.usdkrwClose ?? null,
      latestUsdkrwReturn1d: latest?.usdkrwReturn1d ?? null,
      latestUsdkrwReturn5d: latest?.usdkrwReturn5d ?? null,
      latestWtiClose: latest?.wtiClose ?? null,
      latestWtiReturn5d: latest?.wtiReturn5d ?? null,
      latestBrentClose: latest?.brentClose ?? null,
      latestBrentReturn5d: latest?.brentReturn5d ?? null,
      history,
    };
  } finally {
    client.release();
  }
}

export async function getMarketFactorExplorer(): Promise<MarketFactorExplorer> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for market factor explorer.");
  }

  const client = await getPool().connect();
  try {
    const result = await client.query(`
      select
        f.trade_date,
        m.kospi_close,
        m.kosdaq_close,
        f.usdkrw_close,
        f.dxy_close,
        f.kr_3y_yield,
        f.kr_10y_yield,
        f.kr_base_rate,
        f.us_2y_yield,
        f.us_10y_yield,
        f.wti_close,
        f.brent_close,
        f.gold_close,
        f.copper_close,
        f.china_proxy_close,
        f.china_usdcny_close,
        f.scfi_close,
        f.vix_close,
        f.us_high_yield_spread,
        f.us_10y_breakeven_inflation,
        f.us_10y_real_yield,
        f.kr_credit_spread_aa_minus_3y,
        f.kr_cp_91d_rate,
        f.kr_export_yoy,
        f.kr_consumer_sentiment,
        f.kr_leading_index_cycle,
        f.kr_unemployment_rate,
        f.kr_manufacturing_bsi,
        f.us_fed_funds_rate,
        f.us_cpi_yoy,
        f.us_unemployment_rate,
        f.us_consumer_sentiment
      from macro_feature_daily f
      join market_daily_factors m on m.trade_date = f.trade_date
      order by f.trade_date asc
    `);

    const history = result.rows.map((row) => ({
      tradeDate: toDateText(row.trade_date) ?? "",
      kospiClose: toNumber(row.kospi_close),
      kosdaqClose: toNumber(row.kosdaq_close),
      usdkrwClose: toNumber(row.usdkrw_close),
      dxyClose: toNumber(row.dxy_close),
      kr3yYield: toNumber(row.kr_3y_yield),
      kr10yYield: toNumber(row.kr_10y_yield),
      krBaseRate: toNumber(row.kr_base_rate),
      us2yYield: toNumber(row.us_2y_yield),
      us10yYield: toNumber(row.us_10y_yield),
      wtiClose: toNumber(row.wti_close),
      brentClose: toNumber(row.brent_close),
      goldClose: toNumber(row.gold_close),
      copperClose: toNumber(row.copper_close),
      chinaProxyClose: toNumber(row.china_proxy_close),
      chinaUsdcnyClose: toNumber(row.china_usdcny_close),
      scfiClose: toNumber(row.scfi_close),
      vixClose: toNumber(row.vix_close),
      usHighYieldSpread: toNumber(row.us_high_yield_spread),
      usBreakevenInflation: toNumber(row.us_10y_breakeven_inflation),
      usRealYield: toNumber(row.us_10y_real_yield),
      krCreditSpread: toNumber(row.kr_credit_spread_aa_minus_3y),
      krCp91dRate: toNumber(row.kr_cp_91d_rate),
      krExportYoy: toNumber(row.kr_export_yoy),
      krConsumerSentiment: toNumber(row.kr_consumer_sentiment),
      krLeadingIndex: toNumber(row.kr_leading_index_cycle),
      krUnemploymentRate: toNumber(row.kr_unemployment_rate),
      krManufacturingBsi: toNumber(row.kr_manufacturing_bsi),
      usFedFundsRate: toNumber(row.us_fed_funds_rate),
      usCpiYoy: toNumber(row.us_cpi_yoy),
      usUnemploymentRate: toNumber(row.us_unemployment_rate),
      usConsumerSentiment: toNumber(row.us_consumer_sentiment),
    })).filter((row) => Boolean(row.tradeDate));

    return { latestTradeDate: history.at(-1)?.tradeDate ?? null, history };
  } finally {
    client.release();
  }
}

export async function getOperationsStatus(): Promise<OperationsStatus> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for operations status.");
  }

  const client = await getPool().connect();
  try {
    const [modelsResult, runsResult, sourceResult] = await Promise.all([
      client.query(`
        select
          model_version, model_type, trained_from, trained_to, created_at, metadata,
          case
            when model_type = 'sector' then (
              select max(prediction_date) from sector_prediction_daily p where p.model_version = model_registry.model_version
            )
            else (
              select max(prediction_date) from stock_prediction_daily p where p.model_version = model_registry.model_version
            )
          end as latest_prediction_date
        from model_registry
        where status = 'active'
        order by model_type, created_at desc
      `),
      client.query(`
        select
          r.run_id, r.mode, r.trade_date, r.started_at, r.finished_at, r.status, r.step_count, r.notes,
          coalesce(json_agg(json_build_object(
            'name', s.step_name, 'status', s.status, 'startedAt', s.started_at, 'finishedAt', s.finished_at, 'notes', s.notes
          ) order by s.step_order) filter (where s.step_name is not null), '[]'::json) as steps
        from batch_run_log r
        left join batch_step_log s on s.run_id = r.run_id
        group by r.run_id
        order by r.started_at desc
        limit 12
      `),
      client.query(`
        select * from (
          select 1 as sort_order, 'Stock prices' as label, max(trade_date) as latest_date, count(*)::integer as row_count from stock_daily_snapshot
          union all select 2, 'Macro features', max(trade_date), count(*)::integer from macro_feature_daily
          union all select 3, 'DART financials', max(disclosed_at::date), count(*)::integer from stock_financial_ratio_snapshot
          union all select 4, 'Foreign ownership', max(trade_date), count(*)::integer from stock_foreign_ownership_daily
          union all select 5, 'Short sale', max(trade_date), count(*)::integer from stock_short_sale_daily
          union all select 6, 'Theme components', max(query_date), count(*)::integer from theme_component_snapshot
        ) sources
        order by sort_order
      `),
    ]);

    const models = modelsResult.rows.map((row) => {
      const metadata = (row.metadata ?? {}) as Record<string, unknown>;
      const metrics = (metadata.metrics ?? {}) as Record<string, unknown>;
      return {
        modelVersion: String(row.model_version), modelType: String(row.model_type),
        trainedFrom: toDateText(row.trained_from), trainedTo: toDateText(row.trained_to),
        latestPredictionDate: toDateText(row.latest_prediction_date),
        createdAt: new Date(String(row.created_at)).toISOString(), algorithm: String(metadata.algorithm ?? "unknown"),
        featureCount: Array.isArray(metadata.featureNames) ? metadata.featureNames.length : 0,
        accuracy: toNumber(metrics.accuracy), auc: toNumber(metrics.auc),
        topBucketHitRatio: toNumber(metrics.topBucketHitRatio), topBucketAvgExcess: toNumber(metrics.topBucketAvgExcess),
        featureInfluences: toFeatureInfluences(metadata),
      };
    });

    return {
      models,
      runs: runsResult.rows.map((row) => ({
        runId: String(row.run_id), mode: String(row.mode), tradeDate: toDateText(row.trade_date),
        startedAt: row.started_at ? new Date(String(row.started_at)).toISOString() : null,
        finishedAt: row.finished_at ? new Date(String(row.finished_at)).toISOString() : null,
        status: String(row.status), stepCount: Number(row.step_count), notes: row.notes ? String(row.notes) : null,
        steps: Array.isArray(row.steps) ? row.steps.map((step) => ({
          name: String(step.name), status: String(step.status),
          startedAt: step.startedAt ? new Date(String(step.startedAt)).toISOString() : null,
          finishedAt: step.finishedAt ? new Date(String(step.finishedAt)).toISOString() : null,
          notes: step.notes ? String(step.notes) : null,
        })) : [],
      })),
      sources: sourceResult.rows.map((row) => ({ label: String(row.label), latestDate: toDateText(row.latest_date), rowCount: Number(row.row_count) })),
      modelExecutionEnabled: process.env.MODEL_OPERATION_EXECUTION_ENABLED === "true",
    };
  } finally {
    client.release();
  }
}

export async function getLatestMacroTradeDate(): Promise<string | null> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for monitoring.");
  }

  const client = await getPool().connect();
  try {
    const result = await client.query(`
      select trade_date
      from macro_feature_daily
      order by trade_date desc
      limit 1
    `);
    return toDateText(result.rows[0]?.trade_date);
  } finally {
    client.release();
  }
}

export async function getNewsIntelligenceBriefing(requestedDate?: string): Promise<NewsIntelligenceBriefing> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for news intelligence.");
  }

  const client = await getPool().connect();
  try {
    const availableDatesResult = await client.query(`
      select distinct topic_date
      from economic_news_topic
      where topic_date >= current_date - interval '3 years'
      order by topic_date desc
    `);
    const availableDates = availableDatesResult.rows.map((row) => toDateText(row.topic_date)).filter((value): value is string => Boolean(value));
    const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(requestedDate ?? "")) && availableDates.includes(String(requestedDate))
      ? String(requestedDate)
      : (availableDates[0] ?? null);
    if (!selectedDate) {
      return { enabled: process.env.NEWS_INTELLIGENCE_ENABLED === "true", selectedDate: null, availableDates: [], topics: [], predictedStocks: [], watchlistStocks: [] };
    }

    const [topicsResult, relationResult] = await Promise.all([
      client.query(`
        select
          t.topic_id, t.topic_date, t.title, t.summary, t.title_ko, t.summary_ko, t.event_stage, t.source_count, t.confidence,
          coalesce((
            select json_agg(json_build_object('sourceName', a.source_name, 'sourceUrl', a.source_url) order by a.published_at desc nulls last)
            from economic_news_topic_article ta
            join economic_news_article a on a.article_id = ta.article_id
            where ta.topic_id = t.topic_id
          ), '[]'::json) as source_links,
          coalesce(json_agg(json_build_object(
            'factorKey', i.factor_key, 'direction', i.direction, 'expectedStartDays', i.expected_start_days,
            'expectedPeakDays', i.expected_peak_days, 'expectedDurationDays', i.expected_duration_days,
            'triggerCondition', i.trigger_condition, 'rationale', i.rationale, 'confidence', i.confidence
          ) order by i.confidence desc nulls last) filter (where i.factor_key is not null), '[]'::json) as impacts
        from economic_news_topic t
        left join economic_news_factor_impact i on i.topic_id = t.topic_id
        where t.topic_date = $1::date
        group by t.topic_id
        order by t.topic_date desc, t.created_at desc, t.confidence desc nulls last
        limit 50
      `, [selectedDate]),
      client.query(`
        with latest_prediction as (
          select model_version, max(prediction_date) as prediction_date
          from stock_prediction_daily
          where model_version = (
            select model_version from model_registry where model_type = 'stock' and status = 'active' order by created_at desc limit 1
          )
          group by model_version
        )
        select
          a.topic_id, t.title as topic_title, a.ticker, m.name_kr, a.attention_type, a.relevance_score, a.impact_direction, a.impact_strength, a.rationale,
          p.rank as prediction_rank, p.probability as prediction_probability
        from economic_news_stock_attention a
        join economic_news_topic t on t.topic_id = a.topic_id
        join stock_master m on m.ticker = a.ticker
        left join latest_prediction lp on true
        left join stock_prediction_daily p
          on p.model_version = lp.model_version
         and p.prediction_date = lp.prediction_date
         and p.ticker = a.ticker
        where t.topic_date = $1::date
          and a.impact_strength is not null
        order by t.topic_date desc, t.created_at desc, (a.impact_strength is not null) desc,
                 a.impact_strength desc nulls last, a.relevance_score desc nulls last
        limit 80
      `, [selectedDate]),
    ]);

    const relations = relationResult.rows.map((row) => ({
      topicId: Number(row.topic_id), topicTitle: String(row.topic_title), ticker: String(row.ticker), name: String(row.name_kr),
      attentionType: String(row.attention_type), relevanceScore: toNumber(row.relevance_score), impactDirection: String(row.impact_direction ?? "neutral"), impactStrength: toNumber(row.impact_strength), rationale: String(row.rationale),
      predictionRank: row.prediction_rank === null ? null : Number(row.prediction_rank), predictionProbability: toNumber(row.prediction_probability),
    }));

    return {
      enabled: process.env.NEWS_INTELLIGENCE_ENABLED === "true",
      selectedDate,
      availableDates,
      topics: topicsResult.rows.map((row) => ({
        topicId: Number(row.topic_id), topicDate: toDateText(row.topic_date), title: String(row.title), summary: String(row.summary), titleKo: row.title_ko ? String(row.title_ko) : null, summaryKo: row.summary_ko ? String(row.summary_ko) : null,
        eventStage: String(row.event_stage), sourceCount: Number(row.source_count), confidence: toNumber(row.confidence),
        sourceLinks: Array.isArray(row.source_links) ? row.source_links.map((link) => ({ sourceName: String(link.sourceName), sourceUrl: String(link.sourceUrl) })) : [],
        impacts: Array.isArray(row.impacts) ? row.impacts.map((impact) => ({
          factorKey: String(impact.factorKey), direction: String(impact.direction), expectedStartDays: Number(impact.expectedStartDays ?? 0),
          expectedPeakDays: impact.expectedPeakDays === null ? null : Number(impact.expectedPeakDays),
          expectedDurationDays: impact.expectedDurationDays === null ? null : Number(impact.expectedDurationDays),
          triggerCondition: impact.triggerCondition ? String(impact.triggerCondition) : null, rationale: String(impact.rationale), confidence: toNumber(impact.confidence),
        })) : [],
      })),
      predictedStocks: relations.filter((row) => row.attentionType === "prediction_support"),
      watchlistStocks: relations.filter((row) => row.attentionType === "watchlist"),
    };
  } finally {
    client.release();
  }
}

export async function getMonitoringOverview(requestedSectorCode: string | null = null): Promise<MonitoringOverview> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for monitoring.");
  }

  const client = await getPool().connect();

  try {
    const [statusResult, modelResult, adjustmentResult, semiconductorExternalStatus] = await Promise.all([
      client.query(`
        select
          (select max(trade_date) from stock_daily_snapshot) as latest_stock_trade_date,
          (select max(trade_date) from market_daily_factors) as latest_market_trade_date,
          (select count(*)::integer from stock_master) as stock_master_count,
          (select count(*)::integer from stock_industry_classification where is_current = 1) as classified_count,
          (
            select count(*)::integer
            from stock_master m
            left join stock_industry_classification c
              on c.ticker = m.ticker
             and c.is_current = 1
            where c.ticker is null
          ) as missing_classification_count,
          (
            select max(created_at)
            from (
              select created_at from stock_prediction_daily
              union all
              select created_at from sector_prediction_daily
            ) predictions
          ) as latest_prediction_run_at
      `),
      client.query(`
        select
          model_version, model_type, trained_from, trained_to, created_at, metadata,
          case
            when model_type = 'sector' then (
              select max(prediction_date)
              from sector_prediction_daily p
              where p.model_version = model_registry.model_version
            )
            else (
              select max(prediction_date)
              from stock_prediction_daily p
              where p.model_version = model_registry.model_version
            )
          end as latest_prediction_date
        from model_registry
        where status = 'active'
        order by model_type, created_at desc
      `),
      queryLatestAdjustments(client),
      getSemiconductorExternalStatus(),
    ]);

    const statusRow = statusResult.rows[0] ?? {};
    const activeModels = modelResult.rows.map((row) => {
      const metadata = (row.metadata ?? {}) as Record<string, unknown>;
      const metrics = (metadata.metrics ?? {}) as Record<string, unknown>;
      return {
        modelVersion: String(row.model_version),
        modelType: String(row.model_type),
        trainedFrom: toDateText(row.trained_from),
        trainedTo: toDateText(row.trained_to),
        latestPredictionDate: toDateText(row.latest_prediction_date),
        createdAt: new Date(String(row.created_at)).toISOString(),
        algorithm: String(metadata.algorithm ?? "unknown"),
        featureCount: Array.isArray(metadata.featureNames) ? metadata.featureNames.length : 0,
        accuracy: toNumber(metrics.accuracy),
        auc: toNumber(metrics.auc),
        topBucketHitRatio: toNumber(metrics.topBucketHitRatio),
        topBucketAvgExcess: toNumber(metrics.topBucketAvgExcess),
        featureInfluences: toFeatureInfluences(metadata),
      };
    });

    const activeSectorModelVersion = activeModels.find((entry) => entry.modelType === "sector")?.modelVersion ?? null;
    const activeStockModelVersion = activeModels.find((entry) => entry.modelType === "stock")?.modelVersion ?? null;
    const activeStockOneDayModelVersion = activeModels.find((entry) => entry.modelType === "stock_1d")?.modelVersion ?? null;
    const currentPolicies = getCurrentPolicies();
    const credentialReminder = getKiwoomCredentialReminderStatus();
    const evaluationBackfillStatus = await getEvaluationBackfillStatus(client, activeModels);
    const [macroSummaryResult, macroLatestResult] = await Promise.all([
      client.query(`
        select
          count(*)::integer as indicator_rows,
          count(distinct indicator_key)::integer as distinct_indicators,
          (select count(*)::integer from macro_event_calendar) as event_rows
        from macro_indicator_daily
      `),
      client.query(`
        select
          trade_date,
          macro_risk_regime,
          macro_liquidity_regime,
          usdkrw_return_1d,
          dxy_return_5d,
          kr_term_spread_10y_3y,
          us_term_spread_10y_2y,
          wti_return_5d,
          gold_return_5d,
          copper_return_5d,
          china_proxy_return_1d,
          china_proxy_return_5d,
          scfi_close,
          scfi_return_5d,
          scfi_observed_date,
          sox_return_1d,
          vix_close,
          vix_return_1d
        from macro_feature_daily
        order by trade_date desc
        limit 1
      `),
    ]);

    const latestPredictionResult = await client.query(
      `
        select max(prediction_date) as latest_prediction_date
        from (
          select prediction_date from sector_prediction_daily where ($1::varchar is null or model_version = $1)
          union all
          select prediction_date from stock_prediction_daily where ($2::varchar is null or model_version = $2)
        ) prediction_dates
      `,
      [activeSectorModelVersion, activeStockModelVersion],
    );

    const sectorResult = activeSectorModelVersion
      ? await client.query(
        `
          with latest as (
            select max(prediction_date) as prediction_date
            from sector_prediction_daily
            where model_version = $1
          ),
          previous_prediction_date as (
            select max(prediction_date) as prediction_date
            from sector_prediction_daily
            where model_version = $1
              and prediction_date < (select prediction_date from latest)
          ),
          latest_actual as (
            select max(trade_date) as trade_date
            from sector_daily_snapshot
          ),
          current_actual_rank as (
            select
              s.sector_code,
              s.trade_date,
              row_number() over (
                order by s.sector_return_1d desc nulls last, s.sector_name, s.sector_code
              ) as current_rank
            from sector_daily_snapshot s
            join latest_actual la on la.trade_date = s.trade_date
          ),
          previous as (
            select
              sector_code,
              rank
            from sector_prediction_daily
            where model_version = $1
              and prediction_date = (select prediction_date from previous_prediction_date)
          ),
          latest_stock_prediction_date as (
            select max(prediction_date) as prediction_date
            from stock_prediction_daily
            where model_version = $2
          ),
          latest_predicted_stock_counts as (
            select
              p.sector_code,
              count(*)::integer as predicted_stock_count
            from stock_prediction_daily p
            join latest_stock_prediction_date lp on lp.prediction_date = p.prediction_date
            where p.model_version = $2
            group by p.sector_code
          ),
          latest_actual_stocks as (
            select
              s.market,
              c.sector_name,
              string_agg(distinct coalesce(m.name_kr, s.name_kr), ' ' order by coalesce(m.name_kr, s.name_kr)) as stock_names,
              string_agg(distinct s.ticker, ' ' order by s.ticker) as tickers
            from stock_daily_snapshot s
            join (
              select max(trade_date) as trade_date
              from stock_daily_snapshot
            ) ls on ls.trade_date = s.trade_date
            join stock_industry_classification c
              on c.ticker = s.ticker
             and c.is_current = 1
            left join stock_master m on m.ticker = s.ticker
            group by s.market, c.sector_name
          )
          select
            p.prediction_date,
            p.sector_code,
            p.sector_name,
            p.probability,
            p.rank,
            p.model_version,
            prev.rank as previous_rank,
            car.current_rank,
            car.trade_date as current_rank_trade_date,
            lpsc.predicted_stock_count,
            concat_ws(' ', p.sector_code, p.sector_name, las.stock_names, las.tickers) as search_keywords
          from sector_prediction_daily p
          join latest l on l.prediction_date = p.prediction_date
          left join current_actual_rank car on car.sector_code = p.sector_code
          left join latest_predicted_stock_counts lpsc on lpsc.sector_code = p.sector_code
          left join latest_actual_stocks las
            on las.sector_name = p.sector_name
           and las.market = case when p.sector_code like 'P\\_%' escape '\\' then 'KOSPI' else 'KOSDAQ' end
          left join previous prev
            on prev.sector_code = p.sector_code
          where p.model_version = $1
          order by p.rank
        `,
        [activeSectorModelVersion, activeStockModelVersion],
      )
      : { rows: [] };

    const currentSectorResult = await client.query(
      `
        with latest_actual as (
          select max(trade_date) as trade_date
          from sector_daily_snapshot
        ),
        latest_actual_stocks as (
          select
            s.market,
            c.sector_name,
            count(*)::integer as stock_count,
            string_agg(distinct coalesce(m.name_kr, s.name_kr), ' ' order by coalesce(m.name_kr, s.name_kr)) as stock_names,
            string_agg(distinct s.ticker, ' ' order by s.ticker) as tickers
          from stock_daily_snapshot s
          join latest_actual la on la.trade_date = s.trade_date
          join stock_industry_classification c
            on c.ticker = s.ticker
           and c.is_current = 1
          left join stock_master m on m.ticker = s.ticker
          group by s.market, c.sector_name
        )
        select
          s.trade_date,
          s.sector_code,
          s.sector_name,
          s.market,
          s.sector_return_1d,
          las.stock_count,
          concat_ws(' ', s.sector_code, s.sector_name, las.stock_names, las.tickers) as search_keywords,
          row_number() over (
            order by s.sector_return_1d desc nulls last, s.sector_name, s.sector_code
          ) as current_rank
        from sector_daily_snapshot s
        join latest_actual la on la.trade_date = s.trade_date
        left join latest_actual_stocks las
          on las.market = s.market
         and las.sector_name = s.sector_name
        order by current_rank
      `,
    );

    const topSectors = sectorResult.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      sectorCode: String(row.sector_code),
      sectorName: String(row.sector_name),
      probability: Number(row.probability),
      rank: Number(row.rank),
      predictedStockCount: Number(row.predicted_stock_count ?? 0),
      currentRank: row.current_rank === null ? null : Number(row.current_rank),
      currentRankTradeDate: toDateText(row.current_rank_trade_date),
      previousRank: row.previous_rank === null ? null : Number(row.previous_rank),
      modelVersion: String(row.model_version),
      searchKeywords: String(row.search_keywords ?? ""),
    }));

    const currentSectors = currentSectorResult.rows.map((row) => ({
      tradeDate: toDateText(row.trade_date),
      sectorCode: String(row.sector_code),
      sectorName: String(row.sector_name),
      market: row.market ? String(row.market) : null,
      currentRank: Number(row.current_rank),
      currentStockCount: Number(row.stock_count ?? 0),
      sectorReturn1d: toNumber(row.sector_return_1d),
      searchKeywords: String(row.search_keywords ?? ""),
    }));

    const effectiveSelectedSectorCode = requestedSectorCode && topSectors.some((row) => row.sectorCode === requestedSectorCode)
      ? requestedSectorCode
      : null;
    const effectiveSelectedSectorName = effectiveSelectedSectorCode
      ? topSectors.find((row) => row.sectorCode === effectiveSelectedSectorCode)?.sectorName ?? null
      : null;

    const stockResult = activeStockModelVersion
      ? await client.query(
        `
          with latest as (
            select max(prediction_date) as prediction_date
            from stock_prediction_daily
            where model_version = $1
          ),
          previous_prediction_date as (
            select max(prediction_date) as prediction_date
            from stock_prediction_daily
            where model_version = $1
              and prediction_date < (select prediction_date from latest)
          ),
          previous as (
            select
              ticker,
              rank
            from stock_prediction_daily
            where model_version = $1
              and prediction_date = (select prediction_date from previous_prediction_date)
          )
          select
            p.prediction_date,
            p.ticker,
            m.name_kr,
            m.kiwoom_up_name,
            nim.industry_name as naver_industry_name,
            p.sector_name,
            p.probability,
            p.rank,
            p.strategy_type,
            p.strategy_rank,
            p.strategy_reason,
            p.model_version,
            p.pre_filter_status,
            p.financial_judgement,
            p.financial_risk_score,
            coalesce(p.financial_reason_summary, ${STOCK_FINANCIAL_REASON_FALLBACK_SQL}) as financial_reason_summary,
            f.trait_semiconductor_flag,
            f.trait_china_sensitive_flag,
            f.trait_industrial_flag,
            f.trait_chemical_material_flag,
            f.trait_financial_flag,
            f.trait_biotech_flag,
            f.trait_auto_transport_flag,
            f.trait_content_platform_flag,
            f.trait_defensive_flag,
            f.trait_theme_ai_flag,
            f.trait_theme_secondary_battery_flag,
            f.trait_theme_defense_flag,
            prev.rank as previous_rank
          from stock_prediction_daily p
          join latest l on l.prediction_date = p.prediction_date
          join stock_master m on m.ticker = p.ticker
          left join stock_naver_industry_membership nim
            on nim.ticker = p.ticker
           and nim.collected_at = (select max(collected_at) from stock_naver_industry_membership)
          left join stock_feature_daily f
            on f.trade_date = p.prediction_date
           and f.ticker = p.ticker
          left join stock_financial_asof_daily fa
            on fa.trade_date = p.prediction_date
           and fa.ticker = p.ticker
          left join stock_prediction_daily p1
            on p1.prediction_date = p.prediction_date
           and p1.ticker = p.ticker
           and p1.model_version = $2
          left join previous prev
            on prev.ticker = p.ticker
          where p.model_version = $1
          order by p.rank
        `,
        [activeStockModelVersion, activeStockOneDayModelVersion],
      )
      : { rows: [] };

    const performanceResult = await client.query(
      `
        with selected_predictions as (
          select
            prediction_date,
            'sector'::varchar as entity_type,
            sector_code as entity_key,
            model_version
          from sector_prediction_daily
          where model_version = $1
            and rank <= 5
          union all
          select
            prediction_date,
            'stock'::varchar as entity_type,
            ticker as entity_key,
            model_version
          from stock_prediction_daily
          where model_version = $2
            and rank <= 20
        ),
        ranked_eval as (
          select
            e.prediction_date,
            e.entity_type,
            e.model_version,
            count(*) filter (where hit_flag = 1)::integer as hit_count,
            count(*)::integer as total_count,
            avg(actual_return_5d) as avg_excess_return,
            avg(predicted_probability) as avg_probability
          from prediction_evaluation_daily e
          join selected_predictions sp
            on sp.prediction_date = e.prediction_date
           and sp.entity_type = e.entity_type
           and sp.entity_key = e.entity_key
           and sp.model_version = e.model_version
          group by e.prediction_date, e.entity_type, e.model_version
        ), cumulative as (
          select r.*,
            sum(r.hit_count) over (partition by r.entity_type, r.model_version) as cumulative_hit_count,
            sum(r.total_count) over (partition by r.entity_type, r.model_version) as cumulative_total_count,
            count(*) over (partition by r.entity_type, r.model_version) as evaluated_days,
            exp(sum(ln(greatest(0.0001, 1 + coalesce(r.avg_excess_return, 0)))) over (partition by r.entity_type, r.model_version)) - 1 as cumulative_strategy_return
          from ranked_eval r
        )
        select *, case when cumulative_total_count > 0 then cumulative_hit_count::numeric / cumulative_total_count else 0 end as cumulative_hit_ratio
        from cumulative
        order by prediction_date desc, entity_type
        limit 20
      `,
      [activeSectorModelVersion, activeStockModelVersion],
    );

    const predictionHistoryResult = await client.query(
      `
        with recent_dates as (
          select prediction_date
          from (
            select p.prediction_date
            from sector_prediction_daily p
            join model_registry m on m.model_version = p.model_version
            where m.model_type = 'sector'
              and p.rank <= 5
              and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
            union
            select p.prediction_date
            from stock_prediction_daily p
            join model_registry m on m.model_version = p.model_version
            where m.model_type in ('stock', 'stock_1d')
              and p.rank <= 20
              and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
          ) candidates
          group by prediction_date
          order by prediction_date desc
          limit 30
        ),
        sector_history as (
          select
            p.prediction_date,
            'sector'::varchar as entity_type,
            p.sector_code as entity_key,
            p.sector_name as display_name,
            p.sector_name,
            p.model_version,
            m.created_at as model_created_at,
            p.rank as predicted_rank,
            p.probability as predicted_probability,
            p.expected_return,
            5::integer as horizon_days
          from sector_prediction_daily p
          join model_registry m on m.model_version = p.model_version
          join recent_dates d on d.prediction_date = p.prediction_date
          where m.model_type = 'sector'
            and p.rank <= 5
            and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
        ),
        stock_history as (
          select
            p.prediction_date,
            'stock'::varchar as entity_type,
            p.ticker as entity_key,
            coalesce(m.name_kr, p.ticker) as display_name,
            p.sector_name,
            p.model_version,
            mr.created_at as model_created_at,
            p.rank as predicted_rank,
            p.probability as predicted_probability,
            p.expected_return,
            5::integer as horizon_days
          from stock_prediction_daily p
          left join stock_master m on m.ticker = p.ticker
          join model_registry mr on mr.model_version = p.model_version
          join recent_dates d on d.prediction_date = p.prediction_date
          where mr.model_type = 'stock'
            and p.rank <= 20
            and p.prediction_date >= coalesce(mr.trained_to, p.prediction_date)
        ),
        stock_one_day_history as (
          select
            p.prediction_date,
            'stock_1d'::varchar as entity_type,
            p.ticker as entity_key,
            coalesce(m.name_kr, p.ticker) as display_name,
            p.sector_name,
            p.model_version,
            mr.created_at as model_created_at,
            p.rank as predicted_rank,
            p.probability as predicted_probability,
            p.expected_return,
            1::integer as horizon_days
          from stock_prediction_daily p
          left join stock_master m on m.ticker = p.ticker
          join model_registry mr on mr.model_version = p.model_version
          join recent_dates d on d.prediction_date = p.prediction_date
          where mr.model_type = 'stock_1d'
            and p.rank <= 20
            and p.prediction_date >= coalesce(mr.trained_to, p.prediction_date)
        ),
        combined as (
          select * from sector_history
          union all
          select * from stock_history
          union all
          select * from stock_one_day_history
        ),
        deduplicated as (
          select
            *,
            row_number() over (
              partition by prediction_date, entity_type, entity_key
              order by model_created_at desc, model_version desc
            ) as model_rank
          from combined
        )
        select
          c.prediction_date,
          c.entity_type,
          c.entity_key,
          c.display_name,
          c.sector_name,
          c.model_version,
          c.predicted_rank,
          c.predicted_probability,
          c.expected_return,
          c.horizon_days,
          case when c.horizon_days = 1 then e.actual_return_1d else e.actual_return_5d end as actual_return,
          e.hit_flag
        from deduplicated c
        left join prediction_evaluation_daily e
          on e.prediction_date = c.prediction_date
         and e.entity_type = c.entity_type
         and e.entity_key = c.entity_key
         and e.model_version = c.model_version
        where c.model_rank = 1
        order by c.prediction_date desc, c.entity_type, c.predicted_rank
        limit 60
      `,
      [],
    );

    const predictionHistory: PredictionHistoryRow[] = predictionHistoryResult.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      entityType: String(row.entity_type) === "sector" ? "sector" : String(row.entity_type) === "stock_1d" ? "stock_1d" : "stock",
      horizonDays: Number(row.horizon_days) === 1 ? 1 : 5,
      entityKey: String(row.entity_key),
      displayName: String(row.display_name),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      modelVersion: String(row.model_version),
      predictedRank: Number(row.predicted_rank),
      predictedProbability: Number(row.predicted_probability),
      expectedReturn: toNumber(row.expected_return),
      actualReturn: toNumber(row.actual_return),
      hitFlag: row.hit_flag === null ? null : Number(row.hit_flag),
      evaluated: row.hit_flag !== null,
    }));

    const allTopStocks = stockResult.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      ticker: String(row.ticker),
      name: String(row.name_kr),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      industryName: row.naver_industry_name ? String(row.naver_industry_name) : null,
      probability: Number(row.probability),
      oneDayProbability: toNumber(row.one_day_probability),
      oneDayRank: row.one_day_rank === null ? null : Number(row.one_day_rank),
      rank: Number(row.rank),
      strategyType: row.strategy_type ? String(row.strategy_type) : null,
      strategyRank: row.strategy_rank === null ? null : Number(row.strategy_rank),
      strategyReason: row.strategy_reason ? String(row.strategy_reason) : null,
      previousRank: row.previous_rank === null ? null : Number(row.previous_rank),
      modelVersion: String(row.model_version),
      preFilterStatus: row.pre_filter_status ? String(row.pre_filter_status) : null,
      financialJudgement: row.financial_judgement ? String(row.financial_judgement) : null,
      financialRiskScore: toNumber(row.financial_risk_score),
      financialReasonSummary: row.financial_reason_summary ? String(row.financial_reason_summary) : null,
      badges: buildTopStockBadges(row),
    }));

    const trendStocks = allTopStocks
      .filter((row) => row.strategyType === "trend")
      .sort((left, right) => (left.strategyRank ?? Number.MAX_SAFE_INTEGER) - (right.strategyRank ?? Number.MAX_SAFE_INTEGER))
      .slice(0, 10);
    const reboundStocks = allTopStocks
      .filter((row) => row.strategyType === "rebound")
      .sort((left, right) => (left.strategyRank ?? Number.MAX_SAFE_INTEGER) - (right.strategyRank ?? Number.MAX_SAFE_INTEGER))
      .slice(0, 10);
    const neutralStocks = allTopStocks
      .filter((row) => !row.strategyType || row.strategyType === "neutral")
      .sort((left, right) => (left.strategyRank ?? Number.MAX_SAFE_INTEGER) - (right.strategyRank ?? Number.MAX_SAFE_INTEGER))
      .slice(0, 5);
    const stockStrategyCounts = {
      trend: allTopStocks.filter((row) => row.strategyType === "trend").length,
      rebound: allTopStocks.filter((row) => row.strategyType === "rebound").length,
      neutral: allTopStocks.filter((row) => !row.strategyType || row.strategyType === "neutral").length,
    };
    const macroSummaryRow = macroSummaryResult.rows[0] ?? {};
    const macroLatestRow = macroLatestResult.rows[0] ?? {};
    const macroLatestTradeDate = toDateText(macroLatestRow.trade_date);
    const scfiObservedDate = toDateText(macroLatestRow.scfi_observed_date);

    return {
      dataStatus: {
        latestStockTradeDate: toDateText(statusRow.latest_stock_trade_date),
        latestMarketTradeDate: toDateText(statusRow.latest_market_trade_date),
        stockMasterCount: Number(statusRow.stock_master_count ?? 0),
        classifiedCount: Number(statusRow.classified_count ?? 0),
        missingClassificationCount: Number(statusRow.missing_classification_count ?? 0),
        latestPredictionRunAt: statusRow.latest_prediction_run_at ? new Date(String(statusRow.latest_prediction_run_at)).toISOString() : null,
      },
      activeModels,
      latestPredictionDate: toDateText(latestPredictionResult.rows[0]?.latest_prediction_date),
      latestCurrentSectorTradeDate: currentSectors[0]?.tradeDate ?? null,
      selectedSectorCode: effectiveSelectedSectorCode,
      selectedSectorName: effectiveSelectedSectorName,
      currentSectors,
      topSectors,
      topStocks: allTopStocks,
      trendStocks,
      reboundStocks,
      neutralStocks,
      stockStrategyCounts,
      performance: performanceResult.rows.map((row) => ({
        predictionDate: toDateText(row.prediction_date),
        entityType: String(row.entity_type),
        modelVersion: String(row.model_version),
        hitCount: Number(row.hit_count ?? 0),
        totalCount: Number(row.total_count ?? 0),
        hitRatio: Number(row.total_count ?? 0) > 0 ? Number(row.hit_count ?? 0) / Number(row.total_count) : 0,
        avgExcessReturn: toNumber(row.avg_excess_return),
        avgProbability: toNumber(row.avg_probability),
        cumulativeHitRatio: Number(row.cumulative_hit_ratio ?? 0),
        cumulativeStrategyReturn: toNumber(row.cumulative_strategy_return),
        evaluatedDays: Number(row.evaluated_days ?? 0),
      })),
      predictionHistory,
      currentPolicies,
      latestAdjustments: adjustmentResult.rows.map((row) => ({
        adjustmentId: String(row.adjustment_id),
        adjustmentScope: String(row.adjustment_scope),
        policyKey: String(row.policy_key),
        previousValue: row.previous_value ? String(row.previous_value) : null,
        newValue: row.new_value ? String(row.new_value) : null,
        reason: String(row.reason),
        appliedBy: String(row.applied_by),
        appliedAt: new Date(String(row.applied_at)).toISOString(),
      })),
      macroStatus: {
        latestTradeDate: macroLatestTradeDate,
        indicatorRows: Number(macroSummaryRow.indicator_rows ?? 0),
        distinctIndicators: Number(macroSummaryRow.distinct_indicators ?? 0),
        eventRows: Number(macroSummaryRow.event_rows ?? 0),
        riskRegime: macroLatestRow.macro_risk_regime ? String(macroLatestRow.macro_risk_regime) : null,
        liquidityRegime: macroLatestRow.macro_liquidity_regime ? String(macroLatestRow.macro_liquidity_regime) : null,
        usdkrwReturn1d: toNumber(macroLatestRow.usdkrw_return_1d),
        dxyReturn5d: toNumber(macroLatestRow.dxy_return_5d),
        krTermSpread: toNumber(macroLatestRow.kr_term_spread_10y_3y),
        usTermSpread: toNumber(macroLatestRow.us_term_spread_10y_2y),
        wtiReturn5d: toNumber(macroLatestRow.wti_return_5d),
        goldReturn5d: toNumber(macroLatestRow.gold_return_5d),
        copperReturn5d: toNumber(macroLatestRow.copper_return_5d),
        chinaProxyReturn1d: toNumber(macroLatestRow.china_proxy_return_1d),
        chinaProxyReturn5d: toNumber(macroLatestRow.china_proxy_return_5d),
        scfiClose: toNumber(macroLatestRow.scfi_close),
        scfiReturn5d: toNumber(macroLatestRow.scfi_return_5d),
        scfiObservedDate,
        scfiLagDays:
          macroLatestTradeDate && scfiObservedDate
            ? daysBetweenInclusive(scfiObservedDate, macroLatestTradeDate) === null
              ? null
              : Number(daysBetweenInclusive(scfiObservedDate, macroLatestTradeDate)) - 1
            : null,
        soxReturn1d: toNumber(macroLatestRow.sox_return_1d),
        vixClose: toNumber(macroLatestRow.vix_close),
        vixReturn1d: toNumber(macroLatestRow.vix_return_1d),
      },
      semiconductorExternalStatus,
      credentialReminder,
      evaluationBackfillStatus,
    };
  } finally {
    client.release();
  }
}

export async function getSectorDetail(sectorCode: string): Promise<SectorDetail | null> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for sector detail.");
  }

  const client = await getPool().connect();

  try {
    const activeSectorModelResult = await client.query(
      `
        select model_version
        from model_registry
        where model_type = 'sector'
          and status = 'active'
        order by created_at desc
        limit 1
      `,
    );

    const activeSectorModelVersion = activeSectorModelResult.rows[0]?.model_version
      ? String(activeSectorModelResult.rows[0].model_version)
      : null;

    const sectorMetaResult = await client.query(
      `
        select sector_code, sector_name, market
        from sector_daily_snapshot
        where sector_code = $1
        order by trade_date desc
        limit 1
      `,
      [sectorCode],
    );

    const sectorMeta = sectorMetaResult.rows[0];
    if (!sectorMeta) {
      return null;
    }

    const [historyResult, latestPredictionResult, latestEvaluatedResult] = await Promise.all([
      client.query(
        `
          select
            s.trade_date,
            s.sector_return_1d,
            p.probability as prediction_probability
          from sector_daily_snapshot s
          left join sector_prediction_daily p
            on p.prediction_date = s.trade_date
           and p.sector_code = s.sector_code
           and ($2::varchar is null or p.model_version = $2)
          where s.sector_code = $1
          order by s.trade_date
        `,
        [sectorCode, activeSectorModelVersion],
      ),
      client.query(
        `
          select prediction_date, probability, rank
          from sector_prediction_daily
          where sector_code = $1
            and ($2::varchar is null or model_version = $2)
          order by prediction_date desc
          limit 1
        `,
        [sectorCode, activeSectorModelVersion],
      ),
      client.query(
        `
          select
            prediction_date,
            predicted_probability,
            actual_return_5d as actual_excess_return_5d
          from prediction_evaluation_daily
          where entity_type = 'sector'
            and entity_key = $1
            and ($2::varchar is null or model_version = $2)
          order by prediction_date desc
          limit 1
        `,
        [sectorCode, activeSectorModelVersion],
      ),
    ]);

    let cumulativeIndex = 100;
    const history = historyResult.rows.map((row) => {
      const dailyReturn = toNumber(row.sector_return_1d);
      if (dailyReturn !== null) {
        cumulativeIndex *= 1 + dailyReturn;
      }

      return {
        tradeDate: toDateText(row.trade_date) ?? "",
        cumulativeIndex,
        sectorReturn1d: dailyReturn,
        predictionProbability: toNumber(row.prediction_probability),
      };
    });

    const latestEvaluatedPredictionDate = toDateText(latestEvaluatedResult.rows[0]?.prediction_date);
    const predictionWindowDates = latestEvaluatedPredictionDate
      ? history
          .filter((row) => row.tradeDate >= latestEvaluatedPredictionDate)
          .slice(0, 6)
          .map((row) => row.tradeDate)
      : [];

    return {
      sectorCode: String(sectorMeta.sector_code),
      sectorName: String(sectorMeta.sector_name),
      market: sectorMeta.market ? String(sectorMeta.market) : null,
      activeSectorModelVersion,
      latestPredictionDate: toDateText(latestPredictionResult.rows[0]?.prediction_date),
      latestPredictionProbability: toNumber(latestPredictionResult.rows[0]?.probability),
      latestPredictionRank: toNumber(latestPredictionResult.rows[0]?.rank),
      latestEvaluatedPredictionDate,
      latestEvaluatedProbability: toNumber(latestEvaluatedResult.rows[0]?.predicted_probability),
      latestEvaluatedExcessReturn: toNumber(latestEvaluatedResult.rows[0]?.actual_excess_return_5d),
      history,
      predictionWindowDates,
    };
  } finally {
    client.release();
  }
}

export async function getCurrentSectorStocks(sectorCode: string): Promise<CurrentSectorStockRow[]> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for current sector stocks.");
  }

  const client = await getPool().connect();

  try {
    const result = await client.query(
      `
        with target_sector as (
          select sector_name, market
          from sector_daily_snapshot
          where sector_code = $1
          order by trade_date desc
          limit 1
        ),
        latest_stock as (
          select max(trade_date) as trade_date
          from stock_daily_snapshot
        )
        select
          s.trade_date,
          s.ticker,
          coalesce(m.name_kr, s.name_kr) as name_kr,
          s.market,
          s.close_price,
          s.change_rate,
          s.trading_value,
          s.market_cap
        from stock_daily_snapshot s
        join latest_stock ls on ls.trade_date = s.trade_date
        join target_sector ts on ts.market = s.market
        join stock_industry_classification c
          on c.ticker = s.ticker
         and c.is_current = 1
         and c.sector_name = ts.sector_name
        left join stock_master m on m.ticker = s.ticker
        order by s.market_cap desc nulls last, s.trading_value desc nulls last, s.ticker
        limit 120
      `,
      [sectorCode],
    );

    return result.rows.map((row) => ({
      tradeDate: toDateText(row.trade_date),
      ticker: String(row.ticker),
      name: String(row.name_kr),
      market: row.market ? String(row.market) : null,
      closePrice: toNumber(row.close_price),
      changeRate: toNumber(row.change_rate),
      tradingValue: toNumber(row.trading_value),
      marketCap: toNumber(row.market_cap),
    }));
  } finally {
    client.release();
  }
}

export async function getPredictedSectorStocks(sectorCode: string): Promise<PredictedSectorStockRow[]> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for predicted sector stocks.");
  }

  const client = await getPool().connect();

  try {
    const activeModelResult = await client.query(
      `
        select model_version
        from model_registry
        where model_type = 'stock'
          and status = 'active'
        order by created_at desc
        limit 1
      `,
    );

    const activeStockModelVersion = activeModelResult.rows[0]?.model_version
      ? String(activeModelResult.rows[0].model_version)
      : null;

    if (!activeStockModelVersion) {
      return [];
    }

    const result = await client.query(
      `
        with latest_prediction as (
          select max(prediction_date) as prediction_date
          from stock_prediction_daily
          where model_version = $1
        )
        select
          p.prediction_date,
          p.ticker,
          coalesce(m.name_kr, p.ticker) as name_kr,
          p.sector_name,
            p.rank,
            p.probability,
            p.pre_filter_status,
            p.financial_judgement,
            p.financial_risk_score,
            coalesce(p.financial_reason_summary, ${STOCK_FINANCIAL_REASON_FALLBACK_SQL}) as financial_reason_summary
          from stock_prediction_daily p
          join latest_prediction lp on lp.prediction_date = p.prediction_date
          left join stock_master m on m.ticker = p.ticker
          left join stock_financial_asof_daily fa
            on fa.trade_date = p.prediction_date
           and fa.ticker = p.ticker
          where p.model_version = $1
          and p.sector_code = $2
        order by p.rank, p.ticker
        limit 120
      `,
      [activeStockModelVersion, sectorCode],
    );

    return result.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      ticker: String(row.ticker),
      name: String(row.name_kr),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      rank: Number(row.rank),
        probability: Number(row.probability),
        preFilterStatus: row.pre_filter_status ? String(row.pre_filter_status) : null,
        financialJudgement: row.financial_judgement ? String(row.financial_judgement) : null,
        financialRiskScore: toNumber(row.financial_risk_score),
        financialReasonSummary: row.financial_reason_summary ? String(row.financial_reason_summary) : null,
      }));
  } finally {
    client.release();
  }
}

export async function getPredictionHistoryDetail(selectedPredictionDate: string | null = null): Promise<PredictionHistoryDetail> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for prediction history detail.");
  }

  const normalizedPredictionDate =
    selectedPredictionDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPredictionDate) ? selectedPredictionDate : null;

  const client = await getPool().connect();

  try {
    const modelResult = await client.query(`
      select model_version, model_type
      from model_registry
      where status = 'active'
        and model_type in ('sector', 'stock', 'stock_1d')
      order by model_type, created_at desc
    `);

    const activeSectorModelVersion = modelResult.rows.find((row) => String(row.model_type) === "sector")?.model_version
      ? String(modelResult.rows.find((row) => String(row.model_type) === "sector")?.model_version)
      : null;
    const activeStockModelVersion = modelResult.rows.find((row) => String(row.model_type) === "stock")?.model_version
      ? String(modelResult.rows.find((row) => String(row.model_type) === "stock")?.model_version)
      : null;
    const activeStockOneDayModelVersion = modelResult.rows.find((row) => String(row.model_type) === "stock_1d")?.model_version
      ? String(modelResult.rows.find((row) => String(row.model_type) === "stock_1d")?.model_version)
      : null;

    const [seriesResult, rowsResult, diagnosticsResult, availableDatesResult] = await Promise.all([
      client.query(
        `
          with sector_series as (
            select
              p.prediction_date,
              'sector'::varchar as entity_type,
              avg(p.probability) as avg_predicted_probability,
              avg(e.actual_return_5d) as avg_actual_excess_return_5d,
              avg(e.hit_flag::numeric) as hit_ratio,
              count(*)::integer as total_count,
              count(e.hit_flag)::integer as evaluated_count
            from sector_prediction_daily p
            left join prediction_evaluation_daily e
              on e.prediction_date = p.prediction_date
             and e.entity_type = 'sector'
             and e.entity_key = p.sector_code
             and e.model_version = p.model_version
            where p.model_version = $1
              and p.rank <= 5
            group by p.prediction_date
          ),
          stock_series as (
            select
              p.prediction_date,
              'stock'::varchar as entity_type,
              avg(p.probability) as avg_predicted_probability,
              avg(e.actual_return_5d) as avg_actual_excess_return_5d,
              avg(e.hit_flag::numeric) as hit_ratio,
              count(*)::integer as total_count,
              count(e.hit_flag)::integer as evaluated_count
            from stock_prediction_daily p
            left join prediction_evaluation_daily e
              on e.prediction_date = p.prediction_date
             and e.entity_type = 'stock'
             and e.entity_key = p.ticker
             and e.model_version = p.model_version
            where p.model_version = $2
              and p.rank <= 20
            group by p.prediction_date
          )
          select *
          from (
            select * from sector_series
            union all
            select * from stock_series
          ) series
          order by prediction_date
        `,
        [activeSectorModelVersion, activeStockModelVersion],
      ),
      client.query(
        `
          with recent_dates as (
            select prediction_date
            from (
              select p.prediction_date
              from sector_prediction_daily p
              join model_registry m on m.model_version = p.model_version
              where m.model_type = 'sector'
                and p.rank <= 5
                and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
              union
              select p.prediction_date
              from stock_prediction_daily p
              join model_registry m on m.model_version = p.model_version
              where m.model_type in ('stock', 'stock_1d')
                and p.rank <= 20
                and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
            ) candidates
            where ($1::date is null or prediction_date = $1::date)
            group by prediction_date
            order by prediction_date desc
            limit 180
          ),
          sector_history as (
            select
              p.prediction_date,
              'sector'::varchar as entity_type,
              p.sector_code as entity_key,
              p.sector_name as display_name,
              p.sector_name,
              p.model_version,
              m.created_at as model_created_at,
              p.rank as predicted_rank,
              p.probability as predicted_probability,
              p.expected_return,
              5::integer as horizon_days
            from sector_prediction_daily p
            join model_registry m on m.model_version = p.model_version
            join recent_dates d on d.prediction_date = p.prediction_date
            where m.model_type = 'sector'
              and p.rank <= 5
              and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
          ),
          stock_history as (
            select
              p.prediction_date,
              'stock'::varchar as entity_type,
              p.ticker as entity_key,
              coalesce(m.name_kr, p.ticker) as display_name,
              p.sector_name,
              p.model_version,
              mr.created_at as model_created_at,
              p.rank as predicted_rank,
              p.probability as predicted_probability,
              p.expected_return,
              5::integer as horizon_days
            from stock_prediction_daily p
            left join stock_master m on m.ticker = p.ticker
            join model_registry mr on mr.model_version = p.model_version
            join recent_dates d on d.prediction_date = p.prediction_date
            where mr.model_type = 'stock'
              and p.rank <= 20
              and p.prediction_date >= coalesce(mr.trained_to, p.prediction_date)
          ),
          stock_one_day_history as (
            select
              p.prediction_date,
              'stock_1d'::varchar as entity_type,
              p.ticker as entity_key,
              coalesce(m.name_kr, p.ticker) as display_name,
              p.sector_name,
              p.model_version,
              mr.created_at as model_created_at,
              p.rank as predicted_rank,
              p.probability as predicted_probability,
              p.expected_return,
              1::integer as horizon_days
            from stock_prediction_daily p
            left join stock_master m on m.ticker = p.ticker
            join model_registry mr on mr.model_version = p.model_version
            join recent_dates d on d.prediction_date = p.prediction_date
            where mr.model_type = 'stock_1d'
              and p.rank <= 20
              and p.prediction_date >= coalesce(mr.trained_to, p.prediction_date)
          ),
          combined as (
            select * from sector_history
            union all
            select * from stock_history
            union all
            select * from stock_one_day_history
          ),
          deduplicated as (
            select
              *,
              row_number() over (
                partition by prediction_date, entity_type, entity_key
                order by model_created_at desc, model_version desc
              ) as model_rank
            from combined
          )
          select
            c.prediction_date,
            c.entity_type,
            c.entity_key,
            c.display_name,
            c.sector_name,
            c.model_version,
            c.predicted_rank,
            c.predicted_probability,
            c.expected_return,
            c.horizon_days,
            case when c.horizon_days = 1 then e.actual_return_1d else e.actual_return_5d end as actual_return,
            e.hit_flag
          from deduplicated c
          left join prediction_evaluation_daily e
            on e.prediction_date = c.prediction_date
           and e.entity_type = c.entity_type
           and e.entity_key = c.entity_key
           and e.model_version = c.model_version
          where c.model_rank = 1
          order by c.prediction_date desc, c.entity_type, c.predicted_rank
          limit 400
        `,
          [normalizedPredictionDate],
      ),
      client.query(
        `
          with available_dates as (
            select p.prediction_date
            from sector_prediction_daily p
            join model_registry m on m.model_version = p.model_version
            where m.model_type = 'sector'
              and p.rank <= 5
              and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
            union
            select p.prediction_date
            from stock_prediction_daily p
            join model_registry m on m.model_version = p.model_version
            where m.model_type = 'stock'
              and p.rank <= 20
              and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
            union
            select p.prediction_date
            from stock_prediction_daily p
            join model_registry m on m.model_version = p.model_version
            where m.model_type = 'stock_1d'
              and p.rank <= 20
              and p.prediction_date >= coalesce(m.trained_to, p.prediction_date)
          )
          select prediction_date
          from available_dates
          order by prediction_date desc
          limit 180
        `,
        [],
      ),
      client.query(
        `
          with sector_history as (
            select
              p.prediction_date,
              'sector'::varchar as entity_type,
              p.sector_code as entity_key,
              p.sector_name as display_name,
              p.sector_name,
              p.model_version,
              p.rank as predicted_rank,
              p.probability as predicted_probability,
              e.actual_return_5d as actual_excess_return_5d,
              e.hit_flag
            from sector_prediction_daily p
            join prediction_evaluation_daily e
              on e.prediction_date = p.prediction_date
             and e.entity_type = 'sector'
             and e.entity_key = p.sector_code
             and e.model_version = p.model_version
            where p.model_version = $1
              and p.rank <= 5
          ),
          stock_history as (
            select
              p.prediction_date,
              'stock'::varchar as entity_type,
              p.ticker as entity_key,
              coalesce(m.name_kr, p.ticker) as display_name,
              p.sector_name,
              p.model_version,
              p.rank as predicted_rank,
              p.probability as predicted_probability,
              e.actual_return_5d as actual_excess_return_5d,
              e.hit_flag
            from stock_prediction_daily p
            left join stock_master m on m.ticker = p.ticker
            join prediction_evaluation_daily e
              on e.prediction_date = p.prediction_date
             and e.entity_type = 'stock'
             and e.entity_key = p.ticker
             and e.model_version = p.model_version
            where p.model_version = $2
              and p.rank <= 20
          ),
          combined as (
            select * from sector_history
            union all
            select * from stock_history
          ),
          probability_buckets as (
            select
              'bucket'::varchar as row_type,
              entity_type,
              case
                when predicted_probability < 0.40 then '< 40%'
                when predicted_probability < 0.50 then '40-49%'
                when predicted_probability < 0.60 then '50-59%'
                when predicted_probability < 0.70 then '60-69%'
                else '70%+'
              end as label,
              null::varchar as sector_name,
              null::integer as predicted_rank,
              count(*)::integer as row_count,
              avg(hit_flag::numeric) as hit_ratio,
              avg(actual_excess_return_5d) as avg_excess_return_5d
            from combined
            group by entity_type,
              case
                when predicted_probability < 0.40 then '< 40%'
                when predicted_probability < 0.50 then '40-49%'
                when predicted_probability < 0.60 then '50-59%'
                when predicted_probability < 0.70 then '60-69%'
                else '70%+'
              end
          ),
          rank_diagnostics as (
            select
              'rank'::varchar as row_type,
              entity_type,
              null::varchar as label,
              null::varchar as sector_name,
              predicted_rank,
              count(*)::integer as row_count,
              avg(hit_flag::numeric) as hit_ratio,
              avg(actual_excess_return_5d) as avg_excess_return_5d
            from combined
            group by entity_type, predicted_rank
          ),
          weak_sector_rows as (
            select
              'weak_sector'::varchar as row_type,
              'stock'::varchar as entity_type,
              null::varchar as label,
              sector_name,
              null::integer as predicted_rank,
              count(*)::integer as row_count,
              avg(hit_flag::numeric) as hit_ratio,
              avg(actual_excess_return_5d) as avg_excess_return_5d,
              row_number() over (
                order by avg(actual_excess_return_5d) asc nulls last, count(*) desc, sector_name
              ) as rn
            from combined
            where entity_type = 'stock'
              and sector_name is not null
            group by sector_name
          )
          select row_type, entity_type, label, sector_name, predicted_rank, row_count, hit_ratio, avg_excess_return_5d
          from probability_buckets
          union all
          select row_type, entity_type, label, sector_name, predicted_rank, row_count, hit_ratio, avg_excess_return_5d
          from rank_diagnostics
          union all
          select row_type, entity_type, label, sector_name, predicted_rank, row_count, hit_ratio, avg_excess_return_5d
          from weak_sector_rows
          where rn <= 10
        `,
        [activeSectorModelVersion, activeStockModelVersion],
      ),
    ]);

    const sectorSeries = seriesResult.rows
      .filter((row) => String(row.entity_type) === "sector")
      .map((row) => ({
        predictionDate: toDateText(row.prediction_date) ?? "",
        avgPredictedProbability: toNumber(row.avg_predicted_probability),
        avgActualExcessReturn5d: toNumber(row.avg_actual_excess_return_5d),
        hitRatio: toNumber(row.hit_ratio),
        totalCount: Number(row.total_count ?? 0),
        evaluatedCount: Number(row.evaluated_count ?? 0),
      }));

    const stockSeries = seriesResult.rows
      .filter((row) => String(row.entity_type) === "stock")
      .map((row) => ({
        predictionDate: toDateText(row.prediction_date) ?? "",
        avgPredictedProbability: toNumber(row.avg_predicted_probability),
        avgActualExcessReturn5d: toNumber(row.avg_actual_excess_return_5d),
        hitRatio: toNumber(row.hit_ratio),
        totalCount: Number(row.total_count ?? 0),
        evaluatedCount: Number(row.evaluated_count ?? 0),
      }));

    const rows: PredictionHistoryRow[] = rowsResult.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      entityType: String(row.entity_type) === "sector" ? "sector" : String(row.entity_type) === "stock_1d" ? "stock_1d" : "stock",
      horizonDays: Number(row.horizon_days) === 1 ? 1 : 5,
      entityKey: String(row.entity_key),
      displayName: String(row.display_name),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      modelVersion: String(row.model_version),
      predictedRank: Number(row.predicted_rank),
      predictedProbability: Number(row.predicted_probability),
      expectedReturn: toNumber(row.expected_return),
      actualReturn: toNumber(row.actual_return),
      hitFlag: row.hit_flag === null ? null : Number(row.hit_flag),
      evaluated: row.hit_flag !== null,
    }));

    const availablePredictionDates = availableDatesResult.rows
      .map((row) => toDateText(row.prediction_date))
      .filter((value): value is string => Boolean(value));

    const normalizedSelectedPredictionDate =
      normalizedPredictionDate && availablePredictionDates.includes(normalizedPredictionDate) ? normalizedPredictionDate : null;

    const probabilityBuckets = diagnosticsResult.rows
      .filter((row) => String(row.row_type) === "bucket")
      .map((row) => ({
        entityType: (String(row.entity_type) === "sector" ? "sector" : "stock") as "sector" | "stock",
        bucketLabel: String(row.label),
        rowCount: Number(row.row_count ?? 0),
        hitRatio: toNumber(row.hit_ratio),
        avgExcessReturn5d: toNumber(row.avg_excess_return_5d),
      }));

    const rankDiagnostics = diagnosticsResult.rows
      .filter((row) => String(row.row_type) === "rank")
      .map((row) => ({
        entityType: (String(row.entity_type) === "sector" ? "sector" : "stock") as "sector" | "stock",
        predictedRank: Number(row.predicted_rank),
        rowCount: Number(row.row_count ?? 0),
        hitRatio: toNumber(row.hit_ratio),
        avgExcessReturn5d: toNumber(row.avg_excess_return_5d),
      }));

    const weakSectors = diagnosticsResult.rows
      .filter((row) => String(row.row_type) === "weak_sector")
      .map((row) => ({
        sectorName: String(row.sector_name),
        rowCount: Number(row.row_count ?? 0),
        hitRatio: toNumber(row.hit_ratio),
        avgExcessReturn5d: toNumber(row.avg_excess_return_5d),
      }));

    return {
      activeSectorModelVersion,
      activeStockModelVersion,
      activeStockOneDayModelVersion,
      sectorSeries,
      stockSeries,
      rows,
      availablePredictionDates,
      selectedPredictionDate: normalizedSelectedPredictionDate,
      probabilityBuckets,
      rankDiagnostics,
      weakSectors,
    };
  } finally {
    client.release();
  }
}

export async function getStockDetail(ticker: string) {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for stock detail.");
  }

  const client = await getPool().connect();

  try {
    const detailResult = await client.query(
      `
        with active_stock_model as (
          select model_version
          from model_registry
          where model_type = 'stock'
            and status = 'active'
          order by created_at desc
          limit 1
        ),
        latest_prediction as (
          select
            p.*,
            m.name_kr,
            m.market,
            m.market_segment_name,
            m.kiwoom_market_name,
            m.kiwoom_state,
            m.kiwoom_order_warning,
            m.kiwoom_up_name,
            m.kiwoom_up_size_name,
            m.kiwoom_company_class_name
          from stock_prediction_daily p
          join active_stock_model a on a.model_version = p.model_version
          join stock_master m on m.ticker = p.ticker
          where p.ticker = $1
          order by p.prediction_date desc
          limit 1
        )
        select
          lp.prediction_date,
          lp.ticker,
          lp.name_kr,
          lp.market,
          lp.market_segment_name,
          lp.kiwoom_market_name,
          lp.kiwoom_state,
          lp.kiwoom_order_warning,
          lp.kiwoom_up_name,
          lp.kiwoom_up_size_name,
          lp.kiwoom_company_class_name,
          lp.sector_code,
          lp.sector_name,
          lp.model_version,
          lp.probability,
          lp.score,
          lp.rank,
          lp.strategy_type,
          lp.strategy_rank,
          lp.strategy_reason,
          lp.pre_filter_status,
          lp.financial_judgement,
          lp.financial_risk_score,
          coalesce(lp.financial_reason_summary, ${STOCK_FINANCIAL_REASON_FALLBACK_SQL}) as financial_reason_summary,
          s.close_price,
          s.change_rate,
          s.trading_value,
          s.market_cap,
          s.volume,
          f.stock_return_1d,
          f.stock_return_5d,
          f.stock_return_20d,
          f.stock_volatility_20d,
          f.trading_value_ratio_5d,
          f.market_cap_log,
          f.stock_turnover_ratio,
          f.relative_volume_5d,
          f.relative_volume_20d,
          f.price_vs_ma20,
          f.price_vs_ma60,
          f.price_distance_from_20d_high,
          f.price_distance_from_60d_high,
          f.relative_strength_vs_sector_20d,
          f.stock_rank_in_sector_by_return_5d,
          f.investor_net_buy_foreign_ratio_1d,
          f.investor_net_buy_foreign_ratio_5d,
          f.investor_net_buy_foreign_ratio_20d,
          f.investor_net_buy_inst_ratio_1d,
          f.investor_net_buy_inst_ratio_5d,
          f.investor_net_buy_inst_ratio_20d,
          f.investor_net_buy_retail_ratio_1d,
          f.investor_net_buy_retail_ratio_5d,
          f.investor_net_buy_retail_ratio_20d,
          f.foreign_ownership_rate,
          f.foreign_ownership_rate_change_1d,
          f.foreign_ownership_rate_change_5d,
          f.short_sale_trade_weight_1d,
          f.short_sale_trade_weight_change_5d,
          f.program_net_buy_ratio_1d,
          f.program_trade_ratio_1d,
          f.theme_count_10d,
          f.top_theme_profit_rate_10d,
          f.total_disclosure_count_1d,
          f.periodic_disclosure_count_1d,
          f.major_issue_disclosure_count_1d,
          f.issuance_disclosure_count_1d,
          f.equity_disclosure_count_1d,
          f.other_disclosure_count_1d,
          f.is_earnings_disclosure_day,
          f.is_capital_raise_disclosure_day,
          f.is_order_contract_disclosure_day,
          f.is_major_corporate_action_day,
          f.sector_return_1d,
          f.sector_return_5d,
          f.sector_breadth_ratio,
          f.excess_vs_sector_1d,
          f.excess_vs_sector_5d,
          f.kospi_return_1d,
          f.kosdaq_return_1d,
          f.kosdaq_excess_return_vs_kospi,
          f.usdkrw_return_1d,
          f.dxy_close,
          f.kr_10y_yield,
          f.kr_3y_yield,
          f.us_10y_yield,
          f.us_2y_yield,
          f.wti_return_5d,
          f.brent_return_5d,
          f.nasdaq_return_1d,
          f.sox_return_1d,
          f.sp500_return_1d,
          f.vix_close,
          f.vix_return_1d,
          f.is_month_end,
          f.is_quarter_end,
          fa.source_statement_type,
          fa.source_fiscal_year,
          fa.source_fiscal_quarter,
          fa.source_report_date,
          fa.source_disclosed_at,
          fa.capital_retention_ratio,
          fa.debt_to_equity_ratio,
          fa.effective_interest_rate,
          fa.current_ratio,
          fa.quick_ratio,
          fa.interest_coverage_ratio,
          fa.receivables_turnover,
          fa.inventory_turnover,
          fa.operating_cycle_days,
          fa.asset_turnover,
          fa.gross_margin,
          fa.operating_margin,
          fa.net_margin,
          fa.roe,
          fa.book_to_market,
          fa.earnings_yield,
          fa.ev_to_ebitda,
          fa.low_current_ratio_flag,
          fa.low_quick_ratio_flag,
          fa.high_debt_ratio_flag,
          fa.low_interest_coverage_flag,
          fa.weak_retained_earnings_flag,
          fa.long_operating_cycle_flag,
          fa.balance_sheet_quality_score,
          fa.operating_efficiency_score,
          fa.profitability_quality_score,
          fa.valuation_score
        from latest_prediction lp
        left join stock_feature_daily f
          on f.trade_date = lp.prediction_date
         and f.ticker = lp.ticker
        left join stock_financial_asof_daily fa
          on fa.trade_date = lp.prediction_date
         and fa.ticker = lp.ticker
        left join stock_daily_snapshot s
          on s.trade_date = lp.prediction_date
         and s.ticker = lp.ticker
      `,
      [ticker],
    );

    const detailRow = detailResult.rows[0];
    if (!detailRow) {
      return null;
    }

    const recentPredictionResult = await client.query(
      `
        select
          p.prediction_date,
          p.rank,
          p.probability,
          p.score,
          p.strategy_type,
          p.strategy_rank,
          p.strategy_reason,
          p.pre_filter_status,
          p.financial_judgement,
          p.financial_risk_score,
          p.financial_reason_summary,
          e.actual_return_5d,
          e.actual_excess_return_5d,
          e.hit_flag
        from stock_prediction_daily p
        left join prediction_evaluation_daily e
          on e.prediction_date = p.prediction_date
         and e.entity_type = 'stock'
         and e.entity_key = p.ticker
         and e.model_version = p.model_version
        where p.ticker = $1
        order by p.prediction_date desc
        limit 12
      `,
      [ticker],
    );

    const chartHistoryResult = await client.query(
      `
        select
          trade_date,
          open_price,
          high_price,
          low_price,
          close_price,
          volume,
          trading_value
        from stock_daily_snapshot
        where ticker = $1
        order by trade_date desc
        limit 1500
      `,
      [ticker],
    );

    return {
      predictionDate: toDateText(detailRow.prediction_date),
      ticker: String(detailRow.ticker),
      name: String(detailRow.name_kr),
      market: detailRow.market ? String(detailRow.market) : null,
      marketSegmentName: detailRow.market_segment_name ? String(detailRow.market_segment_name) : null,
      sectorCode: detailRow.sector_code ? String(detailRow.sector_code) : null,
      sectorName: detailRow.sector_name ? String(detailRow.sector_name) : null,
      modelVersion: String(detailRow.model_version),
      probability: Number(detailRow.probability),
      score: toNumber(detailRow.score),
      rank: Number(detailRow.rank),
      strategyType: detailRow.strategy_type ? String(detailRow.strategy_type) : null,
      strategyRank: detailRow.strategy_rank === null ? null : Number(detailRow.strategy_rank),
      strategyReason: detailRow.strategy_reason ? String(detailRow.strategy_reason) : null,
      preFilterStatus: detailRow.pre_filter_status ? String(detailRow.pre_filter_status) : null,
      financialJudgement: detailRow.financial_judgement ? String(detailRow.financial_judgement) : null,
      financialRiskScore: toNumber(detailRow.financial_risk_score),
      financialReasonSummary: detailRow.financial_reason_summary ? String(detailRow.financial_reason_summary) : null,
      featureRow: detailRow,
      recentPredictions: recentPredictionResult.rows.map((row) => ({
        predictionDate: toDateText(row.prediction_date),
        rank: Number(row.rank),
        probability: Number(row.probability),
        score: toNumber(row.score),
        strategyType: row.strategy_type ? String(row.strategy_type) : null,
        strategyRank: row.strategy_rank === null ? null : Number(row.strategy_rank),
        strategyReason: row.strategy_reason ? String(row.strategy_reason) : null,
        preFilterStatus: row.pre_filter_status ? String(row.pre_filter_status) : null,
        financialJudgement: row.financial_judgement ? String(row.financial_judgement) : null,
        financialRiskScore: toNumber(row.financial_risk_score),
        financialReasonSummary: row.financial_reason_summary ? String(row.financial_reason_summary) : null,
        actualReturn5d: toNumber(row.actual_return_5d),
        actualExcessReturn5d: toNumber(row.actual_excess_return_5d),
        hitFlag: row.hit_flag === null ? null : Number(row.hit_flag),
      })),
      chartHistory: chartHistoryResult.rows
        .map((row) => ({
          tradeDate: toDateText(row.trade_date),
          openPrice: toNumber(row.open_price),
          highPrice: toNumber(row.high_price),
          lowPrice: toNumber(row.low_price),
          closePrice: toNumber(row.close_price),
          volume: toNumber(row.volume),
          tradingValue: toNumber(row.trading_value),
        }))
        .filter((row) => row.tradeDate && row.closePrice !== null)
        .reverse(),
    };
  } finally {
    client.release();
  }
}

export async function getNaverIndustrySelection() {
  const client = await getPool().connect();
  try {
    await client.query("set local statement_timeout = '8000ms'");
    const result = await client.query(`
      with latest_membership as (
        select ticker, industry_no, industry_name
        from stock_naver_industry_membership
        where collected_at = (select max(collected_at) from stock_naver_industry_membership)
      ), latest_financial as (
        select distinct on (ticker) ticker, pre_filter_status, operating_margin, net_margin, roe, earnings_yield, balance_sheet_quality_score, profitability_quality_score, valuation_score, financial_risk_score
        from stock_financial_asof_daily
        order by ticker, trade_date desc
      ), latest_prediction as (
        select distinct on (ticker) ticker, probability, model_version, prediction_date
        from stock_prediction_daily
        order by ticker, prediction_date desc
      )
      select lm.industry_no, lm.industry_name, lm.ticker, coalesce(sm.name_kr,lm.ticker) as name,
             lf.pre_filter_status, lf.operating_margin, lf.net_margin, lf.roe, lf.earnings_yield,
             lf.balance_sheet_quality_score, lf.profitability_quality_score, lf.valuation_score, lf.financial_risk_score,
             lp.probability, lp.model_version, lp.prediction_date
      from latest_membership lm
      join stock_master sm on sm.ticker = lm.ticker
      join latest_financial lf on lf.ticker = lm.ticker
      left join latest_prediction lp on lp.ticker = lm.ticker
      where coalesce(lf.pre_filter_status,'') = 'pass'
        and coalesce(lf.operating_margin,0) > 0
        and coalesce(lf.net_margin,0) > 0
        and coalesce(lf.roe,0) > 0
        and coalesce(lf.earnings_yield,0) > 0
      order by lm.industry_no, lp.probability desc nulls last, lm.ticker
    `);
    return result.rows.map((row) => ({ industryNo: Number(row.industry_no), industryName: String(row.industry_name), ticker: String(row.ticker), name: String(row.name), probability: row.probability === null ? null : Number(row.probability), modelVersion: row.model_version ? String(row.model_version) : null, predictionDate: toDateText(row.prediction_date), financialRiskScore: toNumber(row.financial_risk_score) }));
  } finally { client.release(); }
}

export async function getHomeIndustryOverview() {
  const client = await getPool().connect();
  try {
    const result = await client.query(`
      with latest as (
        select max(trade_date) trade_date from industry_selected_stock_daily
      ), latest_models as (
        select distinct on ((metadata->>'ticker'),model_type)
          metadata->>'ticker' ticker, model_type, model_version
        from model_registry
        where model_type in ('stock_1d','stock','stock_20d','stock_60d')
          and metadata->>'ticker' is not null
        order by (metadata->>'ticker'),model_type,created_at desc
      ), predictions as (
        select distinct on (ticker, horizon_days)
          p.ticker, p.horizon_days, p.probability, p.prediction_date, p.target_date, p.model_version
        from individual_stock_model_prediction_daily p
        join latest_models lm on lm.model_version=p.model_version
        order by p.ticker, p.horizon_days, p.prediction_date desc, p.created_at desc
      ), selected_tickers as (
        select distinct i.ticker from industry_selected_stock_daily i join latest l on l.trade_date=i.trade_date
      ), ${adjustedTradePriceCtes("stock_daily_snapshot s join selected_tickers t on t.ticker=s.ticker")},
      latest_adjusted as (
        select distinct on (ticker) ticker, adjusted_close, trade_date
        from adjusted_traded_prices order by ticker, trade_date desc
      )
      select i.naver_sector, m.ticker, m.name_kr, i.selection_rank, px.adjusted_close close_price, px.trade_date,
        (select coalesce(json_agg(h.adjusted_close order by h.trade_date),'[]'::json)
         from (select adjusted_close,trade_date from adjusted_traded_prices where ticker=i.ticker order by trade_date desc limit 30) h) history,
        mo1.model_version model_1d, mo1.created_at created_1d,
        mo5.model_version model_5d, mo5.created_at created_5d,
        mo20.model_version model_20d, mo20.created_at created_20d,
        mo60.model_version model_60d, mo60.created_at created_60d,
        p1.probability prob_1d, p1.prediction_date pred_1d, p1.target_date target_1d,
        p5.probability prob_5d, p5.prediction_date pred_5d, p5.target_date target_5d,
        p20.probability prob_20d, p20.prediction_date pred_20d, p20.target_date target_20d,
        p60.probability prob_60d, p60.prediction_date pred_60d, p60.target_date target_60d
      from industry_selected_stock_daily i
      join latest l on l.trade_date=i.trade_date
      join stock_master m on m.ticker=i.ticker
      left join latest_adjusted px on px.ticker=i.ticker
      left join lateral (select model_version,created_at from model_registry where metadata->>'ticker'=i.ticker and model_type='stock_1d' order by created_at desc limit 1) mo1 on true
      left join lateral (select model_version,created_at from model_registry where metadata->>'ticker'=i.ticker and model_type='stock' order by created_at desc limit 1) mo5 on true
      left join lateral (select model_version,created_at from model_registry where metadata->>'ticker'=i.ticker and model_type='stock_20d' order by created_at desc limit 1) mo20 on true
      left join lateral (select model_version,created_at from model_registry where metadata->>'ticker'=i.ticker and model_type='stock_60d' order by created_at desc limit 1) mo60 on true
      left join predictions p1 on p1.ticker=i.ticker and p1.horizon_days=1
      left join predictions p5 on p5.ticker=i.ticker and p5.horizon_days=5
      left join predictions p20 on p20.ticker=i.ticker and p20.horizon_days=20
      left join predictions p60 on p60.ticker=i.ticker and p60.horizon_days=60
      order by i.naver_sector,i.selection_rank
    `);
    return result.rows.map(r=>({industryName:String(r.naver_sector),ticker:String(r.ticker),name:String(r.name_kr),rank:Number(r.selection_rank),modelStatus:{d1:Boolean(r.model_1d),d5:Boolean(r.model_5d),d20:Boolean(r.model_20d),d60:Boolean(r.model_60d)},individualPrediction:{d1:{probability:r.prob_1d===null?null:Number(r.prob_1d),predictionDate:toDateText(r.pred_1d),targetDate:toDateText(r.target_1d)},d5:{probability:r.prob_5d===null?null:Number(r.prob_5d),predictionDate:toDateText(r.pred_5d),targetDate:toDateText(r.target_5d)},d20:{probability:r.prob_20d===null?null:Number(r.prob_20d),predictionDate:toDateText(r.pred_20d),targetDate:toDateText(r.target_20d)},d60:{probability:r.prob_60d===null?null:Number(r.prob_60d),predictionDate:toDateText(r.pred_60d),targetDate:toDateText(r.target_60d)}},modelCreated:{d1:toDateText(r.created_1d),d5:toDateText(r.created_5d),d20:toDateText(r.created_20d),d60:toDateText(r.created_60d)},currentPrice:r.close_price===null?null:Number(r.close_price),priceDate:toDateText(r.trade_date),history:(Array.isArray(r.history)?r.history:[]).map(Number).reverse()}));
  } finally { client.release(); }
}

function adjustedTradePriceCtes(fromClause: string) {
  return `
    traded_price_rows as (
      select s.ticker,s.trade_date,s.open_price,s.high_price,s.low_price,s.close_price,s.change_rate,s.shares_outstanding,
        lag(s.close_price) over(partition by s.ticker order by s.trade_date) previous_close,
        lag(s.shares_outstanding) over(partition by s.ticker order by s.trade_date) previous_shares
      from ${fromClause}
      where coalesce(s.volume,0)>0 and coalesce(s.close_price,0)>0
        and s.close_price>0
    ), action_factors as (
      select p.*,
        case
          when p.previous_close>0 and p.previous_shares>0 and p.shares_outstanding>0
            and abs(p.change_rate)<=0.32
            and greatest(p.close_price/nullif(p.previous_close,0)/nullif(1+p.change_rate,0),
              (1+p.change_rate)/nullif(p.close_price/nullif(p.previous_close,0),0))>=1.5
            and greatest(p.previous_shares::numeric/nullif(p.shares_outstanding::numeric,0),
              p.shares_outstanding::numeric/nullif(p.previous_shares::numeric,0))>=1.5
            and abs(ln(greatest(
              (p.close_price/nullif(p.previous_close,0)/nullif(1+p.change_rate,0))/nullif(p.previous_shares::numeric/nullif(p.shares_outstanding::numeric,0),0),
              (p.previous_shares::numeric/nullif(p.shares_outstanding::numeric,0))/nullif(p.close_price/nullif(p.previous_close,0)/nullif(1+p.change_rate,0),0)
            )))<=0.16
          then p.previous_shares::numeric/nullif(p.shares_outstanding::numeric,0)
          else 1::numeric
        end confirmed_action_factor
      from traded_price_rows p
    ), adjusted_traded_prices as (
      select p.ticker,p.trade_date,
        coalesce(exp(sum(ln(p.confirmed_action_factor)) over(
          partition by p.ticker order by p.trade_date
          rows between 1 following and unbounded following
        )),1)::numeric adjustment_factor,
        p.open_price*coalesce(exp(sum(ln(p.confirmed_action_factor)) over(
          partition by p.ticker order by p.trade_date
          rows between 1 following and unbounded following
        )),1)::numeric adjusted_open,
        p.high_price*coalesce(exp(sum(ln(p.confirmed_action_factor)) over(
          partition by p.ticker order by p.trade_date
          rows between 1 following and unbounded following
        )),1)::numeric adjusted_high,
        p.low_price*coalesce(exp(sum(ln(p.confirmed_action_factor)) over(
          partition by p.ticker order by p.trade_date
          rows between 1 following and unbounded following
        )),1)::numeric adjusted_low,
        p.close_price*coalesce(exp(sum(ln(p.confirmed_action_factor)) over(
          partition by p.ticker order by p.trade_date
          rows between 1 following and unbounded following
        )),1)::numeric adjusted_close
      from action_factors p
    ), traded_price_returns as (
      select p.ticker,p.trade_date,p.adjusted_close,
        lag(p.adjusted_close) over(partition by p.ticker order by p.trade_date) previous_adjusted_close
      from adjusted_traded_prices p
    )
  `;
}

export async function getIndividualStockDetail(ticker: string) {
  const client = await getPool().connect();
  try {
    const base = await client.query(`
      select m.ticker,m.name_kr,m.market,m.market_segment_name,m.sector_name,m.naver_sector,
        selected.naver_sector selected_industry,selected.selection_rank,
        m.shares_outstanding,px.trade_date,px.close_price,px.change_price,px.change_rate,
        px.volume,px.trading_value,px.market_cap,px.foreign_ownership_rate,
        f.source_report_date,f.source_disclosed_at,f.pre_filter_status,f.financial_judgement,
        f.financial_risk_score,f.financial_reason_summary,f.debt_to_equity_ratio,
        f.effective_interest_rate,f.current_ratio,f.quick_ratio,f.interest_coverage_ratio,
        f.operating_margin,f.net_margin,f.roe,f.earnings_yield
      from stock_master m
      left join lateral (select * from stock_daily_snapshot s where s.ticker=m.ticker order by s.trade_date desc limit 1) px on true
      left join lateral (select * from stock_financial_asof_daily x where x.ticker=m.ticker order by x.trade_date desc limit 1) f on true
      left join lateral (select naver_sector,selection_rank from industry_selected_stock_daily i where i.ticker=m.ticker order by i.trade_date desc limit 1) selected on true
      where m.ticker=$1
    `, [ticker]);
    if (!base.rows[0]) return null;

    const predictions = await client.query(`
      with one_per_date as (
        select distinct on (p.prediction_date,p.horizon_days)
          p.prediction_date,p.target_date,p.horizon_days,p.model_version,p.probability,
          p.expected_return,p.actual_return,p.hit_flag,p.evaluated_at,m.created_at model_created_at
        from individual_stock_model_prediction_daily p
        join model_registry m on m.model_version=p.model_version
        where p.ticker=$1
          and p.created_at<(p.target_date+time '15:30') at time zone 'Asia/Seoul'
        order by p.prediction_date,p.horizon_days,
          case when p.target_date >= (now() at time zone 'Asia/Seoul')::date and m.status='active' then 0 else 1 end,
          case when p.target_date < (now() at time zone 'Asia/Seoul')::date then p.created_at end asc nulls last,
          case when p.target_date >= (now() at time zone 'Asia/Seoul')::date then p.created_at end desc nulls last,
          p.model_version
      )
      select * from one_per_date order by prediction_date desc,horizon_days limit 480
    `, [ticker]);
    const predictionSummary = await client.query(`
      with one_per_date as (
        select distinct on (horizon_days,prediction_date)
          horizon_days,hit_flag
        from individual_stock_model_prediction_daily
        where ticker=$1 and evaluated_at is not null and actual_return is not null
          and target_date<(now() at time zone 'Asia/Seoul')::date
          and created_at<(target_date+time '15:30') at time zone 'Asia/Seoul'
        order by horizon_days,prediction_date,created_at,model_version
      )
      select horizon_days,count(*)::int evaluated,count(*) filter(where hit_flag=1)::int hits
      from one_per_date group by horizon_days
    `, [ticker]);

    const history = await client.query(`
      with ${adjustedTradePriceCtes("(select * from stock_daily_snapshot where ticker=$1) s")},
      latest as (
        select p.*,s.volume,s.trading_value,s.shares_outstanding,s.change_rate,
          row_number() over(order by p.trade_date desc) reverse_rank
        from adjusted_traded_prices p
        join stock_daily_snapshot s on s.ticker=p.ticker and s.trade_date=p.trade_date
      )
      select trade_date,adjusted_open open_price,adjusted_high high_price,adjusted_low low_price,
        adjusted_close close_price,volume,trading_value,null::numeric shares_outstanding,null::numeric change_rate
      from latest where reverse_rank<=1500 order by trade_date desc
    `, [ticker]);
    const lastTraded = await client.query(`
      select trade_date,close_price,volume from stock_daily_snapshot
      where ticker=$1 and volume>0 and close_price>0 order by trade_date desc limit 1
    `, [ticker]);
    const r = base.rows[0];
    return {
      ticker: String(r.ticker), name: String(r.name_kr), market: r.market ? String(r.market) : null,
      marketSegmentName: r.market_segment_name ? String(r.market_segment_name) : null,
      sectorName: r.naver_sector ? String(r.naver_sector) : r.sector_name ? String(r.sector_name) : null,
      selectedIndustry: r.selected_industry ? String(r.selected_industry) : null,
      selectionRank: r.selection_rank === null ? null : Number(r.selection_rank),
      current: {
        tradeDate: toDateText(r.trade_date), closePrice: toNumber(r.close_price), changePrice: toNumber(r.change_price),
        changeRate: toNumber(r.change_rate), volume: toNumber(r.volume), tradingValue: toNumber(r.trading_value),
        marketCap: toNumber(r.market_cap), sharesOutstanding: toNumber(r.shares_outstanding),
        foreignOwnershipRate: toNumber(r.foreign_ownership_rate),
      },
      lastTraded: lastTraded.rows[0] ? {
        tradeDate: toDateText(lastTraded.rows[0].trade_date), closePrice: toNumber(lastTraded.rows[0].close_price),
        volume: toNumber(lastTraded.rows[0].volume),
      } : null,
      finance: {
        reportDate: toDateText(r.source_report_date), disclosedAt: toDateText(r.source_disclosed_at),
        judgement: r.financial_judgement ? String(r.financial_judgement) : null,
        preFilterStatus: r.pre_filter_status ? String(r.pre_filter_status) : null,
        riskScore: toNumber(r.financial_risk_score), reason: r.financial_reason_summary ? String(r.financial_reason_summary) : null,
        debtToEquityRatio: toNumber(r.debt_to_equity_ratio), effectiveInterestRate: toNumber(r.effective_interest_rate),
        currentRatio: toNumber(r.current_ratio), quickRatio: toNumber(r.quick_ratio),
        interestCoverageRatio: toNumber(r.interest_coverage_ratio), operatingMargin: toNumber(r.operating_margin),
        netMargin: toNumber(r.net_margin), roe: toNumber(r.roe), earningsYield: toNumber(r.earnings_yield),
      },
      predictions: predictions.rows.map((p) => ({
        predictionDate: toDateText(p.prediction_date), targetDate: toDateText(p.target_date), horizonDays: Number(p.horizon_days),
        modelVersion: String(p.model_version), modelCreatedAt: toDateText(p.model_created_at), probability: toNumber(p.probability),
        expectedReturn: toNumber(p.expected_return), actualReturn: toNumber(p.actual_return),
        hitFlag: p.hit_flag === null ? null : Number(p.hit_flag), evaluatedAt: p.evaluated_at ? new Date(String(p.evaluated_at)).toISOString() : null,
      })),
      predictionSummary: predictionSummary.rows.map((p) => ({
        horizonDays: Number(p.horizon_days), evaluated: Number(p.evaluated), hits: Number(p.hits),
      })),
      chartHistory: history.rows.map((p) => ({
        tradeDate: toDateText(p.trade_date), openPrice: toNumber(p.open_price), highPrice: toNumber(p.high_price),
        lowPrice: toNumber(p.low_price), closePrice: toNumber(p.close_price), volume: toNumber(p.volume), tradingValue: toNumber(p.trading_value), sharesOutstanding: toNumber(p.shares_outstanding), changeRate: toNumber(p.change_rate),
      })).filter((p) => p.tradeDate && p.closePrice !== null).reverse(),
    };
  } finally { client.release(); }
}

export async function getHomeIndustryTrends(view: "industries" | "stocks") {
  const client = await getPool().connect();
  try {
    const [result, selectedResult] = await Promise.all([
      view === "stocks" ? { rows: [] } : client.query(`
      with latest_universe as (
        select max(trade_date) trade_date from industry_universe_daily
      ), members as (
          select u.naver_sector,u.ticker
          from industry_universe_daily u join latest_universe l on l.trade_date=u.trade_date
        ), relevant_tickers as (select distinct ticker from members),
        ${adjustedTradePriceCtes("stock_daily_snapshot s join relevant_tickers rt on rt.ticker=s.ticker")},
        prices as (
          select m.naver_sector,p.ticker,p.trade_date,p.adjusted_close,
            p.previous_adjusted_close
          from traded_price_returns p join members m on m.ticker=p.ticker
          where p.trade_date >= current_date - interval '120 days'
        ), daily as (
          select naver_sector,trade_date,
            avg(case when previous_adjusted_close is null then 0
              else adjusted_close/nullif(previous_adjusted_close,0)-1 end) avg_return
          from prices
          group by naver_sector,trade_date
        ), dated as (
          select *,min(trade_date) over(partition by naver_sector) first_date from daily
        ), indexed as (
          select naver_sector,trade_date,
            100*exp(sum(case when trade_date=first_date then 0 else ln(greatest(1e-12,1+avg_return)) end)
              over(partition by naver_sector order by trade_date)) index_value
          from dated where avg_return > -1 and 1+avg_return>0
        )
      select naver_sector,trade_date::text,round(index_value::numeric,2) index_value,
        round((index_value-100)::numeric,2) change_pct
      from indexed order by naver_sector,trade_date
      `),
      view === "industries" ? { rows: [] } : client.query(`
        with latest as (select max(trade_date) trade_date from industry_selected_stock_daily),
        selected as (
          select distinct on (i.ticker) i.naver_sector,i.ticker,i.selection_rank,m.name_kr
          from industry_selected_stock_daily i
          join latest l on l.trade_date=i.trade_date
          join stock_master m on m.ticker=i.ticker
          order by i.ticker,i.selection_rank,i.naver_sector
        ),
        relevant_tickers as (select ticker from selected),
        ${adjustedTradePriceCtes("stock_daily_snapshot s join relevant_tickers rt on rt.ticker=s.ticker")},
        numbered as (
          select s.naver_sector,s.ticker,s.name_kr,s.selection_rank,p.trade_date,p.adjusted_close,
            row_number() over(partition by p.ticker order by p.trade_date desc) reverse_rank
          from adjusted_traded_prices p join selected s on s.ticker=p.ticker
        ),
        last_120 as (select * from numbered where reverse_rank<=120),
        ordered as (
          select p.*,row_number() over(partition by ticker order by trade_date) session_number
          from last_120 p
        ),
        daily as (
          select *,case when session_number=1 then 0::numeric
            else adjusted_close/nullif(lag(adjusted_close) over(partition by ticker order by trade_date),0)-1
          end daily_return
          from ordered
        ),
        indexed as (
          select *,100*exp(sum(ln(greatest(1e-12,1+daily_return))) over(partition by ticker order by trade_date)) index_value
          from daily where daily_return>-1
        )
        select naver_sector,ticker,name_kr,selection_rank,trade_date::text,round(index_value::numeric,2) index_value
        from indexed order by ticker,trade_date
      `),
    ]);
    const stockHistory = new Map<string, {industry:string;ticker:string;name:string;selectionRank:number;points:Array<{date:string;indexValue:number}>}>();
    for (const row of selectedResult.rows) {
      const ticker = String(row.ticker);
      if (!stockHistory.has(ticker)) stockHistory.set(ticker, {
        industry: String(row.naver_sector), ticker, name: String(row.name_kr),
        selectionRank: Number(row.selection_rank), points: [],
      });
      stockHistory.get(ticker)!.points.push({date:String(row.trade_date),indexValue:Number(row.index_value)});
    }
    const selectedStockTrends = [...stockHistory.values()].map((stock) => ({
      ...stock,
      latest: stock.points.at(-1) ?? null,
      changePct: stock.points.length ? (stock.points.at(-1)!.indexValue - 100) : null,
    })).sort((a,b)=>(b.changePct ?? -Infinity)-(a.changePct ?? -Infinity)||a.name.localeCompare(b.name,"ko"));
    return {
      industries: result.rows.map((row) => ({
        industryName: String(row.naver_sector), date: String(row.trade_date),
        indexValue: Number(row.index_value), changePct: Number(row.change_pct),
      })),
      selectedStockTrends,
    };
  } finally { client.release(); }
}

export async function getIndustryDetail(industryName: string) {
  const client = await getPool().connect();
  try {
    const members = await client.query(`
      with latest as (select max(trade_date) trade_date from industry_universe_daily)
      select u.ticker,m.name_kr,u.financial_pass,selected.selection_rank,
        px.close_price,px.change_price,px.change_rate,px.volume,px.trading_value,
        px.market_cap,px.foreign_ownership_rate,px.trade_date,
        fa.operating_margin,fa.net_margin,fa.roe,fa.debt_to_equity_ratio,
        fa.source_report_date,fa.trade_date as financial_asof_date
      from industry_universe_daily u
      join latest l on l.trade_date=u.trade_date
      join stock_master m on m.ticker=u.ticker
      left join lateral (
        select selection_rank from industry_selected_stock_daily x
        where x.ticker=u.ticker and x.naver_sector=u.naver_sector
          and x.trade_date=l.trade_date
        order by x.trade_date desc limit 1
      ) selected on true
      left join lateral (
        select close_price,change_price,change_rate,volume,trading_value,market_cap,
          foreign_ownership_rate,trade_date from stock_daily_snapshot s
        where s.ticker=u.ticker and coalesce(s.volume,0)>0 and coalesce(s.close_price,0)>0
        order by s.trade_date desc limit 1
      ) px on true
      left join lateral (
        select operating_margin,net_margin,roe,debt_to_equity_ratio,
          source_report_date,trade_date from stock_financial_asof_daily f
        where f.ticker=u.ticker order by f.trade_date desc limit 1
      ) fa on true
      where u.naver_sector=$1
      order by (selected.selection_rank is not null) desc,selected.selection_rank asc nulls last,m.name_kr
    `, [industryName]);
    const trend = await client.query(`
      with industry_members as (
        select distinct ticker from industry_universe_daily
        where trade_date=(select max(trade_date) from industry_universe_daily) and naver_sector=$1
      ),
      ${adjustedTradePriceCtes("stock_daily_snapshot s join industry_members im on im.ticker=s.ticker")},
      prices as (
        select ticker,trade_date,adjusted_close,previous_adjusted_close
        from traded_price_returns where trade_date >= current_date - interval '120 days'
      ), daily as (
        select trade_date,
          avg(case when previous_adjusted_close is null then 0
            else adjusted_close/nullif(previous_adjusted_close,0)-1 end) avg_return,
          count(*) filter(where previous_adjusted_close is not null and adjusted_close>previous_adjusted_close)::int advancing,
          count(*) filter(where previous_adjusted_close is not null and adjusted_close<previous_adjusted_close)::int declining,
          count(*)::int covered
        from prices group by trade_date
      ), dated as (
        select *,min(trade_date) over() first_date from daily
      ), indexed as (
        select trade_date,avg_return,advancing,declining,covered,
          100*exp(sum(case when trade_date=first_date then 0 else ln(greatest(1e-12,1+avg_return)) end) over(order by trade_date)) index_value
        from dated where avg_return>-1 and 1+avg_return>0
      )
      select trade_date,round(index_value::numeric,2) index_value,
        round((index_value-100)::numeric,2) change_pct,advancing,declining,covered
      from indexed order by trade_date
    `, [industryName]);
    return {industryName, members: members.rows.map(r=>({ticker:String(r.ticker),name:String(r.name_kr),financialPass:Boolean(r.financial_pass),selected:r.selection_rank!==null,selectionRank:r.selection_rank===null?null:Number(r.selection_rank),currentPrice:r.close_price===null?null:Number(r.close_price),changePrice:r.change_price===null?null:Number(r.change_price),changeRate:r.change_rate===null?null:Number(r.change_rate),volume:r.volume===null?null:Number(r.volume),tradingValue:r.trading_value===null?null:Number(r.trading_value),marketCap:r.market_cap===null?null:Number(r.market_cap),foreignOwnershipRate:r.foreign_ownership_rate===null?null:Number(r.foreign_ownership_rate),operatingMargin:r.operating_margin===null?null:Number(r.operating_margin),netMargin:r.net_margin===null?null:Number(r.net_margin),roe:r.roe===null?null:Number(r.roe),debtToEquityRatio:r.debt_to_equity_ratio===null?null:Number(r.debt_to_equity_ratio),sourceReportDate:toDateText(r.source_report_date),financialAsOfDate:toDateText(r.financial_asof_date),priceDate:toDateText(r.trade_date)})), trend: trend.rows.map(r=>({date:toDateText(r.trade_date),indexValue:Number(r.index_value),changePct:Number(r.change_pct),advancing:Number(r.advancing),declining:Number(r.declining),covered:Number(r.covered)}))};
  } finally { client.release(); }
}


export async function getIndustryModelPredictions(industryName: string) {
  const client = await getPool().connect();
  try {
  const result = await client.query(`with evaluated as (
  select distinct on (horizon_days,prediction_date)
    horizon_days,prediction_date,probability,actual_return
  from naver_industry_model_prediction_daily
  where naver_sector=$1 and evaluated_at is not null and actual_return is not null
    and target_date < (now() at time zone 'Asia/Seoul')::date
    and created_at < (target_date+time '15:30') at time zone 'Asia/Seoul'
  order by horizon_days,prediction_date,created_at,model_version
), scores as (
  select horizon_days,count(*)::int evaluated_count,
    avg(((probability>=0.5)=(actual_return>0))::int)::float8 accuracy
  from evaluated group by horizon_days
)
select h.horizon,m.model_version,
  to_char(m.created_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI') model_created,
  p.prediction_date::text,p.target_date::text,p.probability::float8,p.population_count,
  coalesce(s.evaluated_count,0) evaluated_count,s.accuracy
from (values (1),(5),(20),(60)) h(horizon)
left join lateral (
  select model_version,created_at from model_registry
  where status='active' and model_type='naver_industry_'||h.horizon||'d'
    and metadata->>'naverSector'=$1
  order by created_at desc,model_version desc limit 1
) m on true
left join lateral (
  select * from naver_industry_model_prediction_daily
  where naver_sector=$1 and horizon_days=h.horizon and model_version=m.model_version
    and created_at < (target_date+time '15:30') at time zone 'Asia/Seoul'
  order by prediction_date desc,created_at desc limit 1
) p on true
left join scores s on s.horizon_days=h.horizon
order by h.horizon
`, [industryName]);
  return result.rows.map(row => ({
    horizon: Number(row.horizon), modelVersion: row.model_version as string | null,
    modelCreated: row.model_created as string | null,
    predictionDate: row.prediction_date as string | null, targetDate: row.target_date as string | null,
    probability: row.probability === null ? null : Number(row.probability),
    populationCount: row.population_count === null ? null : Number(row.population_count),
    evaluatedCount: Number(row.evaluated_count), accuracy: row.accuracy === null ? null : Number(row.accuracy),
  }));
  } finally { client.release(); }
}

export const getVariableCatalog = unstable_cache(async () => {
  const client = await getPool().connect();
  try {
    const result = await client.query(`with active as materialized (
 select model_version,model_type,horizon_days,metadata->>'naverSector' sector,metadata->>'ticker' ticker,coalesce(metadata->'model'->'featureNames',metadata->'featureNames','[]'::jsonb) features from model_registry
 where status='active' and (model_type like 'naver_industry_%' or metadata->>'ticker' is not null)
), usage as (
 select feature, count(distinct model_version)::int models,
 '[]'::jsonb users
 from active cross join lateral jsonb_array_elements_text(features) feature
 group by feature
), requirements as (
 select factor_key,max(factor_name) name,max(source_provider) provider,max(cadence) cadence,
 max(source_table) source_table,max(source_field) source_field,
 array_agg(distinct naver_sector order by naver_sector) sectors
 from naver_industry_factor_requirement group by factor_key
), observations as (
 select factor_key, max(as_of_date)::text latest_date,count(*)::int observations
 from industry_factor_observation group by factor_key
), external as (
 select factor_key,max(trade_date)::text latest_date,max(source_name) provider,count(*)::int observations
 from semiconductor_external_factor_daily where factor_value is not null group by factor_key
), event_signals as (
 select 'event_'||j.key||'_'||suffix key,s.trade_date::text snapshot_date,
 j.value->>'releasedAt' released_at
 from macro_release_signal_daily s cross join lateral jsonb_each(s.signals) j
 cross join (values ('surprise'),('present')) v(suffix)
 where s.trade_date=(select max(trade_date) from macro_release_signal_daily)
), latest_stock as (
 select j.key,count(*) filter(where jsonb_typeof(j.value)='number')::int available,
 count(*)::int total,max(s.trade_date)::text snapshot_date
 from stock_feature_daily s cross join lateral jsonb_each(to_jsonb(s)) j
 where s.trade_date=(select max(trade_date) from stock_feature_daily)
 and j.key not in ('ticker','trade_date','created_at','updated_at') group by j.key
), latest_macro as (
 select j.key,jsonb_typeof(j.value)='number' available,s.trade_date::text snapshot_date
 from macro_feature_daily s cross join lateral jsonb_each(to_jsonb(s)) j
 where s.trade_date=(select max(trade_date) from macro_feature_daily)
 and j.key not in ('trade_date','created_at','updated_at')
), keys as (
 select factor_key key from requirements union select feature from usage
 union select factor_key from external union select key from latest_stock
 union select key from latest_macro union select key from event_signals
)
select k.key,r.name,r.provider,r.cadence,r.source_table,r.source_field,r.sectors,
 coalesce(u.models,0) models,coalesce(u.users,'[]'::jsonb) users,
 o.latest_date observation_date,o.observations,e.latest_date external_date,e.provider external_provider,
 e.observations external_observations,
 s.available stock_available,s.total stock_total,s.snapshot_date stock_snapshot_date,
 m.available macro_available,m.snapshot_date macro_snapshot_date,
 ev.snapshot_date event_snapshot_date,ev.released_at
from keys k left join requirements r on r.factor_key=k.key
left join usage u on u.feature=k.key left join observations o on o.factor_key=k.key
left join external e on e.factor_key=k.key left join latest_stock s on s.key=k.key
left join latest_macro m on m.key=k.key
left join event_signals ev on ev.key=k.key
order by coalesce(u.models,0) desc,k.key
`);
    return attachMemoryCollectionStatus(result.rows.map(mapVariableCatalog));
  } finally { client.release(); }
}, ['actual-variable-catalog-v2'], { revalidate: 60 });

export async function getVariableModels(feature: string) {
  const client=await getPool().connect();
  try {
    const result=await client.query(`select model_version as version,metadata->>'naverSector' sector,
      metadata->>'ticker' ticker,horizon_days as horizon from model_registry
      where status='active' and (model_type like 'naver_industry_%' or metadata->>'ticker' is not null)
      and coalesce(metadata->'model'->'featureNames',metadata->'featureNames','[]'::jsonb) ? $1
      order by metadata->>'naverSector',metadata->>'ticker',horizon_days`,[feature]);
    return result.rows;
  } finally { client.release(); }
}
