import { withClient, closePool } from './lib/db.mjs';

const tradeDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

try {
  await withClient(async (client) => {
    const latestFeatureDate = (await client.query(
      'select max(trade_date)::text as trade_date from stock_feature_daily',
    )).rows[0]?.trade_date;
    if (!latestFeatureDate) throw new Error('No stock feature date is available for industry selection');

    await client.query('begin');
    try {
      await client.query('delete from industry_selected_stock_daily where trade_date=$1', [tradeDate]);
      await client.query('delete from industry_universe_daily where trade_date=$1', [tradeDate]);
      await client.query(`
        with latest_financial as (
          select distinct on (ticker) ticker, pre_filter_status, operating_margin,
            net_margin, roe, earnings_yield
          from stock_financial_asof_daily
          order by ticker, trade_date desc
        )
        insert into industry_universe_daily (trade_date,naver_sector,ticker,financial_pass)
        select $1,s.naver_sector,s.ticker,
          (coalesce(fin.pre_filter_status,'')='pass'
            and coalesce(fin.operating_margin,0)>0
            and coalesce(fin.net_margin,0)>0
            and coalesce(fin.roe,0)>0
            and coalesce(fin.earnings_yield,0)>0)
        from stock_master s
        left join latest_financial fin on fin.ticker=s.ticker
        where s.status='active' and s.naver_sector is not null
      `, [tradeDate]);
      const selected = await client.query(`
        with mature_targets as (
          select ticker, count(*)::int as labeled_60d
          from stock_target_daily
          where stock_return_60d_fwd is not null
          group by ticker
        ), eligible as (
          select universe.*,
            count(*) over (partition by universe.naver_sector) as population_count
          from industry_universe_daily universe
          join stock_feature_daily feature on feature.ticker=universe.ticker
            and feature.trade_date=$2::date
          join stock_daily_snapshot price on price.ticker=feature.ticker
            and price.trade_date=feature.trade_date
            and price.close_price>0 and price.volume>0
          join mature_targets history on history.ticker=universe.ticker
            and history.labeled_60d>=160
          where universe.trade_date=$1::date and universe.financial_pass
        ), ranked as (
          select *, row_number() over (partition by naver_sector order by ticker) as selection_rank
          from eligible
        )
        insert into industry_selected_stock_daily
          (trade_date,naver_sector,ticker,selection_rank,selection_ratio,selection_reason)
        select trade_date,naver_sector,ticker,selection_rank,
          greatest(0.1,5.0/population_count),'financial_pass_tradeable_mature_top_10pct'
        from ranked
        where selection_rank<=greatest(5,ceil(population_count*0.1))
      `, [tradeDate, latestFeatureDate]);
      await client.query('commit');
      console.log(JSON.stringify({ tradeDate, latestFeatureDate, selected: selected.rowCount }));
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await closePool();
}
