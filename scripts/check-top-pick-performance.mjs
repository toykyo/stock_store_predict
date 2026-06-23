import { closePool, withClient } from "./lib/db.mjs";

function toDateText(value) {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const rows = await withClient(async (client) => {
  const { rows } = await client.query(`
    with latest_models as (
      select
        model_version,
        model_type,
        status,
        trained_from,
        trained_to,
        created_at,
        row_number() over (partition by model_type order by created_at desc) as rn
      from model_registry
      where model_type in ('sector', 'stock')
    ),
    sector_perf as (
      select
        p.model_version,
        'sector'::varchar as model_type,
        count(*)::integer as pick_count,
        avg(case when e.actual_return_5d > 0 then 1.0 else 0.0 end) as hit_ratio,
        avg(e.actual_return_5d) as avg_return_5d,
        avg(e.actual_excess_return_5d) as avg_excess_return_5d,
        min(p.prediction_date) as perf_from,
        max(p.prediction_date) as perf_to
      from sector_prediction_daily p
      join prediction_evaluation_daily e
        on e.prediction_date = p.prediction_date
       and e.entity_type = 'sector'
       and e.entity_key = p.sector_code
       and e.model_version = p.model_version
      where p.rank <= 5
      group by p.model_version
    ),
    stock_perf as (
      select
        p.model_version,
        'stock'::varchar as model_type,
        count(*)::integer as pick_count,
        avg(case when e.actual_return_5d > 0 then 1.0 else 0.0 end) as hit_ratio,
        avg(e.actual_return_5d) as avg_return_5d,
        avg(e.actual_excess_return_5d) as avg_excess_return_5d,
        min(p.prediction_date) as perf_from,
        max(p.prediction_date) as perf_to
      from stock_prediction_daily p
      join prediction_evaluation_daily e
        on e.prediction_date = p.prediction_date
       and e.entity_type = 'stock'
       and e.entity_key = p.ticker
       and e.model_version = p.model_version
      where p.rank <= 20
      group by p.model_version
    ),
    perf as (
      select * from sector_perf
      union all
      select * from stock_perf
    )
    select
      m.model_version,
      m.model_type,
      m.status,
      m.trained_from,
      m.trained_to,
      m.created_at,
      p.pick_count,
      p.hit_ratio,
      p.avg_return_5d,
      p.avg_excess_return_5d,
      p.perf_from,
      p.perf_to
    from latest_models m
    left join perf p
      on p.model_version = m.model_version
     and p.model_type = m.model_type
    where m.rn <= 2
    order by m.model_type, m.created_at desc
  `);
  return rows;
});

const output = rows.map((row) => ({
  modelVersion: row.model_version,
  modelType: row.model_type,
  status: row.status,
  trainedFrom: toDateText(row.trained_from),
  trainedTo: toDateText(row.trained_to),
  createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  topPickPerformance: {
    pickCount: toNumber(row.pick_count),
    hitRatio: toNumber(row.hit_ratio),
    avgReturn5d: toNumber(row.avg_return_5d),
    avgExcessReturn5d: toNumber(row.avg_excess_return_5d),
    perfFrom: toDateText(row.perf_from),
    perfTo: toDateText(row.perf_to),
  },
}));

console.log(JSON.stringify(output, null, 2));
await closePool();
