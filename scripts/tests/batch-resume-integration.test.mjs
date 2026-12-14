import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

const runFile=promisify(execFile);
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const directory=await mkdtemp(path.join(os.tmpdir(),'batch-resume-fixture-'));
const runId='backfill-999999999';
const artifact=path.join(directory,`${runId}.json`);
const payload={checkpoint_version:1,run_status:'failed',run_id:runId,mode:'backfill',
  selected_steps:['validate_trade_date'],started_at:new Date().toISOString(),sources:{},targets:[{
    trade_date:'2026-12-04',skipped:false,reason:null,business_day_check:{available:true,isBusinessDay:true},
    steps:[{step_name:'validate_trade_date',step_order:1,status:'failed',started_at:null,finished_at:null,notes:'simulated failure'}],
  }]};
try{
  await writeFile(artifact,JSON.stringify(payload),'utf8');
  const options={cwd:repository,env:{...process.env,BATCH_OUTPUT_DIR:directory,DATABASE_URL:'',
    BATCH_AUTO_RESUME_RETRIES:'0',BATCH_TARGET_DELAY_MS:'0'}};
  const first=await runFile(process.execPath,['scripts/run-krx-batch.mjs','--resume-latest'],options);
  assert.match(first.stdout,/resuming 2026-12-04 at validate_trade_date/);
  const resumed=JSON.parse(await readFile(artifact,'utf8'));
  assert.equal(resumed.run_status,'complete');
  assert.equal(resumed.targets[0].steps[0].status,'completed');
  resumed.run_status='running';
  resumed.targets[0].steps[0].status='running';
  await writeFile(artifact,JSON.stringify(resumed),'utf8');
  const interrupted=await runFile(process.execPath,['scripts/run-krx-batch.mjs','--resume-latest'],options);
  assert.match(interrupted.stdout,/resuming 2026-12-04 at validate_trade_date/);
  assert.equal(JSON.parse(await readFile(artifact,'utf8')).run_status,'complete');
  const second=await runFile(process.execPath,['scripts/run-krx-batch.mjs','--resume-latest'],options);
  assert.match(second.stdout,/no incomplete checkpoint/);
  console.log('PASS: failed and interrupted checkpoints resume and remain complete');
}finally{
  await unlink(artifact).catch(()=>{});
  await rmdir(directory).catch(()=>{});
}
