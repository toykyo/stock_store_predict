import { runInvestingKoreaNightly } from "../../forex-factory-collector/nightly_investing_korea_bridge.mjs";
import { runMemoryNightly } from "../../forex-factory-collector/nightly_memory_bridge.mjs";
import { execFile, spawn } from "node:child_process";

import { Pool } from "pg";

import { getEnv, requireEnv } from "./lib/env.mjs";

function isNightlyEnabled() {
  const raw = getEnv("NIGHTLY_ENABLED", "true").trim().toLowerCase();
  return !["0", "false", "no", "off"].includes(raw);
}

function isFeatureEnabled(name, fallback = "false") {
  return getEnv(name, fallback).trim().toLowerCase() === "true";
}

function getSeoulToday() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(new Date());
}

function toDateText(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return getSeoulTodayFromDate(value);
  }

  const text = String(value);
  const matched = text.match(/\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : null;
}

function getSeoulTodayFromDate(date) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(date);
}

function addDays(dateText, days) {
  const [year, month, day] = dateText.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isWeekend(dateText) {
  const date = new Date(`${dateText}T00:00:00+09:00`);
  const day = date.getDay();
  return day === 0 || day === 6;
}

function runPythonFile(args) {
  return new Promise((resolve, reject) => {
    execFile(
      getEnv("PYTHON_EXECUTABLE", "python"),
      args,
      {
        cwd: process.cwd(),
        env: process.env,
        windowsHide: true,
        timeout: Number(getEnv("KRX_BUSINESS_DAY_CHECK_TIMEOUT_MS", "15000")),
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr?.trim() || error.message));
          return;
        }

        resolve(String(stdout ?? "").trim());
      },
    );
  });
}

async function getKrxBusinessDayCheck(tradeDate) {
  if (isWeekend(tradeDate)) {
    return {
      available: true,
      isBusinessDay: false,
      reason: "weekend",
      error: null,
    };
  }

  try {
    const stdout = await runPythonFile(["scripts/check-krx-business-day.py", tradeDate]);
    const payload = JSON.parse(stdout || "{}");
    return {
      available: Boolean(payload.available),
      isBusinessDay:
        payload.is_business_day === null || payload.is_business_day === undefined
          ? null
          : Boolean(payload.is_business_day),
      reason: payload.reason ?? "unknown",
      error: payload.error ?? null,
    };
  } catch (error) {
    return {
      available: false,
      isBusinessDay: null,
      reason: "python_check_failed",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function getLatestCollectibleDate(today, lowerBound) {
  let cursor = today;

  while (cursor >= lowerBound) {
    const businessDayCheck = await getKrxBusinessDayCheck(cursor);
    if (!businessDayCheck.available) {
      return {
        date: today,
        businessDayCheck,
        usedFallback: true,
      };
    }

    if (businessDayCheck.isBusinessDay) {
      return {
        date: cursor,
        businessDayCheck,
        usedFallback: false,
      };
    }

    cursor = addDays(cursor, -1);
  }

  return {
    date: lowerBound,
    businessDayCheck: {
      available: true,
      isBusinessDay: false,
      reason: "no_open_day_in_range",
      error: null,
    },
    usedFallback: false,
  };
}

async function getLatestStockDate() {
  const pool = new Pool({
    connectionString: requireEnv("DATABASE_URL"),
    max: 1,
  });

  try {
    const result = await pool.query("select max(trade_date) as latest_stock_date from stock_daily_snapshot");
    const value = result.rows[0]?.latest_stock_date;
    return toDateText(value);
  } finally {
    await pool.end();
  }
}

async function getLatestModelInputDates() {
  const pool = new Pool({ connectionString: requireEnv("DATABASE_URL"), max: 1 });
  try {
    const result = await pool.query(`
      select (select max(trade_date) from stock_daily_snapshot) stock_date,
        (select max(trade_date) from stock_feature_daily) feature_date
    `);
    return {
      stockDate: toDateText(result.rows[0]?.stock_date),
      featureDate: toDateText(result.rows[0]?.feature_date),
    };
  } finally {
    await pool.end();
  }
}

function runNodeScript(args, timeoutMs = 0) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: process.env,
      stdio: "inherit",
      windowsHide: true,
    });

    let timer = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        child.kill();
        reject(new Error(`Command timed out after ${timeoutMs}ms: node ${args.join(" ")}`));
      }, timeoutMs);
    }
    child.on("error", (error) => { if (timer) clearTimeout(timer); reject(error); });
    child.on("exit", (code) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolve(undefined);
        return;
      }

      reject(new Error(`Command failed: node ${args.join(" ")} (exit ${code ?? "unknown"})`));
    });
  });
}

function formatElapsedMs(elapsedMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return "unknown";
  }

  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }

  return `${seconds}s`;
}

async function runNightlyStep(name, args, timeoutMs = 0) {
  const startedAt = Date.now();
  console.log(`[nightly] step:start ${name} args=${args.join(" ")}`);

  try {
    await runNodeScript(args, timeoutMs);
    const elapsedMs = Date.now() - startedAt;
    console.log(`[nightly] step:done ${name} elapsed=${formatElapsedMs(elapsedMs)}`);
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    console.error(`[nightly] step:failed ${name} elapsed=${formatElapsedMs(elapsedMs)}`);
    throw error;
  }
}

async function main() {
  if (!isNightlyEnabled()) {
    console.log("[nightly] disabled by NIGHTLY_ENABLED=false");
    return;
  }
  const failedSteps = [];
  const recordFailure = (name, error) => {
    failedSteps.push(name);
    console.error(`[nightly] step:incomplete ${name}`);
    console.error(error instanceof Error ? error.message : String(error));
  };

  // Public memory data is collected even when KRX has no new trading day.
  try {
    console.log("[nightly] step:start collect-memory-history");
    await runMemoryNightly();
    console.log("[nightly] step:done collect-memory-history");
  } catch (error) {
    recordFailure("collect-memory-history", error);
  }

  // Korea events: accumulation only, no automatic model feature promotion.
  // Run before market-day checks; economic releases can occur on non-trading days.
  try {
    console.log("[nightly] step:start collect-korea-economic-events");
    await runInvestingKoreaNightly();
    console.log("[nightly] step:done collect-korea-economic-events");
  } catch (error) {
    recordFailure("collect-korea-economic-events", error);
  }

  requireEnv("DATABASE_URL");

  // Recover a batch stopped by an API failure or process termination before
  // calculating the new collection window from the database.
  try {
    await runNightlyStep("resume-incomplete-krx-batch", ["scripts/run-krx-batch.mjs", "--resume-latest"]);
  } catch (error) {
    recordFailure("resume-incomplete-krx-batch", error);
  }

  const today = getSeoulToday();
  const latestStockDate = await getLatestStockDate();
  const fromDate = latestStockDate ? addDays(latestStockDate, 1) : today;
  // KRX data for the current Seoul date is incomplete while the market is open.
  // Never request the live date; process only through the previous calendar day.
  // This makes an absent future date (for example Oct 1 when running Oct 1) a
  // normal empty window and still lets all downstream nightly steps continue.
  const collectionCutoff = addDays(today, -1);
  const collectionWindow = fromDate <= collectionCutoff
    ? await getLatestCollectibleDate(collectionCutoff, fromDate)
    : {
        date: addDays(fromDate, -1),
        businessDayCheck: { available: true, isBusinessDay: false, reason: "current_date_not_closed", error: null },
        usedFallback: false,
      };
  const toDate = collectionWindow.date;

  console.log(
    `[nightly] today=${today} latestStockDate=${latestStockDate ?? "none"} fromDate=${fromDate} toDate=${toDate} businessDayCheck=${collectionWindow.businessDayCheck.reason}`,
  );

  // Settle previously available targets before a slow backfill can delay the run.
  try {
    await runNightlyStep("evaluate-existing-model-predictions", ["scripts/evaluate-individual-model-predictions.mjs"]);
  } catch (error) {
    recordFailure("evaluate-existing-model-predictions", error);
  }

  if (collectionWindow.usedFallback) {
    console.warn(
      `[nightly] exchange_calendars business-day check unavailable (${collectionWindow.businessDayCheck.error ?? collectionWindow.businessDayCheck.reason}). Falling back to original target date.`,
    );
  }

  if (fromDate <= toDate) {
    try {
      await runNightlyStep("run-krx-batch", [
        "scripts/run-krx-batch.mjs",
        "--mode",
        "backfill",
        "--from",
        fromDate,
        "--to",
        toDate,
      ]);
    } catch (error) {
      recordFailure("run-krx-batch", error);
    }
  } else {
    console.log("[nightly] no collectible stock date in range. Skipping backfill.");
  }

  // Matured outcomes are independent of optional external collectors.
  // The evaluator only updates newly due or corrected results, so retries are safe.
  try {
    await runNightlyStep("evaluate-individual-model-predictions", ["scripts/evaluate-individual-model-predictions.mjs"]);
  } catch (error) {
    recordFailure("evaluate-individual-model-predictions", error);
  }
  try {
    await runNightlyStep("audit-model-feedback", ["../forex-factory-collector/audit_model_feedback.mjs"]);
  } catch (error) {
    recordFailure("audit-model-feedback", error);
  }

  try {
    await runNightlyStep("refresh-industry-factor-catalog", ["scripts/refresh-industry-factor-catalog.mjs"]);
  } catch (error) {
    console.warn("[nightly] industry factor catalog refresh failed; continuing with existing collected data");
    recordFailure("refresh-industry-factor-catalog", error);
  }

  if (String(getEnv("ECONOMIC_CALENDAR_ENABLED", "true")).toLowerCase() === "true") {
    try {
      await runNightlyStep("refresh-official-macro-calendar", ["scripts/refresh-official-macro-calendar.mjs"]);
    } catch (error) {
      console.warn("[nightly] official macro calendar refresh failed; continuing without a schedule update");
      recordFailure("refresh-official-macro-calendar", error);
    }

    if (isFeatureEnabled("FMP_MACRO_CALENDAR_ENABLED")) {
      try {
        await runNightlyStep("refresh-fmp-macro-calendar", ["scripts/refresh-fmp-macro-calendar.mjs"]);
      } catch (error) {
        console.warn("[nightly] FMP macro calendar refresh failed; keeping the official schedule and existing consensus values");
        recordFailure("refresh-fmp-macro-calendar", error);
      }
    }

    if (isFeatureEnabled("FOREX_FACTORY_PIPELINE_ENABLED")) {
      const macroFrom = addDays(today, -Number(getEnv("FOREX_FACTORY_PIPELINE_LOOKBACK_DAYS", "14")));
      const macroTo = addDays(today, Number(getEnv("FOREX_FACTORY_PIPELINE_LOOKAHEAD_DAYS", "14")));
      try {
        await runNightlyStep("run-forex-factory-calendar-pipeline", [
          "scripts/run-forex-factory-calendar-pipeline.mjs",
          "--from",
          macroFrom,
          "--to",
          macroTo,
        ], Number(getEnv("FOREX_FACTORY_NIGHTLY_TIMEOUT_MS", "1920000")));
      } catch (error) {
        console.warn("[nightly] external Forex Factory calendar pipeline failed; keeping existing release events");
        recordFailure("run-forex-factory-calendar-pipeline", error);
      }
    }

    if (String(getEnv("MACRO_RELEASE_SIGNALS_ENABLED", "true")).toLowerCase() === "true") {
      try {
        await runNightlyStep("refresh-macro-release-signals", ["scripts/refresh-macro-release-signals.mjs"]);
      } catch (error) {
        console.warn("[nightly] macro release signals failed; keeping prior signals (no production weight promotion)");
        recordFailure("refresh-macro-release-signals", error);
      }
    }
    try {
      await runNightlyStep("build-macro-release-scenarios", ["scripts/build-macro-release-scenarios.mjs"]);
    } catch (error) {
      console.warn("[nightly] macro release scenario build failed; continuing without scheduled-event scenarios");
      recordFailure("build-macro-release-scenarios", error);
    }
  }

  let newsIntelligenceReady = true;
  try {
    await runNightlyStep("refresh-news-intelligence", ["scripts/refresh-news-intelligence.mjs"], Number(getEnv("NEWS_NIGHTLY_TIMEOUT_MS", "180000")));
  } catch (error) {
    newsIntelligenceReady = false;
    console.warn("[nightly] news intelligence failed; continuing without the briefing update");
    recordFailure("refresh-news-intelligence", error);
  }

  try {
    await runNightlyStep("refresh-news-features", ["scripts/refresh-news-features.mjs"]);
  } catch (error) {
    console.warn("[nightly] news feature refresh failed; continuing without news probability adjustment");
    recordFailure("refresh-news-features", error);
  }
  if (newsIntelligenceReady) {
    try {
      await runNightlyStep("refresh-industry-news-features", ["../forex-factory-collector/refresh_industry_news_features.mjs"]);
    } catch (error) {
      console.warn("[nightly] industry news refresh failed; keeping prior covered dates");
      recordFailure("refresh-industry-news-features", error);
    }
  }

  try {
    await runNightlyStep("refresh-official-china-pmi-ppi", ["../forex-factory-collector/refresh_nbs_latest_macro.mjs", "--apply"], Number(getEnv("CHINA_NBS_REFRESH_TIMEOUT_MS", "600000")));
  } catch (error) {
    console.warn("[nightly] official China PMI/PPI refresh failed; keeping prior values");
    recordFailure("refresh-official-china-pmi-ppi", error);
  }
  if (isFeatureEnabled("CHEMICAL_OPINET_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-chemical-opinet", ["../forex-factory-collector/refresh_chemical_opinet.mjs", "--apply"], Number(getEnv("CHEMICAL_OPINET_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] chemical Opinet refresh failed; keeping prior observations");
      recordFailure("refresh-chemical-opinet", error);
    }
  }
  if (isFeatureEnabled("KOSIS_FURNITURE_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-kosis-furniture-sales", ["../forex-factory-collector/refresh_kosis_furniture_sales.mjs", "--apply"], Number(getEnv("KOSIS_FURNITURE_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS furniture sales refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-furniture-sales", error);
    }
    try {
      await runNightlyStep("refresh-kosis-furniture-context", ["../forex-factory-collector/refresh_kosis_furniture_context.mjs", "--apply"], Number(getEnv("KOSIS_FURNITURE_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS furniture context refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-furniture-context", error);
    }
  }
  if (isFeatureEnabled("KOSIS_MACHINERY_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-kosis-machinery-production", ["../forex-factory-collector/refresh_kosis_machinery_production.mjs", "--apply"], Number(getEnv("KOSIS_MACHINERY_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS machinery production refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-machinery-production", error);
    }
    try {
      await runNightlyStep("refresh-kosis-machinery-exports", ["../forex-factory-collector/refresh_kosis_machinery_exports.mjs", "--apply"], Number(getEnv("KOSIS_MACHINERY_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS machinery exports refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-machinery-exports", error);
    }
    try {
      await runNightlyStep("refresh-kosis-machinery-demand", ["../forex-factory-collector/refresh_kosis_machinery_demand.mjs", "--apply"], Number(getEnv("KOSIS_MACHINERY_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS machinery demand refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-machinery-demand", error);
    }
    try {
      await runNightlyStep("refresh-fred-machinery-orders", ["../forex-factory-collector/refresh_fred_machinery_orders.mjs", "--apply"], Number(getEnv("FRED_MACHINERY_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] FRED machinery orders refresh failed; keeping prior observations");
      recordFailure("refresh-fred-machinery-orders", error);
    }
  }
  if (isFeatureEnabled("KOSIS_ELECTRICAL_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-kosis-electrical-indicators", ["../forex-factory-collector/refresh_kosis_electrical_indicators.mjs", "--apply"], Number(getEnv("KOSIS_ELECTRICAL_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS electrical indicators refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-electrical-indicators", error);
    }
  }
  if (isFeatureEnabled("CUSTOMS_ELECTRICAL_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-customs-electrical-exports", ["../forex-factory-collector/refresh_customs_electrical_exports.mjs", "--apply"], Number(getEnv("CUSTOMS_ELECTRICAL_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] Customs electrical exports refresh failed; keeping prior observations");
      recordFailure("refresh-customs-electrical-exports", error);
    }
  }
  if (isFeatureEnabled("KOSIS_TELECOM_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-kosis-telecom-indicators", ["../forex-factory-collector/refresh_kosis_telecom_indicators.mjs", "--apply"], Number(getEnv("KOSIS_TELECOM_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS telecom indicators refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-telecom-indicators", error);
    }
  }
  if (isFeatureEnabled("CUSTOMS_TELECOM_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-customs-telecom-exports", ["../forex-factory-collector/refresh_customs_telecom_exports.mjs", "--apply"], Number(getEnv("CUSTOMS_TELECOM_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] Customs telecom exports refresh failed; keeping prior observations");
      recordFailure("refresh-customs-telecom-exports", error);
    }
  }
  if (isFeatureEnabled("KOSIS_SOFTWARE_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-kosis-software-indicators", ["../forex-factory-collector/refresh_kosis_software_indicators.mjs", "--apply"], Number(getEnv("KOSIS_SOFTWARE_TIMEOUT_MS", "180000")));
    } catch (error) {
      console.warn("[nightly] KOSIS software indicators refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-software-indicators", error);
    }
  }
  if (isFeatureEnabled("PPS_SOFTWARE_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-pps-software-bids", ["../forex-factory-collector/refresh_pps_software_bids.mjs", "--apply"], Number(getEnv("PPS_SOFTWARE_TIMEOUT_MS", "360000")));
    } catch (error) {
      console.warn("[nightly] PPS software procurement refresh failed; keeping prior observations");
      recordFailure("refresh-pps-software-bids", error);
    }
  }
  if (isFeatureEnabled("KOSIS_INDUSTRY_PROXY_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-kosis-industry-proxies", ["../forex-factory-collector/refresh_kosis_industry_proxies.mjs", "--apply"], Number(getEnv("KOSIS_INDUSTRY_PROXY_TIMEOUT_MS", "300000")));
    } catch (error) {
      console.warn("[nightly] KOSIS industry proxy refresh failed; keeping prior observations");
      recordFailure("refresh-kosis-industry-proxies", error);
    }
  }
  if (isFeatureEnabled("CUSTOMS_INDUSTRY_EXPORT_ENABLED", "true")) {
    try {
      await runNightlyStep("refresh-customs-industry-exports", ["../forex-factory-collector/refresh_customs_industry_exports.mjs", "--apply"], Number(getEnv("CUSTOMS_INDUSTRY_EXPORT_TIMEOUT_MS", "300000")));
    } catch (error) {
      console.warn("[nightly] Customs industry export refresh failed; keeping prior observations");
      recordFailure("refresh-customs-industry-exports", error);
    }
  }
  const modelInputs = await getLatestModelInputDates();
  const modelInputsReady = fromDate <= toDate
    && modelInputs.stockDate >= toDate && modelInputs.featureDate >= toDate;
  if (!modelInputsReady) {
    console.warn(`[nightly] skipping model refresh: required=${toDate} stock=${modelInputs.stockDate ?? "none"} feature=${modelInputs.featureDate ?? "none"}`);
    if (fromDate <= toDate && collectionWindow.businessDayCheck.isBusinessDay) {
      recordFailure("model-input-stale", new Error(`Stock or feature data is older than ${toDate}`));
    }
  } else {
    for (const [name, args, timeoutMs] of [
    ["refresh-industry-selection", ["scripts/refresh-industry-selection.mjs"], 0],
    ["refresh-model-industries", ["scripts/refresh-model-industries.mjs"], 0],
    ["audit-industry-influences", ["../forex-factory-collector/audit_industry_influences.mjs"], 0],
    ["train-industry-population-models", ["../forex-factory-collector/run_all_industry_models.mjs", "--scope=industry"], Number(getEnv("INDUSTRY_POPULATION_TIMEOUT_MS", "7200000"))],
    ["predict-active-industry-models", ["../forex-factory-collector/predict_active_industries.mjs"], Number(getEnv("INDUSTRY_PREDICT_TIMEOUT_MS", "1200000"))],
    ["train-industry-selected-models", ["../forex-factory-collector/run_all_industry_models.mjs", "--scope=stock"], Number(getEnv("INDUSTRY_MODEL_NIGHTLY_TIMEOUT_MS", "7200000"))],
    ["verify-industry-stock-factor-parity", ["../forex-factory-collector/verify_industry_stock_factor_parity.mjs"], 0],
    ["run-individual-model-predictions", ["scripts/run-individual-model-predictions.mjs"], 0],
    ]) {
      try {
        await runNightlyStep(name, args, timeoutMs);
      } catch (error) {
        recordFailure(name, error);
      }
    }
  }
  try {
    await runNightlyStep("generate-home-mover-explanations", ["../forex-factory-collector/generate_home_mover_explanations.mjs"], Number(getEnv("HOME_MOVER_LLM_TIMEOUT_MS", "900000")));
  } catch (error) {
    recordFailure("generate-home-mover-explanations", error);
  }
  for (const [name, args] of [
    ["audit-industry-news-status", ["../forex-factory-collector/audit_industry_news_status.mjs"]],
    ["audit-industry-attention", ["../forex-factory-collector/audit_industry_attention.mjs", "--save"]],
    ["update-industry-factor-workplan", ["../forex-factory-collector/build_industry_factor_workplan.mjs", "--apply"]],
  ]) {
    try {
      await runNightlyStep(name, args, 180000);
    } catch (error) {
      recordFailure(name, error);
    }
  }
  if (failedSteps.length) {
    console.error(`[nightly] completed with errors (${failedSteps.length}): ${failedSteps.join(", ")}`);
    process.exitCode = 1;
  } else {
    console.log("[nightly] completed");
  }
}

main().catch((error) => {
  console.error("[nightly] failed");
  console.error(error);
  process.exitCode = 1;
});
