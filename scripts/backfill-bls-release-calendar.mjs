import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchText } from "./lib/http.mjs";

const BLS_BASE_URL = getEnv("BLS_RELEASE_SCHEDULE_BASE_URL", "https://www.bls.gov/schedule");
const INDICATORS = new Map([
  ["Consumer Price Index", "us_cpi_yoy"],
  ["Employment Situation", "us_unemployment_rate"],
  ["Producer Price Index", "us_ppi_yoy"],
]);

function parseArguments() {
  const get = (name, fallback) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  return { from: get("from", "2024-01-01"), to: get("to", new Date().toISOString().slice(0, 10)) };
}

function parseEvents(html, year, pageMonth, sourceUrl) {
  const events = [];
  for (const match of html.matchAll(/<td[^>]*id="d(\d{2})(\d{2})"[^>]*>([\s\S]*?)<\/td>/gi)) {
    const month = Number(match[1]);
    const day = Number(match[2]);
    const cell = match[3];
    const time = cell.match(/(\d{2}:\d{2})\s*(AM|PM)/i);
    const eventYear = month < pageMonth - 6 ? year + 1 : year;
    const hour = time ? (() => {
      const [rawHour, minute] = time[1].split(":").map(Number);
      return `${String((rawHour % 12) + (/PM/i.test(time[2]) ? 12 : 0)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    })() : "08:30";
    const date = `${eventYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    for (const [eventName, indicatorKey] of INDICATORS.entries()) {
      if (!cell.includes(eventName)) continue;
      events.push({
        providerEventKey: `bls-${indicatorKey}-${date}`,
        scheduledAt: `${date}T${hour}:00-04:00`,
        indicatorKey,
        eventName,
        sourceUrl,
      });
    }
  }
  return events;
}

function monthRange(from, to) {
  const start = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  const end = new Date(`${to.slice(0, 7)}-01T00:00:00Z`);
  const months = [];
  for (const date = start; date <= end; date.setUTCMonth(date.getUTCMonth() + 1)) {
    months.push({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 });
  }
  return months;
}

async function run() {
  const args = parseArguments();
  const headers = { "User-Agent": "stock_anal/1.0 macro calendar collector" };
  const events = [];
  const failures = [];

  for (const { year, month } of monthRange(args.from, args.to)) {
    const sourceUrl = `${BLS_BASE_URL}/${year}/${String(month).padStart(2, "0")}_sched.htm`;
    try {
      events.push(...parseEvents(await fetchText(sourceUrl, { headers }), year, month, sourceUrl));
    } catch (error) {
      failures.push({ year, month, error: error instanceof Error ? error.message : String(error) });
    }
  }

  const deduped = [...new Map(events.map((event) => [event.providerEventKey, event])).values()]
    .filter((event) => event.scheduledAt.slice(0, 10) >= args.from && event.scheduledAt.slice(0, 10) <= args.to);

  await withClient(async (client) => {
    await client.query(
      `delete from macro_release_event where provider_event_key like 'bls-%' and scheduled_at::date between $1::date and $2::date`,
      [args.from, args.to],
    );
    for (const event of deduped) {
      await client.query(
        `insert into macro_release_event (
          provider_event_key, scheduled_at, country_code, indicator_key, event_name,
          importance, release_status, source_url, source_name, collected_at
        ) values ($1, $2::timestamp, 'US', $3, $4, 'high', 'scheduled', $5, 'U.S. Bureau of Labor Statistics', current_timestamp)`,
        [event.providerEventKey, event.scheduledAt, event.indicatorKey, event.eventName, event.sourceUrl],
      );
    }
  });

  console.log(JSON.stringify({ status: "ok", from: args.from, to: args.to, eventCount: deduped.length, failures }, null, 2));
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(closePool);
