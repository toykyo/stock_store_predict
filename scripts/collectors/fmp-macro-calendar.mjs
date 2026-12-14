import { getEnv } from "../lib/env.mjs";
import { sleep } from "../lib/http.mjs";

const DEFAULT_BASE_URL = "https://financialmodelingprep.com/stable";
const DEFAULT_ENDPOINT = "/economic-calendar";

const INDICATORS = [
  { key: "us_cpi_yoy", tolerance: 0.1, matches: (event) => /consumer price index|\bcpi\b/i.test(event) && !/core/i.test(event) },
  { key: "us_ppi_yoy", tolerance: 0.1, matches: (event) => /producer price index|\bppi\b/i.test(event) && !/core/i.test(event) },
  { key: "us_unemployment_rate", tolerance: 0.1, matches: (event) => /unemployment rate/i.test(event) },
  { key: "us_fed_funds_rate", tolerance: 0.01, matches: (event) => /interest rate decision|fed funds rate|federal reserve.*rate/i.test(event) },
];

function parseNumeric(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const matched = String(value).trim().replaceAll(",", "").match(/^(-?\d+(?:\.\d+)?)([KMB])?%?$/i);
  if (!matched) return null;
  const base = Number(matched[1]);
  if (!Number.isFinite(base)) return null;
  const multiplier = { K: 1_000, M: 1_000_000, B: 1_000_000_000 }[matched[2]?.toUpperCase()] ?? 1;
  return base * multiplier;
}

function dateKey(value) {
  return String(value ?? "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

function classifyOutcome(actual, consensus, tolerance) {
  if (actual === null || consensus === null) return null;
  if (actual > consensus + tolerance) return "above";
  if (actual < consensus - tolerance) return "below";
  return "in_line";
}

export function normalizeFmpCalendarRows(rows) {
  const normalized = [];
  for (const row of rows ?? []) {
    const country = String(row.country ?? "").trim().toLowerCase();
    if (!["us", "united states", "united states of america"].includes(country)) continue;
    const eventName = String(row.event ?? "").trim();
    const indicator = INDICATORS.find((candidate) => candidate.matches(eventName));
    const scheduledDate = dateKey(row.date);
    if (!indicator || !scheduledDate) continue;
    const actual = parseNumeric(row.actual);
    const consensus = parseNumeric(row.estimate ?? row.consensus ?? row.forecast);
    normalized.push({
      countryCode: "US",
      indicatorKey: indicator.key,
      eventName,
      scheduledDate,
      actual,
      previous: parseNumeric(row.previous),
      consensus,
      outcomeClass: classifyOutcome(actual, consensus, indicator.tolerance),
    });
  }
  return normalized;
}

function toFmpUrl(from, to) {
  const baseUrl = getEnv("FMP_BASE_URL", DEFAULT_BASE_URL).replace(/\/$/, "");
  const endpoint = getEnv("FMP_ECONOMIC_CALENDAR_ENDPOINT", DEFAULT_ENDPOINT);
  const url = new URL(`${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("apikey", getEnv("FMP_API_KEY", ""));
  return url;
}

export async function fetchFmpMacroCalendarRows({ from, to }) {
  if (!getEnv("FMP_API_KEY", "").trim()) throw new Error("Missing required environment variable: FMP_API_KEY");
  const response = await fetch(toFmpUrl(from, to), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`FMP economic calendar request failed with HTTP ${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload)) throw new Error("FMP economic calendar returned a non-array response");
  return normalizeFmpCalendarRows(payload);
}

export async function fetchFmpMacroCalendarRanges({ from, to, maxRangeDays = 85 }) {
  const rows = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const finalDate = new Date(`${to}T00:00:00Z`);
  const requestIntervalMs = Number(getEnv("FMP_MACRO_CALENDAR_REQUEST_INTERVAL_MS", "300"));
  while (cursor <= finalDate) {
    const end = new Date(cursor);
    end.setUTCDate(end.getUTCDate() + maxRangeDays - 1);
    if (end > finalDate) end.setTime(finalDate.getTime());
    rows.push(...(await fetchFmpMacroCalendarRows({ from: cursor.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) })));
    cursor.setUTCDate(cursor.getUTCDate() + maxRangeDays);
    await sleep(requestIntervalMs);
  }
  return rows;
}
