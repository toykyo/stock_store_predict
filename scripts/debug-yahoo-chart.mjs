import { fetchJson } from "./lib/http.mjs";

const symbol = process.argv[2] ?? "NVDA";
const baseUrl = process.argv[3] ?? "https://query1.finance.yahoo.com";

const url = new URL(`/v8/finance/chart/${encodeURIComponent(symbol)}`, baseUrl);
url.searchParams.set("interval", "1d");
url.searchParams.set("range", "1mo");
url.searchParams.set("includePrePost", "false");
url.searchParams.set("events", "div,splits");

const payload = await fetchJson(url.toString());
const result = payload?.chart?.result?.[0] ?? null;
const timestamps = result?.timestamp ?? [];
const closes = result?.indicators?.quote?.[0]?.close ?? [];

console.log(JSON.stringify({
  symbol,
  error: payload?.chart?.error ?? null,
  hasResult: Boolean(result),
  timestampCount: timestamps.length,
  closeCount: closes.length,
  firstTimestamp: timestamps[0] ?? null,
  firstClose: closes[0] ?? null,
  lastTimestamp: timestamps.at(-1) ?? null,
  lastClose: closes.at(-1) ?? null,
}, null, 2));
