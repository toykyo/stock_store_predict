import { spawn } from "node:child_process";
import { Pool } from "pg";
import { requireEnv } from "./lib/env.mjs";
const pool=new Pool({connectionString:requireEnv("DATABASE_URL"),max:2});
const requestedNaverSector=process.argv.find(a=>a.startsWith('--naverSector='))?.split('=').slice(1).join('=')??null;
const {rows}=await pool.query(`select distinct on (i.ticker) i.ticker,i.naver_sector,coalesce(c.d1,0) d1,coalesce(c.d5,0) d5,coalesce(c.d20,0) d20,coalesce(c.d60,0) d60,coalesce(c.u1,0) u1,coalesce(c.u5,0) u5,coalesce(c.u20,0) u20,coalesce(c.u60,0) u60 from industry_selected_stock_daily i left join (select ticker,count(*) filter(where stock_return_1d_fwd is not null) d1,count(*) filter(where stock_return_5d_fwd is not null) d5,count(*) filter(where stock_return_20d_fwd is not null) d20,count(*) filter(where stock_return_60d_fwd is not null) d60,count(*) filter(where stock_return_1d_fwd>0) u1,count(*) filter(where stock_return_5d_fwd>0) u5,count(*) filter(where stock_return_20d_fwd>0) u20,count(*) filter(where stock_return_60d_fwd>0) u60 from stock_target_daily group by ticker) c on c.ticker=i.ticker where i.trade_date=(select max(trade_date) from industry_selected_stock_daily) and ($1::text is null or i.naver_sector=$1) order by i.ticker,i.naver_sector`,[requestedNaverSector]);
await pool.end();
const limit=Number(process.env.INDUSTRY_MODEL_CONCURRENCY||2); let next=0, completed=0, failed=0;
const horizons=["stock_1d","stock","stock_20d","stock_60d"];
async function worker(){
  while(next<rows.length){
    const row=rows[next++];
    for(const modelType of horizons){
      const key=modelType==='stock_1d'?'d1':modelType==='stock_20d'?'d20':modelType==='stock_60d'?'d60':'d5';
      const upKey=modelType==='stock_1d'?'u1':modelType==='stock_20d'?'u20':modelType==='stock_60d'?'u60':'u5';
      const samples=Number(row[key]),up=Number(row[upKey]),down=samples-up;
      if(samples<120||up<20||down<20){
        console.log(`(${completed+1} / ${rows.length}) ${row.naver_sector} : ${row.ticker} = fallback (${modelType}, samples:${samples}, up:${up}, down:${down})`);
        continue;
      }
      const result=await new Promise(resolve=>{
        const child=spawn(process.execPath,["scripts/train-baseline-models.mjs",`--modelType=${modelType}`,`--ticker=${row.ticker}`,`--naverSector=${row.naver_sector}`],{stdio:["ignore","ignore","pipe"],env:process.env});
        let errorText="";
        child.stderr.on("data",chunk=>{errorText+=chunk.toString(); if(errorText.length>1600) errorText=errorText.slice(-1600);});
        child.on("exit",code=>resolve({code,errorText}));
      });
      if(result.code!==0){failed++;console.log(`(${completed+1} / ${rows.length}) ${row.naver_sector} : ${row.ticker} ${modelType} = 실패 ${result.errorText.trim()}`);}
    }
    completed++;
    const pct=((completed/rows.length)*100).toFixed(1);
    console.log(`(${completed} / ${rows.length}) ${row.naver_sector} : ${row.ticker} = ${pct}%`);
  }
}
await Promise.all(Array.from({length:Math.min(limit,rows.length)},worker));
console.log(JSON.stringify({status:failed?"partial":"ok",selectedStocks:rows.length,completed,failed,concurrency:limit}));
if(failed) process.exitCode=1;
