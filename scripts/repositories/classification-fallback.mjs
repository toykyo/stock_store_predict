// Use an existing Naver sector only when Kiwoom has no current classification.
// Preserve source provenance so a later Kiwoom classification can replace it.
export async function ensureNaverClassificationFallback(client){
 const result=await client.query(`insert into stock_industry_classification
   (ticker,market,name_kr,sector_code,sector_name,industry_code,industry_name,
    source,effective_from,effective_to,is_current)
  select m.ticker,s.market,m.name_kr,null,m.naver_sector,null,m.naver_sector,
   'NAVER_MASTER_FALLBACK',s.first_date,null,1
  from stock_master m
  join lateral (
   select x.market,min(x.trade_date) first_date
   from stock_daily_snapshot x where x.ticker=m.ticker
   group by x.market order by max(x.trade_date) desc limit 1
  ) s on true
  where m.naver_sector is not null
    and not exists(select 1 from stock_industry_classification c
      where c.ticker=m.ticker and c.is_current=1)
  on conflict(ticker,source,effective_from) do update set
   sector_name=excluded.sector_name,industry_name=excluded.industry_name,
   is_current=1,effective_to=null,collected_at=current_timestamp
  returning ticker`);
 return result.rows.map(row=>row.ticker);
}
