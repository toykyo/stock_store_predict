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
        metadata,
        row_number() over (partition by model_type order by created_at desc) as rn
      from model_registry
      where model_type in ('sector', 'stock')
    ),
    eval_summary as (
      select
        p.model_version,
        p.entity_type as model_type,
        count(*)::integer as eval_rows,
        avg(p.hit_flag::numeric) as hit_ratio,
        avg(p.actual_excess_return_5d) as avg_excess_return_5d,
        min(p.prediction_date) as eval_from,
        max(p.prediction_date) as eval_to
      from prediction_evaluation_daily p
      where p.entity_type in ('sector', 'stock')
      group by p.model_version, p.entity_type
    )
    select
      m.model_version,
      m.model_type,
      m.status,
      m.trained_from,
      m.trained_to,
      m.created_at,
      m.metadata,
      e.eval_rows,
      e.hit_ratio,
      e.avg_excess_return_5d,
      e.eval_from,
      e.eval_to
    from latest_models m
    left join eval_summary e
      on e.model_version = m.model_version
     and e.model_type = m.model_type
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
  trainingMetrics: {
    accuracy: toNumber(row.metadata?.metrics?.accuracy),
    auc: toNumber(row.metadata?.metrics?.auc),
    topBucketHitRatio: toNumber(row.metadata?.metrics?.topBucketHitRatio),
    topBucketAvgExcess: toNumber(row.metadata?.metrics?.topBucketAvgExcess),
    trainingRows: toNumber(row.metadata?.metrics?.trainingRows),
    validationRows: toNumber(row.metadata?.metrics?.validationRows),
  },
  evaluationSummary: {
    evalRows: toNumber(row.eval_rows),
    hitRatio: toNumber(row.hit_ratio),
    avgExcessReturn5d: toNumber(row.avg_excess_return_5d),
    evalFrom: toDateText(row.eval_from),
    evalTo: toDateText(row.eval_to),
  },
}));

console.log(JSON.stringify(output, null, 2));
await closePool();
