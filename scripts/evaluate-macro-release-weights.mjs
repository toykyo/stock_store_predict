import { mkdir, writeFile } from 'node:fs/promises';
import { closePool, withClient } from './lib/db.mjs';
import { RELEASE_INDICATORS, TIME_PROFILES } from './lib/macro-release-signals.mjs';
import { splitIndices, standardize, factorize, fit, predict, emptyMetrics, addMetric, metrics } from './lib/release-ridge.mjs';
import { forwardPriceWindow, PRICE_JUMP_THRESHOLD } from './lib/price-quality.mjs';

const runId = `release-weights-${Date.now()}`;
const keys = RELEASE_INDICATORS.map(d => d.key);
const featureKeys = keys.flatMap(key => [`${key}_present`, `${key}_surprise`]);
const configs = Object.keys(TIME_PROFILES).flatMap(profile => [0.1, 1].map(penalty => ({profile, penalty})));
try {
  await withClient(async client => {
    await client.query("set statement_timeout='120s'");
    const {rows: days} = await client.query('select trade_date::text,signals from macro_release_signal_daily order by trade_date');
    if (days.length < 250) throw new Error('At least 250 price sessions are required');
    const dateIndex = new Map(days.map((d, i) => [d.trade_date, i]));
    const config = {keys, featureKeys, configs, horizons:[1,5], splits:'60/20/20 chronological; labels purged at boundaries',
      experimentVersion:3,holdoutStatus:'exploratory reuse after implementation correction; fresh forward validation required',
      priceQualityRule:'Exclude target windows with abnormal adjacent close jumps from both baseline and candidate; preserve raw DB prices',
      priceJumpThreshold:PRICE_JUMP_THRESHOLD,
      firstDate:days[0].trade_date,lastDate:days.at(-1).trade_date,
      baseline:'per-stock historical mean return (not the production logistic model)',
      limitations:['Historical CSV assumed to contain original release values; vintages not independently proven',
        'Raw close returns may contain corporate-action effects; no adjusted-close guarantee',
        'No transaction costs, financial filters, or causal interpretation; no production promotion']};
    await client.query(`insert into macro_release_weight_experiment(run_id,status,config,report) values($1,'running',$2,'{}')`,[runId,JSON.stringify(config)]);
    const excludedWindows = [];
    const experiments = [1,5].map(horizon => {
      const split = splitIndices(days.length,horizon);
      return {horizon,split, eligible:0,excludedPriceWindows:0,baseline:emptyMetrics(),
        candidates:configs.map(c => {
          const raw = days.map(d => keys.flatMap(key => {
            const s = d.signals[key];
            const timeWeight = s ? TIME_PROFILES[c.profile](s.ageTradingDays) : 0;
            return [timeWeight, s ? Number(s.surprise) * timeWeight : 0];
          }));
          return {...c, ...standardize(raw,split.train), validation:emptyMetrics(),cache:new Map()};
        }),stocks:[]};
    });
    const {rows: tickers} = await client.query('select distinct ticker from stock_daily_snapshot order by ticker');
    for (let offset=0; offset<tickers.length; offset+=100) {
      const batch = tickers.slice(offset,offset+100).map(t=>t.ticker);
      const {rows: prices} = await client.query(`select ticker,trade_date::text,close_price::float8 as price
        from stock_daily_snapshot where ticker=any($1::text[]) and trade_date between $2::date and $3::date order by ticker,trade_date`,
      [batch,days[0].trade_date,days.at(-1).trade_date]);
      const grouped = new Map(batch.map(t=>[t,Array(days.length).fill(null)]));
      for (const r of prices) { const i=dateIndex.get(r.trade_date); if(i!==undefined && r.price>0) grouped.get(r.ticker)[i]=r.price; }
      for (const [ticker,p] of grouped) for (const ex of experiments) {
        // Require every intervening session: do not bridge missing or suspended price rows.
        const targets = p.map((_,i)=>{
          const result = forwardPriceWindow(p,i,ex.horizon);
          if(result.reason === 'abnormal_price_jump') {
            ex.excludedPriceWindows++;
            excludedWindows.push({ticker,horizon:ex.horizon,predictionDate:days[i].trade_date,
              jumpDate:days[result.index].trade_date,reason:result.reason,
              previousPrice:result.previousPrice,price:result.price,change:result.change});
          }
          return result.value;
        });
        const train=ex.split.train.filter(i=>targets[i]!==null), validation=ex.split.validation.filter(i=>targets[i]!==null);
        const test=ex.split.test.filter(i=>targets[i]!==null);
        if(train.length<120 || validation.length<30 || test.length<30) continue;
        ex.eligible++;
        const mean=train.reduce((sum,i)=>sum+targets[i],0)/train.length;
        for(const i of validation) addMetric(ex.baseline,targets[i],mean);
        const mask=train.join(',');
        const weights=ex.candidates.map(c=>{
          let l=c.cache.get(mask);
          if(!l) { l=factorize(c.rows,train,c.penalty); if(c.cache.size>64)c.cache.clear(); c.cache.set(mask,l); }
          const b=fit(c.rows,train,targets,l);
          for(const i of validation)addMetric(c.validation,targets[i],predict(c.rows[i],b));
          return b;
        });
        ex.stocks.push({ticker,mean,weights,trainCount:train.length,validationCount:validation.length,
          test:test.map(i=>[i,targets[i]])});
      }
      console.log(JSON.stringify({runId,processed:Math.min(offset+100,tickers.length),total:tickers.length,eligible:experiments.map(e=>e.eligible)}));
      await client.query('update macro_release_weight_experiment set report=$2 where run_id=$1',
        [runId,JSON.stringify({processed:Math.min(offset+100,tickers.length),total:tickers.length,heartbeat:new Date().toISOString()})]);
    }
    const results=[];
    for(const ex of experiments) {
      if(!ex.eligible)throw new Error('No eligible stocks');
      const winner=ex.candidates.reduce((best,c,i)=>c.validation.squaredError<ex.candidates[best].validation.squaredError?i:best,0);
      const chosen=ex.candidates[winner], baselineTest=emptyMetrics(), candidateTest=emptyMetrics();
      const daily=new Map();
      for(const stock of ex.stocks) {
        const ownBase=emptyMetrics(),ownEvent=emptyMetrics(), b=stock.weights[winner];
        for(const [i,y] of stock.test) {
          const estimate=predict(chosen.rows[i],b);
          addMetric(baselineTest,y,stock.mean); addMetric(candidateTest,y,estimate);
          addMetric(ownBase,y,stock.mean); addMetric(ownEvent,y,estimate);
          if(!daily.has(i))daily.set(i,{baseline:emptyMetrics(),candidate:emptyMetrics()});
          addMetric(daily.get(i).baseline,y,stock.mean); addMetric(daily.get(i).candidate,y,estimate);
        }
        await client.query(`insert into stock_macro_release_weight(run_id,ticker,horizon,model,validation) values($1,$2,$3,$4,$5)`,
          [runId,stock.ticker,ex.horizon,JSON.stringify({profile:chosen.profile,penalty:chosen.penalty,keys:featureKeys,
            intercept:b[0],coefficients:b.slice(1),mean:chosen.mean,scale:chosen.scale,active:chosen.active,enabled:false}),
          JSON.stringify({trainCount:stock.trainCount,validationCount:stock.validationCount,baseline:metrics(ownBase),candidate:metrics(ownEvent)})]);
      }
      results.push({horizon:ex.horizon,eligibleStocks:ex.eligible,
        excludedPriceWindows:ex.excludedPriceWindows,
        trainLastInput:days[ex.split.train.at(-1)].trade_date,validationStart:days[ex.split.trainEnd].trade_date,testStart:days[ex.split.testStart].trade_date,
        validationBaseline:metrics(ex.baseline),grid:ex.candidates.map(c=>({profile:c.profile,penalty:c.penalty,...metrics(c.validation)})),
        selected:{profile:chosen.profile,penalty:chosen.penalty},testBaseline:metrics(baselineTest),testCandidate:metrics(candidateTest),
        testDates:daily.size,improvedMseDates:[...daily.values()].filter(d=>d.candidate.squaredError<d.baseline.squaredError).length,
        validationImproved:chosen.validation.squaredError<ex.baseline.squaredError,productionEnabled:false});
    }
    const report={runId,status:'complete',config,results,excludedWindows};
    await client.query(`update macro_release_weight_experiment set status='complete',report=$2 where run_id=$1`,[runId,JSON.stringify(report)]);
    await mkdir('artifacts/release-weights',{recursive:true});
    await writeFile(`artifacts/release-weights/${runId}.json`,JSON.stringify(report,null,2));
    console.log(JSON.stringify({...report,excludedWindows:excludedWindows.length},null,2));
  });
} catch(error) {
  await withClient(c=>c.query(`update macro_release_weight_experiment set status='failed',report=$2 where run_id=$1`,
    [runId,JSON.stringify({error:String(error.message)})])).catch(()=>{});
  console.error(error);process.exitCode=1;
} finally { await closePool(); }
