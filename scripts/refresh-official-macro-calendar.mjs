import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchText } from "./lib/http.mjs";

const FOMC_URL = getEnv("FED_FOMC_CALENDAR_URL", "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm");
const BLS_BASE_URL = getEnv("BLS_RELEASE_SCHEDULE_BASE_URL", "https://www.bls.gov/schedule");
const MONTHS = new Map([["January", 1], ["February", 2], ["March", 3], ["April", 4], ["May", 5], ["June", 6], ["July", 7], ["August", 8], ["September", 9], ["October", 10], ["November", 11], ["December", 12]]);

function toText(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseFomcEvents(html) {
  const text = toText(html);
  const yearMatch = text.match(/(20\d{2}) FOMC Meetings([\s\S]*?)(?=20\d{2} FOMC Meetings|Future Year|$)/);
  if (!yearMatch) return [];
  const year = Number(yearMatch[1]);
  const section = yearMatch[2];
  const events = [];
  for (const [monthName, month] of MONTHS.entries()) {
    // FOMC meeting entries are two-day ranges. Requiring the dash excludes
    // nearby minutes-release dates such as "Released February 18, 2026".
    const matched = section.match(new RegExp(`${monthName}\\s+(\\d{1,2})-(\\d{1,2})`, "i"));
    if (!matched) continue;
    const day = Number(matched[2] ?? matched[1]);
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T18:00:00Z`;
    events.push({
      providerEventKey: `fed-fomc-${iso.slice(0, 10)}`,
      scheduledAt: iso,
      countryCode: "US",
      indicatorKey: "us_fed_funds_rate",
      eventName: "FOMC policy decision",
      importance: "high",
      sourceUrl: FOMC_URL,
      sourceName: "Federal Reserve",
    });
  }
  return events;
}

function parseBlsEvents(html, year, pageMonth, sourceUrl) {
  const selected = new Map([
    ["Consumer Price Index", "us_cpi_yoy"],
    ["Employment Situation", "us_unemployment_rate"],
    ["Producer Price Index", "us_ppi_yoy"],
  ]);
  const events = [];
  for (const match of html.matchAll(/<td[^>]*id="d(\d{2})(\d{2})"[^>]*>([\s\S]*?)<\/td>/gi)) {
    const month = Number(match[1]);
    const day = Number(match[2]);
    const cell = match[3];
    const time = cell.match(/(\d{2}:\d{2})\s*(AM|PM)/i);
    for (const [name, indicatorKey] of selected.entries()) {
      if (!cell.includes(name)) continue;
      const eventYear = month < pageMonth - 6 ? year + 1 : year;
      const hour = time ? (() => { const [h, m] = time[1].split(":").map(Number); return `${String((h % 12) + (/PM/i.test(time[2]) ? 12 : 0)).padStart(2, "0")}:${String(m).padStart(2, "0")}`; })() : "08:30";
      const date = `${eventYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      events.push({ providerEventKey: `bls-${indicatorKey}-${date}`, scheduledAt: `${date}T${hour}:00-04:00`, countryCode: "US", indicatorKey, eventName: name, importance: "high", sourceUrl, sourceName: "U.S. Bureau of Labor Statistics" });
    }
  }
  return events;
}

async function upsertEvents(client, events) {
  await client.query(`delete from macro_release_event where provider_event_key like 'fed-fomc-%' or provider_event_key like 'bls-%'`);
  for (const event of events) {
    await client.query(`
      insert into macro_release_event (
        provider_event_key, scheduled_at, country_code, indicator_key, event_name,
        importance, release_status, source_url, source_name, collected_at
      ) values ($1, $2::timestamp, $3, $4, $5, $6, 'scheduled', $7, $8, current_timestamp)
      on conflict (provider_event_key, scheduled_at) do update
      set event_name = excluded.event_name, importance = excluded.importance,
          source_url = excluded.source_url, source_name = excluded.source_name,
          collected_at = current_timestamp
    `, [event.providerEventKey, event.scheduledAt, event.countryCode, event.indicatorKey, event.eventName, event.importance, event.sourceUrl, event.sourceName]);
  }
}

async function main() {
  const headers = { "User-Agent": "stock_anal/1.0 macro calendar collector" };
  const html = await fetchText(FOMC_URL, { headers });
  const fomcEvents = parseFomcEvents(html);
  if (!fomcEvents.length) throw new Error("No FOMC meetings could be parsed from the official calendar.");
  const today = new Date();
  const blsEvents = [];
  for (let offset = 0; offset < 3; offset += 1) {
    const cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 1));
    const year = cursor.getUTCFullYear(); const month = cursor.getUTCMonth() + 1;
    const url = `${BLS_BASE_URL}/${year}/${String(month).padStart(2, "0")}_sched.htm`;
    blsEvents.push(...parseBlsEvents(await fetchText(url, { headers }), year, month, url));
  }
  const events = [...new Map(
    [...fomcEvents, ...blsEvents].map((event) => [`${event.providerEventKey}|${event.scheduledAt}`, event]),
  ).values()];
  await withClient((client) => upsertEvents(client, events));
  console.log(JSON.stringify({ status: "ok", sources: ["Federal Reserve", "U.S. Bureau of Labor Statistics"], eventCount: events.length, events }, null, 2));
}

main().catch((error) => {
  console.error("[official-macro-calendar] refresh failed");
  console.error(error);
  process.exitCode = 1;
}).finally(closePool);
