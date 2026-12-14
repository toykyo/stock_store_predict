import { closePool, withClient } from './lib/db.mjs';
try {
  await withClient(async c=>{
    await c.query("set statement_timeout='120s'");
    const {rows: coverage}=await c.query(`select indicator_key,count(*)::int as observations,
      count(*) filter(where outcome_class='above')::int as above,count(*) filter(where outcome_class='below')::int as below,
      count(*) filter(where outcome_class='in_line')::int as in_line,min(released_at)::text as first_release,max(released_at)::text as last_release
      from macro_release_observation group by indicator_key order by indicator_key`);
    const {rows: anomalies}=await c.query(`with prices as (
      select ticker,trade_date,close_price,lag(close_price) over(partition by ticker order by trade_date) as previous_price,
      lag(trade_date) over(partition by ticker order by trade_date) as previous_date from stock_daily_snapshot
      where trade_date between '2024-01-01' and '2026-09-03'
    ) select ticker,trade_date::text,previous_date::text,close_price,previous_price,
      round((close_price/nullif(previous_price,0)-1)*100,2) as return_pct
      from prices where previous_price>0 and close_price>0 and abs(close_price/previous_price-1)>0.31
      order by abs(close_price/previous_price-1) desc limit 15`);
    const {rows: experiments}=await c.query(`select run_id,status,report->'results' as results,
      (select count(*)::int from stock_macro_release_weight w where w.run_id=e.run_id) as weights
      from macro_release_weight_experiment e order by created_at desc limit 2`);
    const {rows: exclusions}=await c.query(`with latest as (
      select run_id,report from macro_release_weight_experiment
      where status='complete' and report ? 'excludedWindows' order by created_at desc limit 1
    ) select run_id,jsonb_array_length(report->'excludedWindows') as excluded_windows,
      (select jsonb_agg(e) from jsonb_array_elements(report->'excludedWindows') e
        where e->>'ticker'='052670') as example_052670 from latest`);
    console.log(JSON.stringify({coverage,anomalies,experiments,exclusions},null,2));
  });
} finally { await closePool(); }
