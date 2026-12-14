import { closePool, withClient } from "./lib/db.mjs";

async function main() {
  const result = await withClient(async (client) => {
    const [cutoffResult, runsResult] = await Promise.all([
      client.query(`
        select
          (select to_char(max(trade_date), 'YYYY-MM-DD') from stock_daily_snapshot) as stock_snapshot_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from stock_target_daily where stock_return_1d_fwd is not null) as stock_1d_target_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from stock_target_daily where stock_return_5d_fwd is not null) as stock_5d_target_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from stock_feature_daily) as stock_feature_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from sector_daily_snapshot) as sector_snapshot_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from sector_target_daily where sector_return_5d_fwd is not null) as sector_5d_target_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from sector_feature_daily) as sector_feature_max,
          (select to_char(max(trade_date), 'YYYY-MM-DD') from macro_feature_daily) as macro_feature_max
      `),
      client.query(`
        select
          r.run_id, r.mode, to_char(r.trade_date, 'YYYY-MM-DD') as trade_date, r.status,
          r.started_at, r.finished_at, r.notes,
          coalesce(json_agg(json_build_object('name', s.step_name, 'status', s.status, 'notes', s.notes) order by s.step_order)
            filter (where s.step_name is not null), '[]'::json) as steps
        from batch_run_log r
        left join batch_step_log s on s.run_id = r.run_id
        group by r.run_id
        order by r.started_at desc
        limit 3
      `),
    ]);
    return { cutoff: cutoffResult.rows[0], recentRuns: runsResult.rows };
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error("[training-cutoff] check failed");
  console.error(error);
  process.exitCode = 1;
}).finally(closePool);
