import { closePool, withClient } from "./lib/db.mjs";

async function run() {
  const result = await withClient(async (client) => {
    const marketDaily = await client.query(`
      select
        trade_date,
        china_proxy_close,
        china_proxy_return_1d
      from market_daily_factors
      where china_proxy_close is not null
      order by trade_date desc
      limit 10
    `);

    const macroFeature = await client.query(`
      select
        trade_date,
        china_proxy_close,
        china_proxy_return_1d,
        china_proxy_return_5d
      from macro_feature_daily
      where china_proxy_close is not null
      order by trade_date desc
      limit 10
    `);

    const summary = await client.query(`
      select
        (select count(*)::integer from market_daily_factors where china_proxy_close is not null) as market_daily_count,
        (select count(*)::integer from macro_feature_daily where china_proxy_close is not null) as macro_feature_count,
        (select max(trade_date) from market_daily_factors where china_proxy_close is not null) as latest_market_daily_date,
        (select max(trade_date) from macro_feature_daily where china_proxy_close is not null) as latest_macro_feature_date
    `);

    return {
      summary: summary.rows[0] ?? null,
      marketDailyFactors: marketDaily.rows,
      macroFeatureDaily: macroFeature.rows,
    };
  });

  console.log(JSON.stringify(result, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
