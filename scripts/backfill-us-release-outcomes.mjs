import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchJson } from "./lib/http.mjs";

const SERIES = {
  us_cpi_yoy: { id: getEnv("FRED_US_CPI_SERIES_ID", "CPIAUCSL"), yoy: true, tolerance: 0.1 },
  us_unemployment_rate: { id: getEnv("FRED_US_UNEMPLOYMENT_SERIES_ID", "UNRATE"), yoy: false, tolerance: 0.1 },
};

async function fetchSeries(seriesId) {
  const url = new URL(`${getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred")}/series/observations`);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", getEnv("FRED_API_KEY"));
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", "2023-01-01");
  url.searchParams.set("observation_end", new Date().toISOString().slice(0, 10));
  const payload = await fetchJson(url.toString());
  return (payload.observations ?? []).filter((row) => row.value !== ".").map((row) => ({ date: row.date, value: Number(row.value) })).filter((row) => Number.isFinite(row.value));
}

function valueAtRelease(observations, scheduledAt, yoy) {
  const releaseDate = String(scheduledAt).slice(0, 10);
  let index = -1;
  for (let cursor = 0; cursor < observations.length; cursor += 1) {
    if (observations[cursor].date < releaseDate) index = cursor;
    else break;
  }
  if (index < 0) return null;
  if (!yoy) return { actual: observations[index].value, previous: observations[index - 1]?.value ?? null };
  if (index < 12) return null;
  const actualBase = observations[index].value;
  const priorYear = observations[index - 12].value;
  const actual = priorYear === 0 ? null : (actualBase / priorYear - 1) * 100;
  const previousBase = observations[index - 1]?.value;
  const previousYear = observations[index - 13]?.value;
  const previous = previousBase === undefined || previousYear === undefined || previousYear === 0 ? null : (previousBase / previousYear - 1) * 100;
  return actual === null ? null : { actual, previous };
}

function outcome(actual, previous, tolerance) {
  if (previous === null) return "in_line";
  if (actual > previous + tolerance) return "above";
  if (actual < previous - tolerance) return "below";
  return "in_line";
}

async function run() {
  const observations = Object.fromEntries(await Promise.all(Object.entries(SERIES).map(async ([key, config]) => [key, await fetchSeries(config.id)])));
  const result = await withClient(async (client) => {
    const { rows: events } = await client.query(`select release_event_id, indicator_key, scheduled_at from macro_release_event where scheduled_at < current_timestamp and indicator_key = any($1::varchar[]) and consensus_value is null and consensus_source is distinct from 'Forex Factory CSV import'`, [Object.keys(SERIES)]);
    let updated = 0;
    for (const event of events) {
      const config = SERIES[event.indicator_key];
      const values = valueAtRelease(observations[event.indicator_key], event.scheduled_at, config.yoy);
      if (!values) continue;
      await client.query(`update macro_release_event set actual_value=$2, previous_value=$3, outcome_class=$4, release_status='released', collected_at=current_timestamp where release_event_id=$1 and consensus_value is null and consensus_source is distinct from 'Forex Factory CSV import'`, [event.release_event_id, values.actual, values.previous, outcome(values.actual, values.previous, config.tolerance)]);
      updated += 1;
    }
    return { eventCount: events.length, updated };
  });
  console.log(JSON.stringify({ status: "ok", ...result }, null, 2));
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(closePool);
