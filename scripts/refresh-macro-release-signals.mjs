import { readFile } from 'node:fs/promises';
import { closePool, withClient } from './lib/db.mjs';
import { buildReleaseDays, matchRelease, releaseNumber, releaseOutcome, utcRelease } from './lib/macro-release-signals.mjs';

const backfill = process.argv.includes('--backfill');
try {
  await withClient(async (client) => {
    await client.query("set statement_timeout = '120s'");
    await client.query("set lock_timeout = '5s'");
    await client.query(await readFile('sql/macro-release-signals.sql', 'utf8'));
    await client.query('begin');
    try {
      await client.query('select pg_advisory_xact_lock(739103)');
      const {rows: raw} = await client.query(`select raw_import_id, event_date::text, event_time, currency_code, event_name,
        actual_text, forecast_text, raw_payload, imported_at::text
        from macro_calendar_external_import_raw where source_name='forex_factory_csv' order by raw_import_id`);
      let inserted = 0, missingPair = 0, mapped = 0;
      for (const row of raw) {
        const mapping = matchRelease(row.currency_code, row.event_name);
        const released = utcRelease(row.event_date, row.event_time, row.raw_payload.timezone ?? 'UTC');
        if (!mapping || !released) continue;
        mapped++;
        const actual = releaseNumber(row.actual_text), forecast = releaseNumber(row.forecast_text);
        if (actual === null || forecast === null) { missingPair++; continue; }
        // Only an explicit historical bootstrap may assign publication-time availability.
        // Subsequent revisions use server receipt time and never rewrite old observations.
        const result = await client.query(`insert into macro_release_observation
          (indicator_key,country_code,event_name,released_at,available_at,raw_import_id,
           actual_value,forecast_value,surprise_value,outcome_class,availability_basis)
          select $1,$2,$3,$4::timestamptz,
            case when $9::boolean and not exists (select 1 from macro_release_observation where indicator_key=$1 and released_at=$4::timestamptz)
              then $4::timestamptz else greatest($4::timestamptz,current_timestamp) end,
            $5,$6::numeric,$7::numeric,$6::numeric-$7::numeric,$8,
            case when $9::boolean and not exists (select 1 from macro_release_observation where indicator_key=$1 and released_at=$4::timestamptz)
              then 'trusted_historical_csv' else 'received_at' end
          on conflict (indicator_key,released_at,raw_import_id) do nothing`,
        [mapping.key,mapping.country,row.event_name,released,row.raw_import_id,actual,forecast,releaseOutcome(actual,forecast),backfill]);
        inserted += result.rowCount;
      }
      const {rows: observations} = await client.query(`select observation_id,indicator_key,released_at,available_at,
        actual_value::float8,forecast_value::float8,surprise_value::float8,outcome_class from macro_release_observation order by available_at,observation_id`);
      const {rows: calendar} = await client.query(`select distinct trade_date::text from stock_daily_snapshot where trade_date <= (current_timestamp at time zone 'Asia/Seoul')::date order by trade_date`);
      const days = buildReleaseDays(calendar.map((r) => r.trade_date), observations);
      for (const day of days) {
        await client.query(`insert into macro_release_signal_daily(trade_date,cutoff_at,signals) values($1,$2,$3::jsonb)
          on conflict(trade_date) do update set cutoff_at=excluded.cutoff_at,signals=excluded.signals,updated_at=current_timestamp`,
        [day.trade_date,day.cutoff_at,JSON.stringify(day.signals)]);
      }
      await client.query('commit');
      console.log(JSON.stringify({status:'ok',backfill,mapped,missingPair,inserted,observations:observations.length,dates:days.length,
        firstDate:days[0]?.trade_date,lastDate:days.at(-1)?.trade_date,indicators:[...new Set(observations.map((o)=>o.indicator_key))]},null,2));
    } catch(error) { await client.query('rollback'); throw error; }
  });
} catch(error) { console.error(error); process.exitCode=1; } finally { await closePool(); }
