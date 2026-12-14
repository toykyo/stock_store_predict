import {readFile} from 'node:fs/promises';
import {closePool,withClient} from './lib/db.mjs';
import {GROUP_BY_KEY,TAXONOMY_VERSION} from './config/model-industries.mjs';
import {ensureModelIndustrySchema} from './repositories/model-industries.mjs';
const path=process.argv[2];
if(!path) throw Error('Usage: node --env-file=.env scripts/import-model-industries.mjs reviewed.json');
const rows=JSON.parse(await readFile(path,'utf8'));
if(!Array.isArray(rows)||!rows.length) throw Error('Expected a nonempty JSON array');
const seen=new Set();
for(const r of rows){
 if(typeof r.ticker!=='string'||seen.has(r.ticker)||!GROUP_BY_KEY.has(r.groupKey)||!r.sourceUrl||!r.note)throw Error('Each unique ticker requires valid groupKey, sourceUrl and note');
 if(!/^https?:\/\//.test(r.sourceUrl)||!Array.isArray(r.tags??[])||!(r.tags??[]).every(t=>typeof t==='string'))throw Error('Invalid evidence URL or tags');
 seen.add(r.ticker);
}
try{await withClient(async c=>{
 await c.query('begin');
 try{
  await c.query("select pg_advisory_xact_lock(hashtext('model-industries-v1'))");await ensureModelIndustrySchema(c);
  let inserted=0;
  for(const r of rows){const g=GROUP_BY_KEY.get(r.groupKey);
   const evidence=JSON.stringify({source:'MANUAL_REVIEW',url:r.sourceUrl,note:r.note});
   const result=await c.query(`insert into stock_model_industry_history(ticker,taxonomy_version,industry_key,group_key,status,tags,evidence)
    select $1::varchar,$2::text,$3::text,$4::text,'classified',$5::jsonb,$6::jsonb where not exists (
     select 1 from stock_model_industry_current where ticker=$1::varchar and group_key=$4::text and tags=$5::jsonb and evidence=$6::jsonb)`,
    [r.ticker,TAXONOMY_VERSION,g.industryKey,g.key,JSON.stringify(r.tags??[]),evidence]);
   inserted+=result.rowCount;
  }
  await c.query('commit');console.log(JSON.stringify({inserted}));
 }catch(e){await c.query('rollback');throw e;}
});}finally{await closePool();}
