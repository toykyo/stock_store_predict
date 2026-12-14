import { closePool, withClient } from './lib/db.mjs';
import { readText } from './lib/files.mjs';
try { const sql=await readText('sql/002_individual_model_horizons.sql'); await withClient(c=>c.query(sql)); console.log('Individual horizon schema applied successfully.'); } catch(e){ console.error(e.message); process.exitCode=1; } finally { await closePool(); }
