import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { closePool, withClient } from "./lib/db.mjs";

function parseArgs(argv) {
  return {
    writeArtifact: argv.includes("--write-artifact"),
  };
}

function toDateText(value) {
  if (!value) {
    return null;
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  if (value instanceof Date) {
    return formatter.format(value);
  }

  const text = String(value);
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return formatter.format(parsed);
  }

  const matched = text.match(/\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : null;
}

async function buildStatus() {
  return withClient(async (client) => {
    const [runningResult, autovacuumResult, progressResult] = await Promise.all([
      client.query(`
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
      `),
      client.query(`
        select
          count(*)::integer as autovacuum_count,
          min(query_start) as started_at,
          max(extract(epoch from current_timestamp - query_start))::integer as elapsed_seconds
        from pg_stat_activity
        where datname = current_database()
          and pid <> pg_backend_pid()
          and query ilike 'autovacuum: VACUUM%prediction_evaluation_daily%'
      `),
      client.query(`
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
            ) as max_prediction_date,
            (
              select max(trade_date)
              from sector_target_daily t
              where t.sector_return_5d_fwd is not null
            ) as max_evaluable_date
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
            ) as max_prediction_date,
            (
              select max(trade_date)
              from stock_target_daily t
              where t.stock_return_5d_fwd is not null
            ) as max_evaluable_date
          from active a
          left join prediction_evaluation_daily e
            on e.model_version = a.model_version
           and e.entity_type = 'stock'
          where a.model_type = 'stock'
          group by a.model_version
        ) s
        order by model_type
      `),
    ]);

    const running = runningResult.rows[0] ?? {};
    const autovacuum = autovacuumResult.rows[0] ?? {};
    const items = progressResult.rows.map((row) => {
      const evalMax = toDateText(row.eval_max);
      const maxPredictionDate = toDateText(row.max_prediction_date);
      const maxEvaluableDate = toDateText(row.max_evaluable_date);
      const evalMin = toDateText(row.eval_min);
      const completionTargetDate = maxEvaluableDate ?? maxPredictionDate;
      const isComplete = Boolean(completionTargetDate) && evalMax === completionTargetDate;
      const hasEvalBeyondPrediction = Boolean(evalMax && maxPredictionDate && evalMax > maxPredictionDate);

      return {
        modelType: String(row.model_type),
        modelVersion: String(row.model_version),
        evalCount: Number(row.eval_count ?? 0),
        evalMin,
        evalMax,
        maxPredictionDate,
        maxEvaluableDate,
        completionTargetDate,
        isComplete,
        hasEvalBeyondPrediction,
      };
    });

    const allComplete = items.length > 0 && items.every((item) => item.isComplete);
    const hasAnomalies = items.some((item) => item.hasEvalBeyondPrediction);
    const runningQueryCount = Number(running.running_query_count ?? 0);

    return {
      checkedAt: new Date().toISOString(),
      isRunning: runningQueryCount > 0,
      runningQueryCount,
      startedAt: running.started_at ? new Date(String(running.started_at)).toISOString() : null,
      elapsedSeconds: running.elapsed_seconds === null || running.elapsed_seconds === undefined
        ? null
        : Number(running.elapsed_seconds),
      isAutovacuumRunning: Number(autovacuum.autovacuum_count ?? 0) > 0,
      autovacuumCount: Number(autovacuum.autovacuum_count ?? 0),
      autovacuumStartedAt: autovacuum.started_at ? new Date(String(autovacuum.started_at)).toISOString() : null,
      autovacuumElapsedSeconds: autovacuum.elapsed_seconds === null || autovacuum.elapsed_seconds === undefined
        ? null
        : Number(autovacuum.elapsed_seconds),
      allComplete,
      hasAnomalies,
      items,
    };
  });
}

async function maybeWriteArtifact(status) {
  const logDir = path.join(process.cwd(), "artifacts", "evaluate-resume");
  await mkdir(logDir, { recursive: true });
  const timestamp = status.checkedAt.replaceAll(":", "").replaceAll("-", "").replace("T", "-").slice(0, 15);
  const filePath = path.join(logDir, `evaluate-resume-check-${timestamp}.json`);
  await writeFile(filePath, `${JSON.stringify(status, null, 2)}\n`, "utf8");
  return filePath;
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const status = await buildStatus();
  let artifactPath = null;

  if (args.writeArtifact) {
    artifactPath = await maybeWriteArtifact(status);
  }

  console.log(JSON.stringify({
    ...status,
    artifactPath,
  }, null, 2));

  if (status.hasAnomalies) {
    process.exitCode = 2;
  } else if (!status.allComplete) {
    process.exitCode = 1;
  }
}

run()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
