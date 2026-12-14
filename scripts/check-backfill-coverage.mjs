import { closePool, withClient } from "./lib/db.mjs";

const TABLES = [
  ["stock_daily_snapshot", "trade_date"],
  ["market_daily_factors", "trade_date"],
  ["macro_feature_daily", "trade_date"],
  ["semiconductor_external_factor_daily", "trade_date"],
  ["stock_financial_asof_daily", "trade_date"],
  ["stock_feature_daily", "trade_date"],
  ["stock_target_daily", "trade_date"],
  ["prediction_evaluation_daily", "prediction_date"],
];

const MACRO_COLUMNS = [
  "us_fed_funds_rate", "us_fed_balance_sheet", "us_cpi_yoy", "us_core_cpi_yoy",
  "us_unemployment_rate", "us_consumer_sentiment", "us_industrial_production_yoy",
  "us_retail_sales_yoy", "gold_return_5d", "copper_return_5d", "china_proxy_return_1d",
  "china_proxy_return_5d", "china_pmi_manufacturing", "china_pmi_non_manufacturing",
  "china_cpi_yoy", "china_ppi_yoy", "china_industrial_production_yoy",
  "china_retail_sales_yoy", "bdi_return_5d", "scfi_return_5d",
  "semiconductor_ai_capex_yoy", "semiconductor_ai_capex_qoq",
  "semiconductor_tsmc_revenue_mom", "semiconductor_tsmc_revenue_yoy",
  "semiconductor_foundry_cycle_score",
];

async function getTableRanges(client) {
  const result = [];
  for (const [table, dateColumn] of TABLES) {
    const { rows } = await client.query(
      `select min(${dateColumn})::text as min_date, max(${dateColumn})::text as max_date, count(*)::bigint as row_count from ${table}`,
    );
    result.push({ table, ...rows[0] });
  }
  return result;
}

async function getMacroCoverage(client) {
  const { rows } = await client.query(
    `
      select
        key as feature,
        count(*) filter (where value is not null)::integer as populated_rows,
        min(trade_date) filter (where value is not null)::text as min_date,
        max(trade_date) filter (where value is not null)::text as max_date
      from macro_feature_daily m
      cross join lateral jsonb_each_text(to_jsonb(m)) as source(key, value)
      where key = any($1::text[])
      group by key
      order by key
    `,
    [MACRO_COLUMNS],
  );
  return rows;
}

async function getSemiconductorCoverage(client) {
  const { rows } = await client.query(`
    select
      factor_key,
      min(trade_date)::text as min_trade_date,
      max(trade_date)::text as max_trade_date,
      count(*)::integer as row_count,
      string_agg(distinct source_name, ', ' order by source_name) as sources
    from semiconductor_external_factor_daily
    group by factor_key
    order by factor_key
  `);
  return rows;
}

async function getEvaluationCoverage(client) {
  const { rows } = await client.query(`
    select
      e.entity_type,
      e.model_version,
      min(e.prediction_date)::text as min_prediction_date,
      max(e.prediction_date)::text as max_prediction_date,
      count(*)::integer as row_count
    from prediction_evaluation_daily e
    join model_registry m on m.model_version = e.model_version
    where m.status = 'active'
    group by e.entity_type, e.model_version
    order by e.entity_type
  `);
  return rows;
}

async function getModelRegistryStatus(client) {
  const { rows } = await client.query(`
    with ranked as (
      select
        model_type,
        status,
        model_version,
        trained_from::text,
        trained_to::text,
        created_at::text,
        (metadata->'metrics'->>'accuracy')::numeric as accuracy,
        (metadata->'metrics'->>'auc')::numeric as auc,
        (metadata->'metrics'->>'topBucketHitRatio')::numeric as top_bucket_hit_ratio,
        (metadata->'metrics'->>'topBucketAvgExcess')::numeric as top_bucket_avg_excess,
        row_number() over (partition by model_type order by created_at desc) as row_num
      from model_registry
      where model_type in ('sector', 'stock', 'stock_1d')
    )
    select model_type, status, model_version, trained_from, trained_to, created_at,
      accuracy, auc, top_bucket_hit_ratio, top_bucket_avg_excess
    from ranked
    where status = 'active' or row_num <= 3
    order by model_type, created_at desc
  `);
  return rows;
}

async function run() {
  const payload = await withClient(async (client) => ({
    checkedAt: new Date().toISOString(),
    tableRanges: await getTableRanges(client),
    macroCoverage: await getMacroCoverage(client),
    semiconductorCoverage: await getSemiconductorCoverage(client),
    modelRegistry: await getModelRegistryStatus(client),
    activeModelEvaluationCoverage: await getEvaluationCoverage(client),
  }));

  console.log(JSON.stringify(payload, null, 2));
}

run()
  .catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  })
  .finally(closePool);
