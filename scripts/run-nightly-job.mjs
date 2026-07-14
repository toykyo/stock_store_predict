import { execFile, spawn } from "node:child_process";

import { Pool } from "pg";

import { getEnv, requireEnv } from "./lib/env.mjs";

function isNightlyEnabled() {
  const raw = getEnv("NIGHTLY_ENABLED", "true").trim().toLowerCase();
  return !["0", "false", "no", "off"].includes(raw);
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

function runNodeScript(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: process.env,
      stdio: "inherit",
      windowsHide: true,
    });

    child.on("error", reject);
    child.on("exit", (code) => {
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

async function runNightlyStep(name, args) {
  const startedAt = Date.now();
  console.log(`[nightly] step:start ${name} args=${args.join(" ")}`);

  try {
    await runNodeScript(args);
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

  requireEnv("DATABASE_URL");

  const today = getSeoulToday();
  const latestStockDate = await getLatestStockDate();
  const fromDate = latestStockDate ? addDays(latestStockDate, 1) : today;
  const collectionWindow = await getLatestCollectibleDate(today, fromDate);
  const toDate = collectionWindow.date;

  console.log(
    `[nightly] today=${today} latestStockDate=${latestStockDate ?? "none"} fromDate=${fromDate} toDate=${toDate} businessDayCheck=${collectionWindow.businessDayCheck.reason}`,
  );

  if (collectionWindow.usedFallback) {
    console.warn(
      `[nightly] exchange_calendars business-day check unavailable (${collectionWindow.businessDayCheck.error ?? collectionWindow.businessDayCheck.reason}). Falling back to original target date.`,
    );
  }

  if (fromDate <= toDate) {
    await runNightlyStep("run-krx-batch", [
      "scripts/run-krx-batch.mjs",
      "--mode",
      "backfill",
      "--from",
      fromDate,
      "--to",
      toDate,
    ]);
  } else {
    console.log("[nightly] no collectible stock date in range. Skipping backfill.");
  }

  await runNightlyStep("train-baseline-models", ["scripts/train-baseline-models.mjs"]);
  await runNightlyStep("run-evaluate-resume", ["scripts/run-evaluate-resume.mjs"]);
  await runNightlyStep("run-predictions", ["scripts/run-predictions.mjs"]);
  try {
    await runNightlyStep("run-stock-weight-simulations", ["scripts/run-stock-weight-simulations.mjs"]);
  } catch (error) {
    console.warn("[nightly] stock weight simulation failed");
    console.warn(error instanceof Error ? error.message : String(error));
  }

  console.log("[nightly] completed");
}

main().catch((error) => {
  console.error("[nightly] failed");
  console.error(error);
  process.exitCode = 1;
});
