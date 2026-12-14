import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { requireEnv } from './lib/env.mjs';

const client = new pg.Client({ connectionString: requireEnv('DATABASE_URL'), connectionTimeoutMillis: 8000, statement_timeout: 15000 });
try {
  await client.connect();
  if (process.argv.includes('--prepare')) {
    const schema = await readFile('sql/001_init_schema.sql', 'utf8');
    const ddl = schema.match(/create table if not exists macro_calendar_external_import_raw \([\s\S]*?\);/);
    if (!ddl) throw new Error('Raw import table DDL not found');
    await client.query("set lock_timeout = '5s'");
    await client.query(ddl[0]);
  }
  const raw = await client.query("select count(*)::int as rows, min(event_date)::text as first_date, max(event_date)::text as last_date from macro_calendar_external_import_raw where source_name = 'forex_factory_csv'");
  const events = await client.query("select indicator_key, outcome_class, count(*)::int as rows, min(scheduled_at)::text as first_release, max(scheduled_at)::text as last_release from macro_release_event where consensus_source = 'Forex Factory CSV import' group by indicator_key, outcome_class order by indicator_key, outcome_class");
  console.log(JSON.stringify({raw: raw.rows, events: events.rows}, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
