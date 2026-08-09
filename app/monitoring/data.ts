import { Pool, type PoolClient } from "pg";

import type {
  CredentialReminderStatus,
  CurrentSectorStockRow,
  EvaluationBackfillStatus,
  MacroTrendDetail,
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

  if (value instanceof Date) {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    return formatter.format(value);
  }

  return String(value).slice(0, 10);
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
        case when coalesce(fa.weak_retained_earnings_flag, 0) = 1 then '누적 이익여력 취약' end,
        case when coalesce(fa.long_operating_cycle_flag, 0) = 1 then '영업주기 장기' end,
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
      note: "20D avg trading value >= 5억, market cap >= 300억, close >= 1000, coverage >= 80%.",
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
        select model_version, model_type, trained_from, trained_to, created_at, metadata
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
          left join stock_feature_daily f
            on f.trade_date = p.prediction_date
           and f.ticker = p.ticker
          left join stock_financial_asof_daily fa
            on fa.trade_date = p.prediction_date
           and fa.ticker = p.ticker
          left join previous prev
            on prev.ticker = p.ticker
          where p.model_version = $1
          order by p.rank
        `,
        [activeStockModelVersion],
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
        )
        select *
        from ranked_eval
        order by prediction_date desc, entity_type
        limit 20
      `,
      [activeSectorModelVersion, activeStockModelVersion],
    );

    const predictionHistoryResult = await client.query(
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
            p.probability as predicted_probability
          from sector_prediction_daily p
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
            p.probability as predicted_probability
          from stock_prediction_daily p
          left join stock_master m on m.ticker = p.ticker
          where p.model_version = $2
            and p.rank <= 20
        ),
        combined as (
          select * from sector_history
          union all
          select * from stock_history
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
          e.actual_return_5d as actual_excess_return_5d,
          e.hit_flag
        from combined c
        left join prediction_evaluation_daily e
          on e.prediction_date = c.prediction_date
         and e.entity_type = c.entity_type
         and e.entity_key = c.entity_key
         and e.model_version = c.model_version
        order by c.prediction_date desc, c.entity_type, c.predicted_rank
        limit 24
      `,
      [activeSectorModelVersion, activeStockModelVersion],
    );

    const predictionHistory: PredictionHistoryRow[] = predictionHistoryResult.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      entityType: String(row.entity_type) === "sector" ? "sector" : "stock",
      entityKey: String(row.entity_key),
      displayName: String(row.display_name),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      modelVersion: String(row.model_version),
      predictedRank: Number(row.predicted_rank),
      predictedProbability: Number(row.predicted_probability),
      actualExcessReturn5d: toNumber(row.actual_excess_return_5d),
      hitFlag: row.hit_flag === null ? null : Number(row.hit_flag),
      evaluated: row.hit_flag !== null,
    }));

    const allTopStocks = stockResult.rows.map((row) => ({
      predictionDate: toDateText(row.prediction_date),
      ticker: String(row.ticker),
      name: String(row.name_kr),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      industryName: row.kiwoom_up_name ? String(row.kiwoom_up_name) : null,
      probability: Number(row.probability),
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
      topStocks: allTopStocks.slice(0, 20),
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
        and model_type in ('sector', 'stock')
      order by model_type, created_at desc
    `);

    const activeSectorModelVersion = modelResult.rows.find((row) => String(row.model_type) === "sector")?.model_version
      ? String(modelResult.rows.find((row) => String(row.model_type) === "sector")?.model_version)
      : null;
    const activeStockModelVersion = modelResult.rows.find((row) => String(row.model_type) === "stock")?.model_version
      ? String(modelResult.rows.find((row) => String(row.model_type) === "stock")?.model_version)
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
          with sector_history as (
            select
              p.prediction_date,
              'sector'::varchar as entity_type,
              p.sector_code as entity_key,
              p.sector_name as display_name,
              p.sector_name,
              p.model_version,
              p.rank as predicted_rank,
              p.probability as predicted_probability
            from sector_prediction_daily p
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
              p.probability as predicted_probability
            from stock_prediction_daily p
            left join stock_master m on m.ticker = p.ticker
            where p.model_version = $2
              and p.rank <= 20
          ),
          combined as (
            select * from sector_history
            union all
            select * from stock_history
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
            e.actual_return_5d as actual_excess_return_5d,
            e.hit_flag
          from combined c
          left join prediction_evaluation_daily e
            on e.prediction_date = c.prediction_date
           and e.entity_type = c.entity_type
           and e.entity_key = c.entity_key
           and e.model_version = c.model_version
          where ($3::date is null or c.prediction_date = $3::date)
          order by c.prediction_date desc, c.entity_type, c.predicted_rank
          limit 400
        `,
        [activeSectorModelVersion, activeStockModelVersion, normalizedPredictionDate],
      ),
      client.query(
        `
          with available_dates as (
            select prediction_date
            from sector_prediction_daily
            where model_version = $1
            union
            select prediction_date
            from stock_prediction_daily
            where model_version = $2
          )
          select prediction_date
          from available_dates
          order by prediction_date desc
          limit 180
        `,
        [activeSectorModelVersion, activeStockModelVersion],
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
      entityType: String(row.entity_type) === "sector" ? "sector" : "stock",
      entityKey: String(row.entity_key),
      displayName: String(row.display_name),
      sectorName: row.sector_name ? String(row.sector_name) : null,
      modelVersion: String(row.model_version),
      predictedRank: Number(row.predicted_rank),
      predictedProbability: Number(row.predicted_probability),
      actualExcessReturn5d: toNumber(row.actual_excess_return_5d),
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
