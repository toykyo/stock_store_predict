import { closePool, withClient } from "./lib/db.mjs";

async function run() {
  const result = await withClient(async (client) => {
    const { rows } = await client.query(`
      with events as (
        select release_event_id, indicator_key, outcome_class, scheduled_at::date as event_date
        from macro_release_event
        where release_status = 'released'
          and indicator_key in ('us_cpi_yoy', 'us_unemployment_rate')
      ), reactions as (
        select e.*, r.return_1d, r.return_5d
        from events e
        left join lateral (
          select
            exp(sum(ln(1 + coalesce(kospi_return_1d, 0))) filter (where row_num <= 1)) - 1 as return_1d,
            exp(sum(ln(1 + coalesce(kospi_return_1d, 0))) filter (where row_num <= 5)) - 1 as return_5d
          from (
            select kospi_return_1d, row_number() over (order by trade_date) as row_num
            from macro_feature_daily
            where trade_date > e.event_date
            order by trade_date
            limit 5
          ) d
        ) r on true
      )
      select indicator_key, outcome_class, count(*)::integer as events,
        avg(return_1d)::numeric(12,6) as avg_kospi_return_1d,
        avg(return_5d)::numeric(12,6) as avg_kospi_return_5d
      from reactions
      where return_5d is not null
      group by indicator_key, outcome_class
      order by indicator_key, outcome_class
    `);
    return rows;
  });
  console.log(JSON.stringify({ status: "ok", results: result }, null, 2));
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(closePool);
