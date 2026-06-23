import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchJson, computeReturn, sleep } from "./lib/http.mjs";
import { upsertMarketDailyFactors } from "./repositories/market-daily-factors.mjs";

function parseArgs(argv) {
  const args = {
    from: "2024-01-01",
    to: new Date().toISOString().slice(0, 10),
    force: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];

    if (raw === "--force") {
      args.force = true;
      continue;
    }

    if (!raw.startsWith("--")) {
      continue;
    }

    const withoutPrefix = raw.slice(2);
    if (withoutPrefix.includes("=")) {
      const [key, value] = withoutPrefix.split("=");
      if (key in args && value) {
        args[key] = value;
      }
      continue;
    }

    const next = argv[index + 1];
    if (withoutPrefix in args && next && !next.startsWith("--")) {
      args[withoutPrefix] = next;
      index += 1;
    }
  }

  return args;
}

function getYahooBaseUrl() {
  return getEnv("YAHOO_FINANCE_BASE_URL", "https://query1.finance.yahoo.com");
}

function getPeerSymbols() {
  return getEnv("YAHOO_SEMICONDUCTOR_PEER_SYMBOLS", "NVDA,TSM,ASML,MU")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
}

function toSafeColumnToken(symbol) {
  return symbol.toLowerCase().replaceAll(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function toDateKeyFromUnix(timestampSeconds) {
  return new Date(timestampSeconds * 1000).toISOString().slice(0, 10);
}

function toUnixSeconds(dateText) {
  return Math.floor(new Date(`${dateText}T00:00:00Z`).getTime() / 1000);
}

function toDateText(value) {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

async function fetchYahooHistory(symbol, from, to) {
  const baseUrl = getYahooBaseUrl();
  const url = new URL(`/v8/finance/chart/${encodeURIComponent(symbol)}`, baseUrl);
  url.searchParams.set("interval", "1d");
  url.searchParams.set("period1", String(toUnixSeconds(from)));
  url.searchParams.set("period2", String(toUnixSeconds(to) + 86400));
  url.searchParams.set("includePrePost", "false");
  url.searchParams.set("events", "div,splits");

  const payload = await fetchJson(url.toString());
  const result = payload?.chart?.result?.[0] ?? null;
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];

  return timestamps
    .map((timestamp, index) => ({
      trade_date: toDateKeyFromUnix(timestamp),
      close: Number(closes[index]),
    }))
    .filter((row) => row.trade_date >= from && row.trade_date <= to && Number.isFinite(row.close))
    .sort((left, right) => left.trade_date.localeCompare(right.trade_date));
}

async function getTargetDates(client, from, to, force) {
  const { rows } = await client.query(
    `
      select trade_date
      from market_daily_factors
      where trade_date between $1::date and $2::date
        and (
          $3::boolean = true
          or semiconductor_peer_avg_return_1d is null
        )
      order by trade_date
    `,
    [from, to, force],
  );

  return rows.map((row) => toDateText(row.trade_date)).filter(Boolean);
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const symbols = getPeerSymbols();
  const historyBySymbol = new Map();
  const paceMs = Number(getEnv("YAHOO_BACKFILL_SYMBOL_DELAY_MS", "250"));

  const targetDates = await withClient((client) => getTargetDates(client, args.from, args.to, args.force));
  if (targetDates.length === 0) {
    console.log(JSON.stringify({
      status: "skipped",
      reason: "No target dates found.",
      from: args.from,
      to: args.to,
      force: args.force,
    }, null, 2));
    return;
  }

  for (const symbol of symbols) {
    const rows = await fetchYahooHistory(symbol, args.from, args.to);
    historyBySymbol.set(symbol, rows);
    if (paceMs > 0) {
      await sleep(paceMs);
    }
  }

  const payloads = [];
  for (const tradeDate of targetDates) {
    const row = { trade_date: tradeDate };
    const peerReturns = [];
    let completedCount = 0;

    for (const symbol of symbols) {
      const token = toSafeColumnToken(symbol);
      const history = historyBySymbol.get(symbol) ?? [];
      const currentIndex = history.findIndex((item) => item.trade_date === tradeDate);
      if (currentIndex <= 0) {
        continue;
      }

      const current = history[currentIndex];
      const previous = history[currentIndex - 1];
      const return1d = computeReturn(current.close, previous.close);

      row[`peer_${token}_close`] = current.close;
      row[`peer_${token}_return_1d`] = return1d;
      if (Number.isFinite(return1d)) {
        peerReturns.push(return1d);
      }
      completedCount += 1;
    }

    if (completedCount === 0) {
      continue;
    }

    row.semiconductor_peer_avg_return_1d = peerReturns.length > 0
      ? peerReturns.reduce((sum, value) => sum + value, 0) / peerReturns.length
      : null;
    payloads.push(row);
  }

  await withClient(async (client) => {
    for (const payload of payloads) {
      await upsertMarketDailyFactors(client, payload);
    }
  });

  console.log(JSON.stringify({
    status: "completed",
    from: args.from,
    to: args.to,
    force: args.force,
    targetDateCount: targetDates.length,
    updatedDateCount: payloads.length,
    symbols,
    firstUpdatedDate: payloads[0]?.trade_date ?? null,
    lastUpdatedDate: payloads.at(-1)?.trade_date ?? null,
  }, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
