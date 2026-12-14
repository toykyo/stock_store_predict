import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';

const runFile = promisify(execFile);
const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const directory = await mkdtemp(path.join(os.tmpdir(), 'batch-auto-retry-fixture-'));

try {
  const preloader = path.join(directory, 'mock-krx.mjs');
  await writeFile(preloader, `let requests = 0;
globalThis.fetch = async (url) => {
  requests += 1;
  if (requests === 1) return new Response('temporary outage', { status: 503 });
  const rows = String(url).endsWith('/kospi')
    ? [{ ISU_SRT_CD: '005930', ISU_CD: 'KR7005930003', MKT_TP_NM: 'KOSPI', ISU_NM: 'Samsung Electronics' }]
    : [];
  return new Response(JSON.stringify({ OutBlock_1: rows }), {
    status: 200, headers: { 'Content-Type': 'application/json' }
  });
};
`, 'utf8');

  const { stdout, stderr } = await runFile(process.execPath, [
    '--import', pathToFileURL(preloader).href,
    'scripts/run-krx-batch.mjs',
    '--mode', 'backfill', '--from', '2026-12-04', '--to', '2026-12-04',
    '--steps', 'sync_stock_master',
  ], {
    cwd: repository,
    env: {
      ...process.env,
      DATABASE_URL: '',
      BATCH_OUTPUT_DIR: directory,
      BATCH_AUTO_RESUME_RETRIES: '1',
      BATCH_AUTO_RESUME_BACKOFF_MS: '0',
      BATCH_TARGET_DELAY_MS: '0',
      KRX_API_KEY: 'test',
      KRX_STOCK_MASTER_KOSPI_URL: 'https://example.test/kospi',
      KRX_STOCK_MASTER_KOSDAQ_URL: 'https://example.test/kosdaq',
      KRX_TRANSIENT_RETRY_COUNT: '0',
      KRX_EMPTY_RETRY_COUNT: '0',
    },
  });
  assert.match(stderr, /retrying from failed step/);
  assert.match(stdout, /sync_stock_master \(completed\)/);
  const artifacts = (await readdir(directory)).filter((name) => /^backfill-\d+\.json$/.test(name));
  assert.equal(artifacts.length, 1);
  const payload = JSON.parse(await readFile(path.join(directory, artifacts[0]), 'utf8'));
  assert.equal(payload.run_status, 'complete');
  assert.equal(payload.resume_attempts, 1);
  assert.equal(payload.targets[0].steps.find((step) => step.step_name === 'sync_stock_master').status, 'completed');
  console.log('PASS: transient KRX failure resumes within the same batch run');
} finally {
  await rm(directory, { recursive: true, force: true });
}
