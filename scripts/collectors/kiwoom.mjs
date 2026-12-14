import { createHash } from "node:crypto";
import { open, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getEnv } from "../lib/env.mjs";
import { fetchJson, minusDays, toCompactDate } from "../lib/http.mjs";
import { withClient } from "../lib/db.mjs";

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith("your-");
}

function getKiwoomBaseUrl() {
  return getEnv("KIWOOM_BASE_URL", "https://mockapi.kiwoom.com");
}

function getKiwoomEndpoint(name, fallback) {
  return getEnv(name, fallback);
}

let cachedKiwoomAccessToken = null;
let cachedKiwoomAccessTokenExpiresAt = 0;
let kiwoomAccessTokenPromise = null;

const MIN_KIWOOM_INTERVAL_MS = 350;

function getKiwoomMinIntervalMs(envName = "KIWOOM_MIN_INTERVAL_MS", fallback = "350") {
  const configured = Number(getEnv(envName, fallback));
  return Math.max(MIN_KIWOOM_INTERVAL_MS, Number.isFinite(configured) && configured > 0 ? configured : MIN_KIWOOM_INTERVAL_MS);
}

function getKiwoomRetryCount() {
  const configured = Number(getEnv("KIWOOM_RETRY_COUNT", "3"));
  return Number.isFinite(configured) && configured >= 0 ? configured : 3;
}

function getKiwoomRetryBackoffMs() {
  const configured = Number(getEnv("KIWOOM_RETRY_BACKOFF_MS", "1500"));
  return Number.isFinite(configured) && configured > 0 ? configured : 1500;
}

function getKiwoomTransientRetryBackoffMs() {
  const configured = Number(getEnv("KIWOOM_TRANSIENT_RETRY_BACKOFF_MS", "10000"));
  return Number.isFinite(configured) && configured >= 0 ? configured : 10000;
}

function isRetryableKiwoomError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return error?.kiwoomRateLimited === true || error instanceof SyntaxError
    || /HTTP (429|5\d\d)\b|fetch failed|ECONNRESET|ETIMEDOUT|AbortError/i.test(message);
}

function getKiwoomRetryDelayMs(error, backoffMs, attempt) {
  const message = error instanceof Error ? error.message : String(error);
  const providerFailure = error instanceof SyntaxError || /HTTP 5\d\d\b/i.test(message);
  const rateLimited = error?.kiwoomRateLimited === true || /HTTP 429\b/i.test(message);
  return (providerFailure ? Math.max(backoffMs, getKiwoomTransientRetryBackoffMs())
    : rateLimited ? Math.max(backoffMs, 1200) : backoffMs) * (attempt + 1);
}

function kiwoomRetryReason(error) {
  if (error instanceof SyntaxError) return "non_json";
  if (error?.kiwoomRateLimited) return "provider_rate_limit";
  const message = error instanceof Error ? error.message : String(error);
  return message.match(/HTTP (429|5\d\d)\b/i)?.[0] ?? (error instanceof Error ? error.name : "network");
}

function getKiwoomTokenTtlMs() {
  const configured = Number(getEnv("KIWOOM_TOKEN_TTL_MS", "1800000"));
  return Number.isFinite(configured) && configured > 0 ? configured : 1800000;
}

function kiwoomRateFiles() {
  // All processes using the same Kiwoom app key reserve from one schedule.
  const key = createHash("sha256").update(`${getKiwoomBaseUrl()}|${getEnv("KIWOOM_APP_KEY", "")}`).digest("hex").slice(0, 24);
  const prefix = path.join(tmpdir(), `stock-anal-kiwoom-${key}`);
  return { lock: `${prefix}.lock`, state: `${prefix}.state` };
}

async function throttleKiwoomRequest() {
  const files = kiwoomRateFiles();
  let lock;
  for (;;) {
    try {
      lock = await open(files.lock, "wx");
      break;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      // A killed process can leave its short-lived lock file behind.
      const age = await stat(files.lock).then(info => Date.now() - info.mtimeMs).catch(() => 0);
      if (age > 30000) await unlink(files.lock).catch(() => {});
      await sleep(20);
    }
  }
  let scheduledAt;
  try {
    const saved = await readFile(files.state, "utf8").catch(error => {
      if (error?.code === "ENOENT") return "0";
      throw error;
    });
    const nextAllowedAt = Number(saved);
    scheduledAt = Math.max(Date.now(), Number.isFinite(nextAllowedAt) ? nextAllowedAt : 0);
    await writeFile(files.state, String(scheduledAt + getKiwoomMinIntervalMs()));
  } finally {
    await lock.close();
    await unlink(files.lock).catch(() => {});
  }
  await sleep(Math.max(0, scheduledAt - Date.now()));
}

function validateKiwoomPayload(payload, apiId) {
  const code = payload?.return_code;
  if (code === undefined || code === null || Number(code) === 0) return payload;
  const message = String(payload?.return_msg ?? "unknown error").slice(0, 300);
  const error = new Error(`Kiwoom ${apiId} return_code=${code}: ${message}`);
  const embeddedCode = message.match(/\[(1700|1701|1702):|CODE=(1700|1701|1702)/)?.slice(1).find(Boolean);
  error.kiwoomRateLimited = [1700, 1701, 1702].includes(Number(code)) || Boolean(embeddedCode)
    || /제어\s*오류|(?:호출|조회|요청|접속|초당).*?(?:제한|초과|제어)|rate\s*limit|too many requests|exceed/i.test(message);
  throw error;
}

async function sleep(ms) {
  if (!Number.isFinite(ms) || ms <= 0) {
    return;
  }

  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function invalidateKiwoomAccessToken() {
  cachedKiwoomAccessToken = null;
  cachedKiwoomAccessTokenExpiresAt = 0;
}

function getForeignOwnershipMinIntervalMs() {
  return getKiwoomMinIntervalMs(
    "KIWOOM_FOREIGN_OWNERSHIP_MIN_INTERVAL_MS",
    String(Math.max(getKiwoomMinIntervalMs(), 450)),
  );
}

function getForeignOwnershipCooldownMs() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_COOLDOWN_MS", "5000"));
  return Number.isFinite(configured) && configured > 0 ? configured : 5000;
}

function getForeignOwnershipMaxConsecutiveFailures() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_MAX_CONSECUTIVE_FAILURES", "20"));
  return Number.isFinite(configured) && configured > 0 ? configured : 20;
}

function getForeignOwnershipUniverseMode() {
  return getEnv("KIWOOM_FOREIGN_OWNERSHIP_UNIVERSE_MODE", "core_rotation").trim().toLowerCase();
}

function getForeignOwnershipCoreMarketCapLimit() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_CORE_MARKET_CAP_LIMIT", "300"));
  return Number.isFinite(configured) && configured > 0 ? configured : 300;
}

function getForeignOwnershipCoreTradingValueLimit() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_CORE_TRADING_VALUE_LIMIT", "500"));
  return Number.isFinite(configured) && configured > 0 ? configured : 500;
}

function getForeignOwnershipCorePredictionLimit() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_CORE_PREDICTION_LIMIT", "200"));
  return Number.isFinite(configured) && configured > 0 ? configured : 200;
}

function getForeignOwnershipRotationDays() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_ROTATION_DAYS", "5"));
  return Number.isFinite(configured) && configured > 0 ? configured : 5;
}

function getForeignOwnershipFinancialPassLimit() {
  const configured = Number(getEnv("KIWOOM_FOREIGN_OWNERSHIP_FINANCIAL_PASS_LIMIT", "400"));
  return Number.isFinite(configured) && configured > 0 ? configured : 400;
}

function getShortSaleUniverseMode() {
  return getEnv("KIWOOM_SHORT_SALE_UNIVERSE_MODE", "core_rotation").trim().toLowerCase();
}

function getShortSaleCoreMarketCapLimit() {
  const configured = Number(getEnv("KIWOOM_SHORT_SALE_CORE_MARKET_CAP_LIMIT", "300"));
  return Number.isFinite(configured) && configured > 0 ? configured : 300;
}

function getShortSaleCoreTradingValueLimit() {
  const configured = Number(getEnv("KIWOOM_SHORT_SALE_CORE_TRADING_VALUE_LIMIT", "500"));
  return Number.isFinite(configured) && configured > 0 ? configured : 500;
}

function getShortSaleCorePredictionLimit() {
  const configured = Number(getEnv("KIWOOM_SHORT_SALE_CORE_PREDICTION_LIMIT", "200"));
  return Number.isFinite(configured) && configured > 0 ? configured : 200;
}

function getShortSaleRotationDays() {
  const configured = Number(getEnv("KIWOOM_SHORT_SALE_ROTATION_DAYS", "5"));
  return Number.isFinite(configured) && configured > 0 ? configured : 5;
}

function getShortSaleFinancialPassLimit() {
  const configured = Number(getEnv("KIWOOM_SHORT_SALE_FINANCIAL_PASS_LIMIT", "400"));
  return Number.isFinite(configured) && configured > 0 ? configured : 400;
}

function toSeoulDaySerial(dateText) {
  const [year, month, day] = dateText.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function hashTickerToBucket(ticker, modulo) {
  let hash = 0;
  for (const char of String(ticker ?? "")) {
    hash = ((hash * 31) + char.charCodeAt(0)) >>> 0;
  }

  return modulo > 0 ? hash % modulo : 0;
}

function toDateText(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  const text = String(value);
  const matched = text.match(/\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : text.slice(0, 10);
}

function pending(collector, detail) {
  return {
    collector,
    status: "planned",
    detail,
    source: getKiwoomBaseUrl(),
    row: null,
    rows: [],
  };
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(String(value).replaceAll(",", "").replace("+", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function toAbsoluteNumber(value) {
  const parsed = toNumber(value);
  return Number.isFinite(parsed) ? Math.abs(parsed) : null;
}

function asDecimalPercentFromSignedText(value) {
  const parsed = toNumber(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return parsed / 100;
}

function parseSignText(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const text = String(value).trim();
  if (text.startsWith("+")) {
    return "up";
  }

  if (text.startsWith("-")) {
    return "down";
  }

  return "flat";
}

function mapKiwoomMarketName(marketName) {
  const normalized = String(marketName ?? "").trim();
  if (!normalized) {
    return null;
  }

  if (normalized.includes("코스닥")) {
    return "KOSDAQ";
  }

  if (normalized.includes("거래소") || normalized.includes("코스피")) {
    return "KOSPI";
  }

  return null;
}

function buildKiwoomSectorCode(market, sectorName) {
  const normalizedMarket = String(market ?? "UNKNOWN").trim().toUpperCase() || "UNKNOWN";
  const marketCode =
    normalizedMarket === "KOSPI"
      ? "KS"
      : normalizedMarket === "KOSDAQ"
        ? "KQ"
        : "UN";
  const normalizedSector = String(sectorName ?? "").trim() || "미분류";
  const digest = createHash("md5")
    .update(`${normalizedMarket}:${normalizedSector}`)
    .digest("hex")
    .slice(0, 10)
    .toUpperCase();

  return `KW_${marketCode}_${digest}`;
}

function firstArrayFromPayload(payload) {
  for (const value of Object.values(payload ?? {})) {
    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
}

function getKiwoomTickerLimit(envName) {
  const configured = Number(getEnv(envName, ""));
  return Number.isFinite(configured) && configured > 0 ? configured : null;
}

function resolveKiwoomTickerLimit(optionValue, envName) {
  if (optionValue !== undefined) {
    return Number.isFinite(optionValue) && optionValue > 0 ? optionValue : null;
  }

  return getKiwoomTickerLimit(envName);
}

function mapKiwoomStockInfoPayload(payload, fallbackTicker, tradeDate) {
  const market = mapKiwoomMarketName(payload?.marketName);
  const sectorName = String(payload?.upName ?? "").trim() || null;
  const sectorCode = sectorName ? buildKiwoomSectorCode(market, sectorName) : null;
  const ticker = payload?.code ?? fallbackTicker;

  if (!ticker) {
    return null;
  }

  return {
    classificationRow: {
      ticker,
      market: market ?? "UNKNOWN",
      name_kr: payload?.name ?? null,
      sector_code: sectorCode,
      sector_name: sectorName,
      industry_code: null,
      industry_name: null,
      source: "KIWOOM_KA10100_UPNAME",
      effective_from: tradeDate,
    },
    masterRow: {
      ticker,
      market,
      name_kr: payload?.name ?? null,
      sector_code: sectorCode,
      sector_name: sectorName,
      kiwoom_market_name: payload?.marketName ?? null,
      kiwoom_state: payload?.state ?? null,
      kiwoom_order_warning: payload?.orderWarning ?? null,
      kiwoom_up_name: payload?.upName ?? null,
      kiwoom_up_size_name: payload?.upSizeName ?? null,
      kiwoom_company_class_name: payload?.companyClassName ?? null,
    },
  };
}

function mapKiwoomBasicFinancialPayload(payload, fallbackTicker, tradeDate) {
  const ticker = payload?.stk_cd ?? fallbackTicker;
  if (!ticker) {
    return null;
  }

  return {
    trade_date: tradeDate,
    ticker,
    stock_name: payload?.stk_nm ?? null,
    settlement_month: toNumber(payload?.setl_mm),
    capital_hundred_mil: toNumber(payload?.cap),
    market_cap_hundred_mil: toNumber(payload?.mac),
    foreign_limit_exhaustion_rate: asDecimalPercentFromSignedText(payload?.for_exh_rt),
    credit_ratio: asDecimalPercentFromSignedText(payload?.crd_rt),
    per: toNumber(payload?.per),
    eps: toNumber(payload?.eps),
    roe: asDecimalPercentFromSignedText(payload?.roe),
    pbr: toNumber(payload?.pbr),
    enterprise_value: toNumber(payload?.ev),
    bps: toNumber(payload?.bps),
    revenue_hundred_mil: toNumber(payload?.sale_amt),
    operating_income_hundred_mil: toNumber(payload?.bus_pro),
    net_income_hundred_mil: toNumber(payload?.cup_nga),
  };
}

async function getTradeDateTickers(tradeDate, limit = null) {
  return withClient(async (client) => {
    const snapshotResult = await client.query(
      `
        select distinct ticker
        from stock_daily_snapshot
        where trade_date = $1
        order by ticker
        ${limit ? "limit $2" : ""}
      `,
      limit ? [tradeDate, limit] : [tradeDate],
    );

    if (snapshotResult.rows.length > 0) {
      return snapshotResult.rows.map((row) => row.ticker);
    }

    const masterResult = await client.query(
      `
        select ticker
        from stock_master
        where status = 'active'
        order by ticker
        ${limit ? "limit $1" : ""}
      `,
      limit ? [limit] : [],
    );

    return masterResult.rows.map((row) => row.ticker);
  });
}

async function getLatestAvailableTradeDate(client, tableName, columnName, tradeDate) {
  const result = await client.query(
    `
      select max(${columnName}) as trade_date
      from ${tableName}
      where ${columnName} <= $1::date
    `,
    [tradeDate],
  );

  const value = result.rows[0]?.trade_date;
  return toDateText(value);
}

async function getCoreRotationUniverse(tradeDate, tickerLimit, config) {
  const mode = config.mode();
  if (mode !== "core_rotation") {
    const tickers = await getTradeDateTickers(tradeDate, tickerLimit);
    return {
      tickers,
      mode: "all",
      detail: `all_tickers=${tickers.length}${tickerLimit ? ` limit=${tickerLimit}` : ""}`,
    };
  }

  return withClient(async (client) => {
    const snapshotDate = await getLatestAvailableTradeDate(client, "stock_daily_snapshot", "trade_date", tradeDate);
    if (!snapshotDate) {
      const tickers = await getTradeDateTickers(tradeDate, tickerLimit);
      return {
        tickers,
        mode: "fallback_all",
        detail: `snapshot missing; fallback all_tickers=${tickers.length}${tickerLimit ? ` limit=${tickerLimit}` : ""}`,
      };
    }

    const marketCapLimit = config.coreMarketCapLimit();
    const tradingValueLimit = config.coreTradingValueLimit();
    const predictionLimit = config.corePredictionLimit();
    const financialPassLimit = config.financialPassLimit();
    const rotationDays = config.rotationDays();
    const rotationBucket = toSeoulDaySerial(tradeDate) % rotationDays;

    const [
      allActiveResult,
      marketCapResult,
      tradingValueResult,
      financialPassResult,
      predictionResult,
      programResult,
      investorFlowResult,
      themeResult,
    ] = await Promise.all([
      client.query(`
        select ticker
        from stock_master
        where status = 'active'
        order by ticker
      `),
      client.query(
        `
          select ticker
          from stock_daily_snapshot
          where trade_date = $1::date
          order by coalesce(market_cap, 0) desc, ticker
          limit $2
        `,
        [snapshotDate, marketCapLimit],
      ),
      client.query(
        `
          select ticker
          from stock_daily_snapshot
          where trade_date = $1::date
          order by coalesce(trading_value, 0) desc, ticker
          limit $2
        `,
        [snapshotDate, tradingValueLimit],
      ),
      client.query(
        `
          select fa.ticker
          from stock_financial_asof_daily fa
          join stock_daily_snapshot s
            on s.trade_date = fa.trade_date
           and s.ticker = fa.ticker
          where fa.trade_date = $1::date
            and coalesce(fa.pre_filter_status, 'pass') <> 'reject'
            and coalesce(fa.financial_judgement, 'unavailable') = 'pass'
          order by coalesce(s.trading_value, 0) desc, fa.ticker
          limit $2
        `,
        [snapshotDate, financialPassLimit],
      ),
      client.query(
        `
          with latest_prediction as (
            select max(prediction_date) as prediction_date
            from stock_prediction_daily
            where prediction_date <= $1::date
          )
          select p.ticker
          from stock_prediction_daily p
          join latest_prediction lp
            on lp.prediction_date = p.prediction_date
          order by coalesce(p.strategy_rank, p.rank) asc nulls last, p.rank asc, p.ticker
          limit $2
        `,
        [tradeDate, predictionLimit],
      ),
      client.query(
        `
          with latest_program as (
            select max(trade_date) as trade_date
            from stock_program_trading_daily
            where trade_date <= $1::date
          )
          select distinct p.ticker
          from stock_program_trading_daily p
          join latest_program lp
            on lp.trade_date = p.trade_date
          order by p.ticker
        `,
        [tradeDate],
      ),
      client.query(
        `
          with latest_rank as (
            select max(query_date) as query_date
            from stock_investor_flow_rank_snapshot
            where query_date <= $1::date
          )
          select distinct r.ticker
          from stock_investor_flow_rank_snapshot r
          join latest_rank lr
            on lr.query_date = r.query_date
          order by r.ticker
        `,
        [tradeDate],
      ),
      client.query(
        `
          with latest_theme as (
            select max(query_date) as query_date
            from theme_component_snapshot
            where query_date <= $1::date
          )
          select distinct t.ticker
          from theme_component_snapshot t
          join latest_theme lt
            on lt.query_date = t.query_date
          order by t.ticker
        `,
        [tradeDate],
      ),
    ]);

    const coreSet = new Set();
    for (const result of [
      marketCapResult,
      tradingValueResult,
      financialPassResult,
      predictionResult,
      programResult,
      investorFlowResult,
      themeResult,
    ]) {
      for (const row of result.rows) {
        if (row.ticker) {
          coreSet.add(row.ticker);
        }
      }
    }

    const allActiveTickers = allActiveResult.rows.map((row) => row.ticker).filter(Boolean);
    const tailTickers = allActiveTickers.filter((ticker) => !coreSet.has(ticker));
    const rotationTickers = tailTickers.filter((ticker) => hashTickerToBucket(ticker, rotationDays) === rotationBucket);
    const combined = [...coreSet, ...rotationTickers].sort();
    const tickers = tickerLimit ? combined.slice(0, tickerLimit) : combined;

    return {
      tickers,
      mode: "core_rotation",
      detail: [
        `snapshot_date=${snapshotDate}`,
        `core=${coreSet.size}`,
        `rotation=${rotationTickers.length}`,
        `rotation_bucket=${rotationBucket}/${rotationDays}`,
        `selected=${tickers.length}`,
        tickerLimit ? `limit=${tickerLimit}` : null,
      ].filter(Boolean).join(" "),
    };
  });
}

async function getForeignOwnershipUniverse(tradeDate, tickerLimit = null) {
  return getCoreRotationUniverse(tradeDate, tickerLimit, {
    mode: getForeignOwnershipUniverseMode,
    coreMarketCapLimit: getForeignOwnershipCoreMarketCapLimit,
    coreTradingValueLimit: getForeignOwnershipCoreTradingValueLimit,
    corePredictionLimit: getForeignOwnershipCorePredictionLimit,
    financialPassLimit: getForeignOwnershipFinancialPassLimit,
    rotationDays: getForeignOwnershipRotationDays,
  });
}

async function getShortSaleUniverse(tradeDate, tickerLimit = null) {
  return getCoreRotationUniverse(tradeDate, tickerLimit, {
    mode: getShortSaleUniverseMode,
    coreMarketCapLimit: getShortSaleCoreMarketCapLimit,
    coreTradingValueLimit: getShortSaleCoreTradingValueLimit,
    corePredictionLimit: getShortSaleCorePredictionLimit,
    financialPassLimit: getShortSaleFinancialPassLimit,
    rotationDays: getShortSaleRotationDays,
  });
}

async function getKiwoomAccessToken() {
  const appKey = getEnv("KIWOOM_APP_KEY");
  const secretKey = getEnv("KIWOOM_SECRET_KEY");
  const baseUrl = getKiwoomBaseUrl();
  const tokenEndpoint = getKiwoomEndpoint("KIWOOM_TOKEN_ENDPOINT", "/oauth2/token");

  if (!isConfigured(appKey) || !isConfigured(secretKey)) {
    return null;
  }

  if (
    cachedKiwoomAccessToken &&
    Number.isFinite(cachedKiwoomAccessTokenExpiresAt) &&
    Date.now() < cachedKiwoomAccessTokenExpiresAt
  ) {
    return cachedKiwoomAccessToken;
  }

  if (kiwoomAccessTokenPromise) {
    return kiwoomAccessTokenPromise;
  }

  kiwoomAccessTokenPromise = (async () => {
    const retryCount = getKiwoomRetryCount();
    const retryBackoffMs = getKiwoomRetryBackoffMs();
    const tokenTtlMs = getKiwoomTokenTtlMs();
    const url = `${baseUrl}${tokenEndpoint}`;

    for (let attempt = 0; attempt <= retryCount; attempt += 1) {
      await throttleKiwoomRequest();

      try {
        const payload = validateKiwoomPayload(await fetchJson(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json;charset=UTF-8",
          },
          body: JSON.stringify({
            grant_type: "client_credentials",
            appkey: appKey,
            secretkey: secretKey,
          }),
        }), "oauth2/token");

        const token = payload?.token ?? payload?.access_token ?? null;
        if (!token) {
          invalidateKiwoomAccessToken();
          return null;
        }

        cachedKiwoomAccessToken = token;
        cachedKiwoomAccessTokenExpiresAt = Date.now() + tokenTtlMs;
        return token;
      } catch (error) {
        const isLastAttempt = attempt === retryCount;

        if (!isRetryableKiwoomError(error) || isLastAttempt) {
          throw error;
        }

        console.warn(`[kiwoom] transient token response; retry ${attempt + 1}/${retryCount} reason=${kiwoomRetryReason(error)}`);
        await sleep(getKiwoomRetryDelayMs(error, retryBackoffMs, attempt));
      }
    }

    return null;
  })();

  try {
    return await kiwoomAccessTokenPromise;
  } finally {
    kiwoomAccessTokenPromise = null;
  }
}

async function postKiwoomJson(endpoint, apiId, token, body, contYn = "N", nextKey = "") {
  const baseUrl = getKiwoomBaseUrl();
  const url = `${baseUrl}${endpoint}`;
  const retryCount = getKiwoomRetryCount();
  const retryBackoffMs = getKiwoomRetryBackoffMs();

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    await throttleKiwoomRequest();

    try {
      return validateKiwoomPayload(await fetchJson(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json;charset=UTF-8",
          authorization: `Bearer ${token}`,
          "cont-yn": contYn,
          "next-key": nextKey,
          "api-id": apiId,
        },
        body: JSON.stringify(body),
      }), apiId);
    } catch (error) {
      const isLastAttempt = attempt === retryCount;

      if (!isRetryableKiwoomError(error) || isLastAttempt) {
        throw error;
      }

      console.warn(`[kiwoom] transient response; retry ${attempt + 1}/${retryCount} api=${apiId} reason=${kiwoomRetryReason(error)}`);
      await sleep(getKiwoomRetryDelayMs(error, retryBackoffMs, attempt));
    }
  }

  throw new Error(`Kiwoom request retries exhausted for ${apiId}`);
}

export async function collectKiwoomForeignOwnership(tradeDate, options = {}) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return pending(
      "collectKiwoomForeignOwnership",
      "Kiwoom foreign ownership collector is waiting for KIWOOM_APP_KEY and KIWOOM_SECRET_KEY. Bulk ticker iteration is not enabled yet.",
    );
  }

  const endpoint = getKiwoomEndpoint("KIWOOM_FOREIGN_OWNERSHIP_ENDPOINT", "/api/dostk/frgnistt");
  const tickerLimit = resolveKiwoomTickerLimit(
    options.tickerLimit,
    "KIWOOM_FOREIGN_OWNERSHIP_TICKER_LIMIT",
  );
  const universe = await getForeignOwnershipUniverse(tradeDate, tickerLimit);
  const tickers = universe.tickers;
  if (tickers.length === 0) {
    return {
      collector: "collectKiwoomForeignOwnership",
      status: "empty",
      detail: `No tickers available for Kiwoom foreign ownership collection on ${tradeDate}. ${universe.detail}`,
      source: getKiwoomBaseUrl(),
      row: null,
      rows: [],
    };
  }

  const rows = [];
  const failedTickers = [];
  const cooldownMs = getForeignOwnershipCooldownMs();
  const minIntervalMs = getForeignOwnershipMinIntervalMs();
  const maxConsecutiveFailures = getForeignOwnershipMaxConsecutiveFailures();
  let consecutiveFailures = 0;
  let lastForeignOwnershipRequestAt = 0;

  for (const ticker of tickers) {
    const now = Date.now();
    const waitMs = lastForeignOwnershipRequestAt + minIntervalMs - now;
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastForeignOwnershipRequestAt = Date.now();

    let payload;
    try {
      payload = await postKiwoomJson(endpoint, "ka10008", token, {
        stk_cd: ticker,
      });
      consecutiveFailures = 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failedTickers.push(`${ticker}:${message}`);
      consecutiveFailures += 1;

      if (message.includes("HTTP 429")) {
        await sleep(cooldownMs);
      }

      if (consecutiveFailures >= maxConsecutiveFailures) {
        break;
      }

      continue;
    }

    const items = firstArrayFromPayload(payload);
    for (const item of items) {
      rows.push({
        trade_date: item.dt ? `${String(item.dt).slice(0, 4)}-${String(item.dt).slice(4, 6)}-${String(item.dt).slice(6, 8)}` : tradeDate,
        ticker,
        close_price: toAbsoluteNumber(item.close_pric),
        price_change: toNumber(item.pred_pre),
        volume: toNumber(item.trde_qty),
        foreign_holding_change_shares: toNumber(item.chg_qty),
        foreign_holding_shares: toNumber(item.poss_stkcnt),
        foreign_ownership_rate: asDecimalPercentFromSignedText(item.wght),
        foreign_available_shares: toNumber(item.gain_pos_stkcnt),
        foreign_limit_shares: toNumber(item.frgnr_limit),
        foreign_limit_change_shares: toNumber(item.frgnr_limit_irds),
        foreign_limit_exhaustion_rate: asDecimalPercentFromSignedText(item.limit_exh_rt),
      });
    }
  }

  const status =
    rows.length > 0
      ? failedTickers.length > 0
        ? "warning"
        : "completed"
      : failedTickers.length > 0
        ? "warning"
        : "empty";

  return {
    collector: "collectKiwoomForeignOwnership",
    status,
    detail: [
      `Kiwoom foreign ownership rows fetched for ${tradeDate}: ${rows.length} across ${tickers.length} tickers${tickerLimit ? ` (limit ${tickerLimit})` : ""}`,
      `universe_mode=${universe.mode}`,
      universe.detail,
      failedTickers.length > 0
        ? `failed_tickers=${failedTickers.length} sample=${failedTickers.slice(0, 5).join(", ")}`
        : null,
      failedTickers.length > 0 && consecutiveFailures >= maxConsecutiveFailures
        ? `stopped early after ${consecutiveFailures} consecutive failures`
        : null,
    ].filter(Boolean).join(" | "),
    source: getKiwoomBaseUrl(),
    row: null,
    rows,
  };
}

function mapInvestorFlowRankRows(payload, queryDate, market, periodDays, amountOrQuantityType, exchangeType) {
  return (payload?.orgn_frgnr_cont_trde_prst ?? []).map((item) => ({
    query_date: queryDate,
    market,
    period_days: periodDays,
    amount_or_quantity_type: amountOrQuantityType,
    exchange_type: exchangeType,
    ticker: item.stk_cd ?? null,
    stock_name: item.stk_nm ?? null,
    rank: toNumber(item.rank),
    period_price_change_rate: asDecimalPercentFromSignedText(item.prid_stkpc_flu_rt),
    inst_net_buy_amt_mil: toNumber(item.orgn_nettrde_amt),
    inst_net_buy_qty: toNumber(item.orgn_nettrde_qty),
    inst_cont_buy_days: toNumber(item.orgn_cont_netprps_dys),
    inst_cont_buy_qty: toNumber(item.orgn_cont_netprps_qty),
    inst_cont_buy_amt_mil: toNumber(item.orgn_cont_netprps_amt),
    foreign_net_buy_qty: toNumber(item.frgnr_nettrde_qty),
    foreign_net_buy_amt_mil: toNumber(item.frgnr_nettrde_amt),
    foreign_cont_buy_days: toNumber(item.frgnr_cont_netprps_dys),
    foreign_cont_buy_qty: toNumber(item.frgnr_cont_netprps_qty),
    foreign_cont_buy_amt_mil: toNumber(item.frgnr_cont_netprps_amt),
    total_net_buy_qty: toNumber(item.nettrde_qty),
    total_net_buy_amt_mil: toNumber(item.nettrde_amt),
    total_cont_buy_days: toNumber(item.tot_cont_netprps_dys),
    total_cont_net_buy_qty: toNumber(item.tot_cont_nettrde_qty),
    total_cont_buy_amt_mil: toNumber(item.tot_cont_netprps_amt),
  })).filter((row) => row.ticker);
}

export async function collectKiwoomInvestorFlowRanks(tradeDate) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return pending(
      "collectKiwoomInvestorFlowRanks",
      "Kiwoom investor flow rank collector is waiting for KIWOOM_APP_KEY and KIWOOM_SECRET_KEY.",
    );
  }

  const endpoint = getKiwoomEndpoint("KIWOOM_INVESTOR_FLOW_RANK_ENDPOINT", "/api/dostk/frgnistt");
  const requests = [
    { market: "KOSPI", marketCode: "001", periodDays: 1, amountOrQuantityType: "amount", amountOrQuantityCode: "0", exchangeType: "KRX", exchangeCode: "1" },
    { market: "KOSDAQ", marketCode: "101", periodDays: 1, amountOrQuantityType: "amount", amountOrQuantityCode: "0", exchangeType: "KRX", exchangeCode: "1" },
    { market: "KOSPI", marketCode: "001", periodDays: 5, amountOrQuantityType: "amount", amountOrQuantityCode: "0", exchangeType: "KRX", exchangeCode: "1" },
    { market: "KOSDAQ", marketCode: "101", periodDays: 5, amountOrQuantityType: "amount", amountOrQuantityCode: "0", exchangeType: "KRX", exchangeCode: "1" },
    { market: "KOSPI", marketCode: "001", periodDays: 20, amountOrQuantityType: "amount", amountOrQuantityCode: "0", exchangeType: "KRX", exchangeCode: "1" },
    { market: "KOSDAQ", marketCode: "101", periodDays: 20, amountOrQuantityType: "amount", amountOrQuantityCode: "0", exchangeType: "KRX", exchangeCode: "1" },
  ];

  const rows = [];
  for (const request of requests) {
    const startDate = minusDays(tradeDate, request.periodDays - 1);
    const payload = await postKiwoomJson(endpoint, "ka10131", token, {
      dt: "0",
      strt_dt: toCompactDate(startDate),
      end_dt: toCompactDate(tradeDate),
      mrkt_tp: request.marketCode,
      netslmt_tp: "2",
      stk_inds_tp: "0",
      amt_qty_tp: request.amountOrQuantityCode,
      stex_tp: request.exchangeCode,
    });

    rows.push(
      ...mapInvestorFlowRankRows(
        payload,
        tradeDate,
        request.market,
        request.periodDays,
        request.amountOrQuantityType,
        request.exchangeType,
      ),
    );
  }

  return {
    collector: "collectKiwoomInvestorFlowRanks",
    status: rows.length > 0 ? "completed" : "empty",
    detail: `Kiwoom investor flow rank rows fetched for ${tradeDate}: ${rows.length}`,
    source: getKiwoomBaseUrl(),
    row: null,
    rows,
  };
}

export async function collectKiwoomShortSale(tradeDate, options = {}) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return pending(
      "collectKiwoomShortSale",
      "Kiwoom short-sale collector is waiting for KIWOOM_APP_KEY and KIWOOM_SECRET_KEY. Per-ticker ka10014 collection is not enabled yet.",
    );
  }

  const endpoint = getKiwoomEndpoint("KIWOOM_SHORT_SALE_ENDPOINT", "/api/dostk/shsa");
  if (!endpoint) {
    return pending(
      "collectKiwoomShortSale",
      "Kiwoom short-sale endpoint is not configured.",
    );
  }

  const tickerLimit = resolveKiwoomTickerLimit(
    options.tickerLimit,
    "KIWOOM_SHORT_SALE_TICKER_LIMIT",
  );
  const universe = await getShortSaleUniverse(tradeDate, tickerLimit);
  const tickers = universe.tickers;
  if (tickers.length === 0) {
    return {
      collector: "collectKiwoomShortSale",
      status: "empty",
      detail: `No tickers available for Kiwoom short-sale collection on ${tradeDate}. ${universe.detail}`,
      source: getKiwoomBaseUrl(),
      row: null,
      rows: [],
    };
  }

  const rows = [];
  const startDate = toCompactDate(tradeDate);
  const endDate = toCompactDate(tradeDate);

  for (const ticker of tickers) {
    const payload = await postKiwoomJson(endpoint, "ka10014", token, {
      stk_cd: ticker,
      tm_tp: "1",
      strt_dt: startDate,
      end_dt: endDate,
    });

    const items = firstArrayFromPayload(payload);
    for (const item of items) {
      rows.push({
        trade_date: item.dt ? `${String(item.dt).slice(0, 4)}-${String(item.dt).slice(4, 6)}-${String(item.dt).slice(6, 8)}` : tradeDate,
        ticker,
        close_price: toAbsoluteNumber(item.close_pric),
        price_change: toNumber(item.pred_pre),
        price_change_sign: parseSignText(item.pred_pre),
        price_change_rate: asDecimalPercentFromSignedText(item.flu_rt ?? item.rise_rt ?? item.prid_flu_rt),
        volume: toNumber(item.trde_qty),
        short_sale_qty: toNumber(item.shrts_qty),
        cumulative_short_sale_qty: toNumber(item.ovr_shrts_qty),
        short_sale_trade_weight: asDecimalPercentFromSignedText(item.trde_wght),
        short_sale_trade_value_thousand: toNumber(item.shrts_trde_prica),
        short_sale_avg_price: toAbsoluteNumber(item.shrts_avg_pric),
      });
    }
  }

  return {
    collector: "collectKiwoomShortSale",
    status: rows.length > 0 ? "completed" : "empty",
    detail: [
      `Kiwoom short-sale rows fetched for ${tradeDate}: ${rows.length} across ${tickers.length} tickers${tickerLimit ? ` (limit ${tickerLimit})` : ""}`,
      `universe_mode=${universe.mode}`,
      universe.detail,
    ].filter(Boolean).join(" | "),
    source: getKiwoomBaseUrl(),
    row: null,
    rows,
  };
}

export async function collectKiwoomThemes(tradeDate, options = {}) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return {
      ...pending(
        "collectKiwoomThemes",
        "Kiwoom theme collector is waiting for KIWOOM_APP_KEY and KIWOOM_SECRET_KEY.",
      ),
      groupRows: [],
      componentRows: [],
    };
  }

  const groupEndpoint = getKiwoomEndpoint("KIWOOM_THEME_GROUP_ENDPOINT", "/api/dostk/thme");
  const componentEndpoint = getKiwoomEndpoint("KIWOOM_THEME_COMPONENT_ENDPOINT", "/api/dostk/thme");
  const groupPayload = await postKiwoomJson(groupEndpoint, "ka90001", token, {
    qry_tp: "0",
    stk_cd: "",
    date_tp: "10",
    thema_nm: "",
    flu_pl_amt_tp: "1",
    stex_tp: "1",
  });

  const groupItems = firstArrayFromPayload(groupPayload);
  const groupRows = groupItems.map((item) => ({
    query_date: tradeDate,
    days_back: 10,
    rise_or_profit_type: "top_period_profit",
    exchange_type: "KRX",
    theme_group_code: item.thema_grp_cd ?? null,
    theme_name: item.thema_nm ?? null,
    stock_count: toNumber(item.stk_num),
    price_change_sign: parseSignText(item.flu_rt),
    price_change_rate: asDecimalPercentFromSignedText(item.flu_rt),
    rising_stock_count: toNumber(item.rising_stk_num),
    falling_stock_count: toNumber(item.fall_stk_num),
    period_profit_rate: asDecimalPercentFromSignedText(item.dt_prft_rt),
    main_stock_name: item.main_stk ?? null,
  })).filter((row) => row.theme_group_code);

  const componentRows = [];
  const themeLimit = resolveKiwoomTickerLimit(
    options.themeGroupLimit,
    "KIWOOM_THEME_GROUP_LIMIT",
  );
  const themesToFetch = themeLimit ? groupRows.slice(0, themeLimit) : groupRows;
  for (const groupRow of themesToFetch) {
    const componentPayload = await postKiwoomJson(componentEndpoint, "ka90002", token, {
      date_tp: "10",
      thema_grp_cd: groupRow.theme_group_code,
      stex_tp: "1",
    });

    const componentItems = firstArrayFromPayload(componentPayload);
    for (const item of componentItems) {
      componentRows.push({
        query_date: tradeDate,
        days_back: 10,
        exchange_type: "KRX",
        theme_group_code: groupRow.theme_group_code,
        ticker: item.stk_cd ?? null,
        stock_name: item.stk_nm ?? null,
        current_price: toAbsoluteNumber(item.cur_prc),
        price_change_sign: parseSignText(item.pred_pre),
        price_change: toNumber(item.pred_pre),
        price_change_rate: asDecimalPercentFromSignedText(item.flu_rt),
        accumulated_volume: toNumber(item.acc_trde_qty),
        sell_offer_price: toAbsoluteNumber(item.sel_bid),
        sell_offer_size: toNumber(item.sel_req),
        buy_bid_price: toAbsoluteNumber(item.buy_bid),
        buy_bid_size: toNumber(item.buy_req),
        period_profit_rate: asDecimalPercentFromSignedText(item.dt_prft_rt_n),
      });
    }
  }

  const status = groupRows.length > 0 || componentRows.length > 0 ? "completed" : "empty";
  return {
    collector: "collectKiwoomThemes",
    status,
    detail: `Kiwoom theme rows fetched for ${tradeDate}: groups=${groupRows.length}, components=${componentRows.length}${themeLimit ? ` (theme limit ${themeLimit})` : ""}`,
    source: getKiwoomBaseUrl(),
    row: null,
    rows: [],
    groupRows,
    componentRows,
  };
}

export async function collectKiwoomProgramTrading(tradeDate) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return pending(
      "collectKiwoomProgramTrading",
      "Kiwoom program-trading collector is waiting for KIWOOM_APP_KEY and KIWOOM_SECRET_KEY.",
    );
  }

  const endpoint = getKiwoomEndpoint("KIWOOM_PROGRAM_TRADING_ENDPOINT", "/api/dostk/stkinfo");
  const requests = [
    { market: "KOSPI", marketCode: "P00101" },
    { market: "KOSDAQ", marketCode: "P10102" },
  ];
  const rows = [];

  for (const request of requests) {
    const payload = await postKiwoomJson(endpoint, "ka90004", token, {
      dt: toCompactDate(tradeDate),
      mrkt_tp: request.marketCode,
      stex_tp: "1",
    });

    const items = firstArrayFromPayload(payload);
    for (const item of items) {
      rows.push({
        trade_date: tradeDate,
        market: request.market,
        exchange_type: "KRX",
        ticker: item.stk_cd ?? null,
        stock_name: item.stk_nm ?? null,
        current_price: toAbsoluteNumber(item.cur_prc),
        price_change_sign: parseSignText(item.pred_pre),
        price_change: toNumber(item.pred_pre),
        buy_execution_qty_thousand: toNumber(item.buy_cntr_qty),
        buy_execution_amt_mil: toNumber(item.buy_cntr_amt),
        sell_execution_qty_thousand: toNumber(item.sel_cntr_qty),
        sell_execution_amt_mil: toNumber(item.sel_cntr_amt),
        net_buy_amt_mil: toNumber(item.netprps_prica),
        all_trade_ratio: asDecimalPercentFromSignedText(item.all_trde_rt),
        total_buy_execution_qty_thousand: toNumber(item.buy_cntr_qty),
        total_buy_execution_amt_mil: toNumber(item.buy_cntr_amt),
        total_sell_execution_qty_thousand: toNumber(item.sel_cntr_qty),
        total_sell_execution_amt_mil: toNumber(item.sel_cntr_amt),
        total_net_buy_amt_mil: toNumber(item.netprps_prica),
      });
    }
  }

  return {
    collector: "collectKiwoomProgramTrading",
    status: rows.length > 0 ? "completed" : "empty",
    detail: `Kiwoom program trading rows fetched for ${tradeDate}: ${rows.length}`,
    source: getKiwoomBaseUrl(),
    row: null,
    rows,
  };
}

export async function collectKiwoomStockInfo(tradeDate, options = {}) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return {
      ...pending(
        "collectKiwoomStockInfo",
        "Kiwoom stock info collector is waiting for KIWOOM_APP_KEY and KIWOOM_SECRET_KEY.",
      ),
      classificationRows: [],
      masterRows: [],
    };
  }

  const endpoint = getKiwoomEndpoint("KIWOOM_STOCK_INFO_ENDPOINT", "/api/dostk/stkinfo");
  const tickerLimit = resolveKiwoomTickerLimit(
    options.tickerLimit,
    "KIWOOM_STOCK_INFO_TICKER_LIMIT",
  );
  const tickers = await getTradeDateTickers(tradeDate, tickerLimit);
  if (tickers.length === 0) {
    return {
      collector: "collectKiwoomStockInfo",
      status: "empty",
      detail: `No tickers available for Kiwoom stock info collection on ${tradeDate}.`,
      source: getKiwoomBaseUrl(),
      row: null,
      rows: [],
      classificationRows: [],
      masterRows: [],
    };
  }

  const classificationRows = [];
  const masterRows = [];

  for (const ticker of tickers) {
    const payload = await postKiwoomJson(endpoint, "ka10100", token, {
      stk_cd: ticker,
    });

    const mapped = mapKiwoomStockInfoPayload(payload, ticker, tradeDate);
    if (!mapped) {
      continue;
    }

    classificationRows.push(mapped.classificationRow);
    masterRows.push(mapped.masterRow);
  }

  return {
    collector: "collectKiwoomStockInfo",
    status: classificationRows.length > 0 ? "completed" : "empty",
    detail: `Kiwoom stock info rows fetched for ${tradeDate}: ${classificationRows.length} across ${tickers.length} tickers${tickerLimit ? ` (limit ${tickerLimit})` : ""}`,
    source: getKiwoomBaseUrl(),
    row: null,
    rows: classificationRows,
    classificationRows,
    masterRows,
  };
}

export async function collectKiwoomBasicFinancials(tradeDate, options = {}) {
  const token = await getKiwoomAccessToken();
  if (!token) {
    return { ...pending("collectKiwoomBasicFinancials", "Kiwoom basic financial collector is waiting for credentials."), rows: [] };
  }

  const endpoint = getKiwoomEndpoint("KIWOOM_BASIC_INFO_ENDPOINT", "/api/dostk/stkinfo");
  const tickerLimit = resolveKiwoomTickerLimit(options.tickerLimit, "KIWOOM_BASIC_INFO_TICKER_LIMIT") ?? 300;
  const allTickers = await getTradeDateTickers(tradeDate);
  if (allTickers.length === 0) {
    return { collector: "collectKiwoomBasicFinancials", status: "empty", detail: "No tickers available for Kiwoom basic financial collection.", source: getKiwoomBaseUrl(), row: null, rows: [] };
  }

  const offset = (Math.floor(Date.parse(`${tradeDate}T00:00:00Z`) / 86400000) * tickerLimit) % allTickers.length;
  const tickers = Array.from({ length: Math.min(tickerLimit, allTickers.length) }, (_, index) => allTickers[(offset + index) % allTickers.length]);
  const rows = [];
  for (const ticker of tickers) {
    const payload = await postKiwoomJson(endpoint, "ka10001", token, { stk_cd: ticker });
    const mapped = mapKiwoomBasicFinancialPayload(payload, ticker, tradeDate);
    if (mapped) rows.push(mapped);
  }

  return {
    collector: "collectKiwoomBasicFinancials",
    status: rows.length > 0 ? "completed" : "empty",
    detail: `Kiwoom ka10001 basic financial rows fetched for ${tradeDate}: ${rows.length}/${tickers.length}; rotation_offset=${offset}.`,
    source: getKiwoomBaseUrl(),
    row: null,
    rows,
  };
}
