import {closePool,withClient} from './lib/db.mjs';
import {refreshModelIndustries} from './repositories/model-industries.mjs';
try {await withClient(async client=>{
 await client.query('begin');
 try {await client.query("select pg_advisory_xact_lock(hashtext('model-industries-v1'))");
  const result=await refreshModelIndustries(client);
  const coverage=(await client.query('select status,count(*)::int as stocks from stock_model_industry_current group by status')).rows;
  await client.query('commit');console.log(JSON.stringify({...result,coverage}));
 }catch(e){await client.query('rollback');throw e;}
});}finally{await closePool();}
