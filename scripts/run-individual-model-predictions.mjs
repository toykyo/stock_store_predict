import pg from 'pg';
import { requireEnv } from './lib/env.mjs';
import { predictProbability } from './lib/logistic-regression.mjs';
import { getLatestPredictionFeatureRows } from './repositories/prediction-pipeline.mjs';
import { getKrxTargetDate } from './lib/krx-trading-calendar.mjs';
import { FEATURE_FALLBACK_LIMITS, fillBoundedFeatureGaps } from './lib/stale-feature-fallback.mjs';
import { attachStockIndustryNews } from '../../forex-factory-collector/stock_industry_news.mjs';
const requestedSector=process.argv.find(arg=>arg.startsWith('--naverSector='))?.slice('--naverSector='.length)??null;
const pool=new pg.Pool({connectionString:requireEnv('DATABASE_URL'),max:2}); const client=await pool.connect();
try {
  const models=(await client.query(`
    select distinct on ((metadata->>'ticker'),model_type)
      model_version,model_type,horizon_days,metadata
    from model_registry
    where model_type in ('stock_1d','stock','stock_20d','stock_60d')
      and status='active'
      and metadata->>'ticker' is not null and metadata ? 'model'
      and metadata->>'ticker' in (select ticker from industry_selected_stock_daily
        where trade_date=(select max(trade_date) from industry_selected_stock_daily))
      and ($1::text is null or metadata->>'naverSector'=$1)
      and not exists(select 1 from jsonb_array_elements_text(metadata->'featureNames') feature
        where feature like 'event_japan_%')
    order by (metadata->>'ticker'),model_type,created_at desc
  `,[requestedSector])).rows;
  const featuresByModelType=new Map();
  for(const modelType of ['stock_1d','stock','stock_20d','stock_60d']){
    const rows=await getLatestPredictionFeatureRows(client,modelType,{selectedIndustryModelRows:true});
    await attachStockIndustryNews(client,rows);
    featuresByModelType.set(modelType,new Map(rows.map((row)=>[row.ticker,row])));
  }
  let inserted=0,unchanged=0; const skipped=[],usedFallbacks=[];
  const fallbackCache=new Map();
  for(const m of models){
    const ticker=m.metadata.ticker;
    const row=featuresByModelType.get(m.model_type)?.get(ticker);
    if(!row) { skipped.push({ticker,horizon:m.horizon_days,reason:'missing_latest_row'});continue; }
    let missing=m.metadata.model.featureNames.filter(name=>row[name]===null||row[name]===undefined||row[name]===''||!Number.isFinite(Number(row[name])));
    if(missing.some(name=>Object.hasOwn(FEATURE_FALLBACK_LIMITS,name))){
      const date=row.trade_date instanceof Date?row.trade_date.toISOString().slice(0,10):String(row.trade_date).slice(0,10);
      const key=`${ticker}|${date}`;
      if(!fallbackCache.has(key)){
        const history=(await client.query(`select to_jsonb(feature) as values
          from stock_feature_daily feature where feature.ticker=$1 and feature.trade_date<=$2::date
          order by feature.trade_date desc limit 4`,[ticker,date])).rows.reverse().map(item=>item.values);
        const fills=fillBoundedFeatureGaps(history).filter(item=>item.tradeDate===date);
        fallbackCache.set(key,{values:history.at(-1)?.trade_date===date?history.at(-1):null,fills});
      }
      const fallback=fallbackCache.get(key);
      for(const name of missing){
        if(!Object.hasOwn(FEATURE_FALLBACK_LIMITS,name))continue;
        const value=fallback.values?.[name];
        if(value===null||value===undefined||value===''||!Number.isFinite(Number(value)))continue;
        row[name]=value;
        const sourceDate=fallback.fills.find(item=>item.feature===name)?.sourceDate;
        if(sourceDate)usedFallbacks.push({ticker,horizon:m.horizon_days,feature:name,sourceDate});
      }
      missing=m.metadata.model.featureNames.filter(name=>row[name]===null||row[name]===undefined||row[name]===''||!Number.isFinite(Number(row[name])));
    }
    if(missing.length) { skipped.push({ticker,horizon:m.horizon_days,reason:'missing_latest_features',features:missing});continue; }
    const probability=Math.max(.0001,Math.min(.9999,predictProbability(m.metadata.model,row)));
    const targetDate=getKrxTargetDate(row.trade_date,m.horizon_days);
    const saved=await client.query(`
      insert into individual_stock_model_prediction_daily
        (prediction_date,target_date,ticker,horizon_days,model_version,probability)
      values($1,$2,$3,$4,$5,$6)
      on conflict (prediction_date,ticker,horizon_days,model_version)
      do nothing
    `,[row.trade_date,targetDate,ticker,m.horizon_days,m.model_version,probability]);
    inserted+=saved.rowCount; unchanged+=saved.rowCount===0?1:0;
  }
  const missingTargets=(await client.query(`
    select distinct prediction_date::text as prediction_date,horizon_days
    from individual_stock_model_prediction_daily where target_date is null
      and ($1::text is null or ticker in (select ticker from industry_selected_stock_daily
        where naver_sector=$1 and trade_date=(select max(trade_date) from industry_selected_stock_daily)))
  `,[requestedSector])).rows;
  for(const item of missingTargets){
    const targetDate=getKrxTargetDate(item.prediction_date,item.horizon_days);
    await client.query(`update individual_stock_model_prediction_daily
      set target_date=$3 where prediction_date=$1::date and horizon_days=$2 and target_date is null
        and ($4::text is null or ticker in (select ticker from industry_selected_stock_daily
          where naver_sector=$4 and trade_date=(select max(trade_date) from industry_selected_stock_daily)))`,
      [item.prediction_date,item.horizon_days,targetDate,requestedSector]);
  }
  const partial=skipped.length>0||models.length===0;
  console.log(JSON.stringify({status:partial?'partial':'ok',latestModels:models.length,predictions:inserted,unchanged,skipped,
    fallbackCount:usedFallbacks.length,fallbackSample:usedFallbacks.slice(0,12),targetDateGroupsBackfilled:missingTargets.length}));
  if(partial) process.exitCode=1;
} finally {client.release(); await pool.end();}
