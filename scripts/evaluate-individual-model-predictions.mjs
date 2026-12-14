import pg from 'pg';
import { requireEnv } from './lib/env.mjs';
import { evaluateMaturedPredictions } from '../../forex-factory-collector/model_feedback.mjs';
const c=new pg.Client({connectionString:requireEnv('DATABASE_URL')});
try { await c.connect(); await c.query('begin');
  const result=await evaluateMaturedPredictions(c);
  await c.query('commit'); console.log(JSON.stringify({status:'ok',...result}));
} catch(error) { await c.query('rollback').catch(()=>{});console.error(error);process.exitCode=1; }
finally { await c.end(); }
