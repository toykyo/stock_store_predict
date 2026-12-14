import { BATCH_STEPS, SOURCE_MAP } from "./batch-config.mjs";
import {ensureNaverClassificationFallback} from "./repositories/classification-fallback.mjs";
import { insertBatchRun, insertBatchStep } from "./batch-log.mjs";
import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { findResumePoint, resetFromResumePoint } from "./lib/batch-resume.mjs";
import { collectDartDisclosureEvents } from "./collectors/dart.mjs";
import {
  collectDartFinancialStatementRaw,
  inferFinancialReportRequest,
} from "./collectors/dart-financial.mjs";
import { collectAlphaVantageChinaProxy } from "./collectors/alpha-vantage.mjs";
import { collectChinaMacroFactors } from "./collectors/china-macro.mjs";
import { collectEcosFactors } from "./collectors/ecos.mjs";
import { collectBdiFactors, collectScfiFactors } from "./collectors/freight.mjs";
import { collectFredFactors } from "./collectors/fred.mjs";
import {
  collectYahooCopperFactors,
  collectYahooGoldFactors,
  collectYahooSemiconductorPeerFactors,
} from "./collectors/yahoo-finance.mjs";
import {
  collectSemiconductorAiCapexFactors,
  collectSemiconductorFoundryProxyFactors,
  collectSemiconductorMemoryFactors,
} from "./collectors/semiconductor-external.mjs";
import {
  collectKiwoomForeignOwnership,
  collectKiwoomBasicFinancials,
  collectKiwoomInvestorFlowRanks,
  collectKiwoomProgramTrading,
  collectKiwoomShortSale,
  collectKiwoomStockInfo,
  collectKiwoomThemes,
} from "./collectors/kiwoom.mjs";
import { collectMarketFactors, collectStockDailySnapshot, collectStockMaster } from "./collectors/krx.mjs";
import { closePool, withClient } from "./lib/db.mjs";
import {
  getIndustryClassificationStatus,
  upsertIndustryClassificationRows,
} from "./repositories/industry-classification.mjs";
import { getEnv } from "./lib/env.mjs";
import { sleep } from "./lib/http.mjs";
import {
  getFinancialDisclosureCandidates,
  rebuildStockDisclosureDaily,
  upsertDartCorpCodeRows,
  upsertDartDisclosureEventRows,
} from "./repositories/dart-disclosure.mjs";
import {
  getStockFinancialRefreshCounts,
  rebuildStockFinancialAsofDaily,
  rebuildStockFinancialRatioSnapshots,
  rebuildStockFinancialSnapshots,
  upsertStockFinancialStatementRawRows,
} from "./repositories/dart-financial.mjs";
import {
  upsertStockForeignOwnershipRows,
  upsertStockKiwoomBasicFinancialRows,
  upsertStockInvestorFlowRankRows,
  upsertStockProgramTradingRows,
  upsertStockShortSaleRows,
  upsertThemeComponentRows,
  upsertThemeGroupRows,
} from "./repositories/kiwoom-raw.mjs";
import {
  upsertMarketDailyFactors,
  upsertStockDailySnapshotRows,
  upsertStockMasterKiwoomMetadataRows,
  upsertStockMasterRows,
} from "./repositories/market-daily-factors.mjs";
import { getMacroLayerStatus, refreshMacroLayer } from "./repositories/macro-indicators.mjs";
import {
  upsertSemiconductorAiCapexEventRows,
  upsertSemiconductorExternalFactorRows,
} from "./repositories/semiconductor-external.mjs";
import {
  getActiveModels,
  getLatestPredictionFeatureRows,
  rebuildFeatureAndTargetTables,
  rebuildSectorDailySnapshot,
  refreshPredictionEvaluations,
  replaceSectorPredictions,
  replaceStockPredictions,
} from "./repositories/prediction-pipeline.mjs";
import { rebuildStockTraitProfiles } from "./repositories/stock-traits.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";

const STOCK_PREDICTION_TOP_SECTOR_COUNT = 5;

function parseArgs(argv) {
  const args = {
    mode: "daily",
    date: new Date().toISOString().slice(0, 10),
    from: null,
    to: null,
    steps: null,
  };
  const positionalDates = [];

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];

    if (!raw.startsWith("--")) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        positionalDates.push(raw);
        args.date = raw;
      }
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

    const key = withoutPrefix;
    const next = argv[index + 1];
    if (key in args && next && !next.startsWith("--")) {
      args[key] = next;
      index += 1;
    }
  }

  if (args.mode === "backfill" && (!args.from || !args.to) && positionalDates.length >= 2) {
    args.from ??= positionalDates[0];
    args.to ??= positionalDates[1];
  }

  return args;
}

function isWeekend(dateText) {
  const date = new Date(`${dateText}T00:00:00+09:00`);
  const day = date.getDay();
  return day === 0 || day === 6;
}

const businessDayCheckCache = new Map();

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
  if (businessDayCheckCache.has(tradeDate)) {
    return businessDayCheckCache.get(tradeDate);
  }

  const promise = (async () => {
    if (isWeekend(tradeDate)) {
      return {
        available: true,
        isBusinessDay: false,
        reason: "weekend",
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
  })();

  businessDayCheckCache.set(tradeDate, promise);
  return promise;
}

const CRITICAL_EMPTY_STEPS = new Set([
  "sync_stock_master",
  "load_market_daily_factors",
  "load_stock_daily_snapshot",
]);

const PREDICTION_DEPENDENT_STEPS = new Set([
  "build_sector_daily_snapshot",
  "build_stock_trait_profiles",
  "build_feature_target_daily",
  "run_prediction_models",
]);

function enumerateDates(from, to) {
  const dates = [];
  const cursor = new Date(`${from}T00:00:00+09:00`);
  const end = new Date(`${to}T00:00:00+09:00`);

  while (cursor <= end) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    const day = String(cursor.getDate()).padStart(2, "0");
    dates.push(`${year}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function buildRunTargets(args) {
  if (args.mode === "backfill") {
    if (!args.from || !args.to) {
      throw new Error("Backfill mode requires --from=YYYY-MM-DD and --to=YYYY-MM-DD.");
    }

    return enumerateDates(args.from, args.to);
  }

  return [args.date];
}

function getOptionalPositiveIntegerEnv(name) {
  const configured = Number(getEnv(name, ""));
  return Number.isFinite(configured) && configured > 0 ? configured : null;
}

function getIndustryClassificationRefreshDays() {
  const configured = Number(getEnv("KIWOOM_STOCK_INFO_REFRESH_DAYS", "30"));
  return Number.isFinite(configured) && configured > 0 ? configured : 30;
}

function buildKiwoomCollectionOptions(mode) {
  if (mode !== "backfill") {
    return {
      stockInfoTickerLimit: null,
      foreignOwnershipTickerLimit: null,
      shortSaleTickerLimit: null,
      themeGroupLimit: null,
    };
  }

  return {
    stockInfoTickerLimit: getOptionalPositiveIntegerEnv("KIWOOM_STOCK_INFO_TICKER_LIMIT"),
    foreignOwnershipTickerLimit: getOptionalPositiveIntegerEnv("KIWOOM_FOREIGN_OWNERSHIP_TICKER_LIMIT"),
    shortSaleTickerLimit: getOptionalPositiveIntegerEnv("KIWOOM_SHORT_SALE_TICKER_LIMIT"),
    themeGroupLimit: getOptionalPositiveIntegerEnv("KIWOOM_THEME_GROUP_LIMIT"),
  };
}

function createStepLog(step, order, tradeDate) {
  return {
    step_name: step.name,
    step_order: order,
    status: "planned",
    started_at: null,
    finished_at: null,
    notes: `${tradeDate} ??????? ${step.description}`,
    output: step.output,
  };
}

function mergeRows(...rows) {
  return rows.reduce((accumulator, row) => {
    if (!row) {
      return accumulator;
    }

    for (const [key, value] of Object.entries(row)) {
      if (value !== undefined) {
        accumulator[key] = value;
      }
    }

    return accumulator;
  }, {});
}

function truncateText(value, maxLength = 900) {
  const text = String(value ?? "");
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, Math.max(0, maxLength - 3))}...`;
}

function normalizeSingleLine(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatStepNotes(stepName, status, notes, detail = null) {
  const parts = [`[${String(status ?? "unknown").toUpperCase()}] ${stepName}`];
  const normalizedNotes = normalizeSingleLine(notes);
  if (normalizedNotes) {
    parts.push(normalizedNotes);
  }

  if (detail) {
    parts.push(normalizeSingleLine(detail));
  }

  return truncateText(parts.join(" | "));
}

function summarizeError(error) {
  if (error instanceof Error) {
    const stack = error.stack
      ? error.stack
          .split("\n")
          .slice(0, 4)
          .map((line) => line.trim())
          .join(" <- ")
      : "";
    return formatStepNotes("batch_step", "failed", error.message, stack || null);
  }

  return formatStepNotes("batch_step", "failed", String(error));
}

function buildStepStatusCounts(steps) {
  return steps.reduce((accumulator, step) => {
    accumulator[step.status] = (accumulator[step.status] ?? 0) + 1;
    return accumulator;
  }, {});
}

function buildTargetSummary(target) {
  if (target.skipped) {
    return `skipped | reason=${target.reason ?? "n/a"}`;
  }

  const counts = buildStepStatusCounts(target.steps);
  const countText = Object.entries(counts)
    .map(([status, count]) => `${status}=${count}`)
    .join(", ");
  const issueText = target.steps
    .filter((step) => ["failed", "warning", "blocked"].includes(step.status))
    .map((step) => `${step.step_name}:${step.status}`)
    .join(", ");
  const businessDayText = target.business_day_check?.available
    ? `business_day=${target.business_day_check.isBusinessDay ? "open" : "closed"}`
    : `business_day_check=${target.business_day_check?.reason ?? "unavailable"}`;

  return truncateText([
    `target_status=${determineTargetStatus(target)}`,
    businessDayText,
    countText ? `step_counts=${countText}` : null,
    issueText ? `issues=${issueText}` : null,
  ].filter(Boolean).join(" | "));
}

function annotateStepResult(step, result) {
  const elapsedMs =
    step.started_at && step.finished_at
      ? new Date(step.finished_at).getTime() - new Date(step.started_at).getTime()
      : null;
  const elapsedText = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? `elapsed_ms=${elapsedMs}` : null;

  return {
    status: result.status,
    notes: formatStepNotes(step.step_name, result.status, result.notes, elapsedText),
  };
}

async function maybePersistMarketFactors(row) {
  if (!getEnv("DATABASE_URL") || !row || Object.keys(row).length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertMarketDailyFactors(client, row);
  });

  return true;
}

async function maybePersistSemiconductorExternalFactors(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertSemiconductorExternalFactorRows(client, rows);
  });

  return true;
}

async function maybePersistSemiconductorAiCapexEvents(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertSemiconductorAiCapexEventRows(client, rows);
  });

  return true;
}

async function maybePersistStockMaster(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockMasterRows(client, rows);
  });

  return true;
}

async function maybePersistStockDaily(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockDailySnapshotRows(client, rows);
  });

  return true;
}

async function maybePersistKiwoomStockInfo(classificationRows, masterRows) {
  if (
    !getEnv("DATABASE_URL") ||
    ((!classificationRows || classificationRows.length === 0) && (!masterRows || masterRows.length === 0))
  ) {
    return false;
  }

  await withClient(async (client) => {
    if (masterRows?.length) {
      await upsertStockMasterKiwoomMetadataRows(client, masterRows);
    }

    if (classificationRows?.length) {
      await upsertIndustryClassificationRows(client, classificationRows);
    }
  });

  return true;
}

async function maybePersistStockForeignOwnership(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockForeignOwnershipRows(client, rows);
  });

  return true;
}

async function maybePersistStockInvestorFlowRanks(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockInvestorFlowRankRows(client, rows);
  });

  return true;
}

async function maybePersistStockShortSale(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockShortSaleRows(client, rows);
  });

  return true;
}

async function maybePersistThemeRows(groupRows, componentRows) {
  if (!getEnv("DATABASE_URL") || ((!groupRows || groupRows.length === 0) && (!componentRows || componentRows.length === 0))) {
    return false;
  }

  await withClient(async (client) => {
    await upsertThemeGroupRows(client, groupRows ?? []);
    await upsertThemeComponentRows(client, componentRows ?? []);
  });

  return true;
}

async function maybePersistStockProgramTrading(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockProgramTradingRows(client, rows);
  });

  return true;
}

async function maybePersistDartDisclosure(result) {
  if (!getEnv("DATABASE_URL") || !result) {
    return false;
  }

  await withClient(async (client) => {
    await upsertDartCorpCodeRows(client, result.corpRows ?? []);
    await upsertDartDisclosureEventRows(client, result.rows ?? []);
  });

  return true;
}

async function maybePersistDartFinancialRaw(rows) {
  if (!getEnv("DATABASE_URL") || !rows || rows.length === 0) {
    return false;
  }

  await withClient(async (client) => {
    await upsertStockFinancialStatementRawRows(client, rows);
  });

  return true;
}

function targetHasCriticalEmptyStep(target) {
  return target.steps.some((step) => CRITICAL_EMPTY_STEPS.has(step.step_name)
    && ["empty", "failed", "blocked", "running"].includes(step.status));
}

function determineTargetStatus(target) {
  if (target.skipped) {
    return "skipped";
  }

  if (target.steps.some((step) => step.status === "failed")) {
    return "failed";
  }

  if (target.steps.some((step) => step.status === "blocked")) {
    return "blocked";
  }

  if (targetHasCriticalEmptyStep(target)) {
    return "failed";
  }

  if (target.steps.some((step) => step.status === "warning")) {
    return "warning";
  }

  return "completed";
}

function summarizeTargetStatuses(targets) {
  const counts = new Map();
  for (const target of targets) {
    const status = determineTargetStatus(target);
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([status, count]) => `${status}=${count}`)
    .join(", ");
}

async function buildQualityCheckResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Quality checks skipped because DATABASE_URL is missing.",
    };
  }

  const staleAfterDays = getIndustryClassificationRefreshDays();
  const status = await withClient((client) => getIndustryClassificationStatus(client, staleAfterDays));
  const warnings = [];

  if (status.isStale) {
    warnings.push(`industry classification is stale or empty; last update: ${status.lastCollectedAt ? status.lastCollectedAt.toISOString() : "never"}`);
  }

  if (status.hasMissing) {
    warnings.push(`${status.missingCount} stock_master rows are missing current industry classification`);
  }

  return {
    status: warnings.length > 0 ? "warning" : "completed",
    notes: warnings.length > 0
      ? `WARNING: ${warnings.join(" | ")}`
      : `Industry classification freshness OK. rows=${status.classificationCount}, age_days=${status.ageDays}`,
  };
}

async function shouldRunKiwoomStockInfo() {
  if (!getEnv("DATABASE_URL")) {
    return {
      shouldRun: true,
      reason: "DATABASE_URL missing; cannot inspect current classification freshness.",
    };
  }

  const staleAfterDays = getIndustryClassificationRefreshDays();
  const status = await withClient((client) => getIndustryClassificationStatus(client, staleAfterDays));

  if (status.isStale || status.hasMissing) {
    return {
      shouldRun: true,
      reason: `industry classification refresh required (age_days=${status.ageDays ?? "null"}, missing=${status.missingCount}, threshold=${staleAfterDays})`,
    };
  }

  return {
    shouldRun: false,
    reason: `industry classification still fresh (age_days=${status.ageDays}, threshold=${staleAfterDays}, missing=${status.missingCount})`,
  };
}

const STOCK_PROGRAM_NET_BUY_ALPHA = 0.03;
const STOCK_PROGRAM_TRADE_RATIO_ALPHA = 0.02;
const STOCK_PROGRAM_NET_BUY_FEATURE = "program_net_buy_ratio_1d";
const STOCK_PROGRAM_TRADE_RATIO_FEATURE = "program_trade_ratio_1d";

function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function buildFeatureStats(rows, featureNames) {
  const stats = new Map();

  for (const featureName of featureNames) {
    const values = rows
      .map((row) => toFiniteNumber(row[featureName]))
      .filter((value) => value !== null);

    if (values.length === 0) {
      stats.set(featureName, { mean: 0, stddev: 0 });
      continue;
    }

    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    stats.set(featureName, {
      mean,
      stddev: Math.sqrt(variance),
    });
  }

  return stats;
}

function getFeatureZScore(row, featureName, featureStats) {
  const raw = toFiniteNumber(row[featureName]);
  const stats = featureStats.get(featureName);
  if (raw === null || !stats || !Number.isFinite(stats.stddev) || stats.stddev === 0) {
    return 0;
  }

  return (raw - stats.mean) / stats.stddev;
}

function rankPredictionRows(rows, mode = "sector") {
  const featureStats = mode === "stock"
    ? buildFeatureStats(rows, [STOCK_PROGRAM_NET_BUY_FEATURE, STOCK_PROGRAM_TRADE_RATIO_FEATURE])
    : null;

  return rows
    .map((row) => {
      const score = mode === "stock"
        ? row.probability
          + (STOCK_PROGRAM_NET_BUY_ALPHA * getFeatureZScore(row, STOCK_PROGRAM_NET_BUY_FEATURE, featureStats))
          + (STOCK_PROGRAM_TRADE_RATIO_ALPHA * getFeatureZScore(row, STOCK_PROGRAM_TRADE_RATIO_FEATURE, featureStats))
        : row.probability;
      return {
        ...row,
        score,
      };
    })
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return right.probability - left.probability;
    })
    .map((row, index) => ({
      ...row,
      rank: index + 1,
    }));
}

async function buildSectorSnapshotResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Sector snapshot build skipped because DATABASE_URL is missing.",
    };
  }

  await withClient(async (client) => {
    await ensureNaverClassificationFallback(client);
    await rebuildSectorDailySnapshot(client);
  });

  return {
    status: "completed",
    notes: "sector_daily_snapshot rebuilt from stock_daily_snapshot and stock_industry_classification.",
  };
}

async function buildStockTraitProfilesResult(tradeDate) {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Stock trait profile build skipped because DATABASE_URL is missing.",
    };
  }

  const result = await withClient(async (client) => rebuildStockTraitProfiles(client, tradeDate));
  return {
    status: "completed",
    notes: `stock trait profiles rebuilt for ${result.tradeDate}. rows=${result.insertedCount}`,
  };
}

async function buildMacroDailyResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Macro layer build skipped because DATABASE_URL is missing.",
    };
  }

  const result = await withClient(async (client) => {
    const refreshCounts = await refreshMacroLayer(client);
    const layerStatus = await getMacroLayerStatus(client);
    return { refreshCounts, layerStatus };
  });

  return {
    status: "completed",
    notes: `macro layer refreshed | market_dates=${result.refreshCounts.marketDateCount} indicators=${result.refreshCounts.indicatorCount} events=${result.refreshCounts.eventCount} feature_rows=${result.layerStatus.featureRows} latest_macro_date=${result.layerStatus.latestFeatureTradeDate ?? "none"}`,
  };
}

async function buildFeatureTargetResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Feature/target build skipped because DATABASE_URL is missing.",
    };
  }

  await withClient(async (client) => {
    await rebuildFeatureAndTargetTables(client);
  });

  return {
    status: "completed",
    notes: "sector/stock feature and target tables rebuilt.",
  };
}

async function buildStockDisclosureDailyResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Stock disclosure daily build skipped because DATABASE_URL is missing.",
    };
  }

  await withClient(async (client) => {
    await rebuildStockDisclosureDaily(client);
  });

  return {
    status: "completed",
    notes: "stock_disclosure_daily rebuilt from dart_disclosure_event.",
  };
}

async function loadDartFinancialStatementsResult(tradeDate) {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "DART financial raw load skipped because DATABASE_URL is missing.",
    };
  }

  const candidates = await withClient((client) => getFinancialDisclosureCandidates(client, tradeDate));
  if (candidates.length === 0) {
    return {
      status: "empty",
      notes: `No periodic DART disclosures found for ${tradeDate}.`,
    };
  }

  const allRows = [];
  const attemptNotes = [];
  let collectedCandidateCount = 0;

  for (const candidate of candidates) {
    const inferred = inferFinancialReportRequest(candidate.report_name, candidate.filed_date);
    if (!inferred) {
      attemptNotes.push(`${candidate.ticker}: skipped (unrecognized report name ${candidate.report_name})`);
      continue;
    }

    let candidateRows = [];
    for (const fsDiv of ["CFS", "OFS"]) {
      const result = await collectDartFinancialStatementRaw({
        ticker: candidate.ticker,
        corpCode: candidate.corp_code,
        businessYear: inferred.businessYear,
        reportCode: inferred.reportCode,
        fsDiv,
        disclosedAt: candidate.filed_date,
      });

      if ((result.rows ?? []).length > 0) {
        candidateRows = candidateRows.concat(result.rows);
      }
    }

    if (candidateRows.length > 0) {
      collectedCandidateCount += 1;
      allRows.push(...candidateRows);
      attemptNotes.push(`${candidate.ticker}: ${candidateRows.length} rows`);
    } else {
      attemptNotes.push(`${candidate.ticker}: empty`);
    }
  }

  const persisted = await maybePersistDartFinancialRaw(allRows);
  return {
    status: allRows.length > 0 ? "completed" : "empty",
    notes: [
      `Periodic filings=${candidates.length}`,
      `collected=${collectedCandidateCount}`,
      `raw_rows=${allRows.length}`,
      persisted ? "stock_financial_statement_raw upserted." : "DB upsert skipped.",
      attemptNotes.slice(0, 10).join(" | "),
    ].filter(Boolean).join(" | "),
  };
}

async function buildStockFinancialDailyResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Stock financial daily build skipped because DATABASE_URL is missing.",
    };
  }

  const counts = await withClient(async (client) => {
    await rebuildStockFinancialSnapshots(client);
    await rebuildStockFinancialRatioSnapshots(client);
    await rebuildStockFinancialAsofDaily(client);
    return getStockFinancialRefreshCounts(client);
  });

  return {
    status: "completed",
    notes: `financial refresh complete | raw=${counts.raw_count} snapshot=${counts.snapshot_count} ratio=${counts.ratio_count} asof=${counts.asof_count}`,
  };
}

async function runPredictionModelsResult() {
  if (!getEnv("DATABASE_URL")) {
    return {
      status: "planned",
      notes: "Prediction run skipped because DATABASE_URL is missing.",
    };
  }

  return withClient(async (client) => {
    const models = (await getActiveModels(client)).filter((row) => !row.metadata?.ticker);
    if (models.length === 0) {
      return {
        status: "planned",
        notes: "No active models found. Run npm run model:train first.",
      };
    }

    const summaries = [];
    const sectorModelRow = models.find((row) => row.model_type === "sector");
    const stockModelRow = models.find((row) => row.model_type === "stock");
    if (sectorModelRow) {
      const metadata = sectorModelRow.metadata ?? {};
      if (!metadata.model) {
        summaries.push("sector: skipped (missing model metadata)");
      } else {
        const featureRows = await getLatestPredictionFeatureRows(client, "sector");
        if (featureRows.length === 0) {
          summaries.push("sector: skipped (no feature rows)");
        } else {
          const predictionDate = featureRows[0].trade_date;
          const ranked = rankPredictionRows(featureRows.map((row) => ({
            sector_code: row.sector_code,
            sector_name: row.sector_name,
            probability: predictProbability(metadata.model, row),
          })), "sector");
          await replaceSectorPredictions(client, predictionDate, sectorModelRow.model_version, ranked);
          summaries.push(`sector: ${ranked.length} rows for ${predictionDate}`);
        }
      }
    }

    if (stockModelRow) {
      const metadata = stockModelRow.metadata ?? {};
      if (!metadata.model) {
        summaries.push("stock: skipped (missing model metadata)");
      } else {
        const featureRows = await getLatestPredictionFeatureRows(client, "stock");
        if (featureRows.length === 0) {
          summaries.push("stock: skipped (no financially filtered stock feature rows)");
        } else {
          const predictionDate = featureRows[0].trade_date;
          const ranked = rankPredictionRows(featureRows.map((row) => ({
            ticker: row.ticker,
            sector_code: row.sector_code,
            sector_name: row.sector_name,
            probability: predictProbability(metadata.model, row),
            pre_filter_status: row.pre_filter_status ?? null,
            financial_judgement: row.financial_judgement ?? null,
            financial_risk_score: row.financial_risk_score ?? null,
          })), "stock");
          await replaceStockPredictions(client, predictionDate, stockModelRow.model_version, ranked);
          summaries.push(`stock: ${ranked.length} rows for ${predictionDate} | all financially filtered stocks`);
        }
      }
    }

    await refreshPredictionEvaluations(client);

    return {
      status: "completed",
      notes: summaries.join(" | "),
    };
  });
}

async function executeStep(stepName, tradeDate, mode) {
  const kiwoomOptions = buildKiwoomCollectionOptions(mode);
  switch (stepName) {
    case "validate_trade_date":
      return {
        status: isWeekend(tradeDate) ? "skipped" : "completed",
        notes: isWeekend(tradeDate)
          ? "Weekend only. KRX holiday calendar integration is still pending."
          : "Trade date passed basic validation.",
      };
    case "sync_stock_master": {
      const result = await collectStockMaster(tradeDate);
      const persisted = await maybePersistStockMaster(result.rows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "stock_master upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_kiwoom_stock_info": {
      const refreshDecision = await shouldRunKiwoomStockInfo();
      if (!refreshDecision.shouldRun) {
        return {
          status: "skipped",
          notes: `Skipped Kiwoom stock info refresh. ${refreshDecision.reason}`,
        };
      }
      const result = await collectKiwoomStockInfo(tradeDate, {
        tickerLimit: kiwoomOptions.stockInfoTickerLimit,
      });
      const persisted = await maybePersistKiwoomStockInfo(
        result.classificationRows,
        result.masterRows,
      );
        return {
          status: result.status,
          notes: `${result.detail} | ${refreshDecision.reason} | ${persisted ? "stock_master metadata and stock_industry_classification upserted." : "DB upsert skipped."}`,
        };
      }
    case "load_kiwoom_basic_financials": {
      const result = await collectKiwoomBasicFinancials(tradeDate);
      await withClient((client) => upsertStockKiwoomBasicFinancialRows(client, result.rows));
      return {
        status: result.status,
        notes: `${result.detail} | stock_kiwoom_basic_financial_daily upserted.`,
      };
    }
    case "load_market_daily_factors": {
      const results = await Promise.allSettled([
        collectMarketFactors(tradeDate),
        collectEcosFactors(tradeDate),
        collectFredFactors(tradeDate),
        collectAlphaVantageChinaProxy(tradeDate),
        collectChinaMacroFactors(tradeDate),
        collectBdiFactors(tradeDate),
        collectScfiFactors(tradeDate),
        collectYahooGoldFactors(tradeDate),
        collectYahooCopperFactors(tradeDate),
        collectYahooSemiconductorPeerFactors(tradeDate),
        collectSemiconductorAiCapexFactors(tradeDate),
        collectSemiconductorFoundryProxyFactors(tradeDate),
        collectSemiconductorMemoryFactors(tradeDate),
      ]);
      const krx = settledCollectorResult(results[0], "collectMarketFactors");
      const ecos = settledCollectorResult(results[1], "collectEcosFactors");
      const fred = settledCollectorResult(results[2], "collectFredFactors");
      const alphaVantage = settledCollectorResult(results[3], "collectAlphaVantageChinaProxy");
      const chinaMacro = settledCollectorResult(results[4], "collectChinaMacroFactors");
      const bdi = settledCollectorResult(results[5], "collectBdiFactors");
      const scfi = settledCollectorResult(results[6], "collectScfiFactors");
      const yahooGold = settledCollectorResult(results[7], "collectYahooGoldFactors");
      const yahooCopper = settledCollectorResult(results[8], "collectYahooCopperFactors");
      const yahooSemiconductorPeers = settledCollectorResult(results[9], "collectYahooSemiconductorPeerFactors");
      const semiconductorAiCapex = settledCollectorResult(results[10], "collectSemiconductorAiCapexFactors");
      const semiconductorFoundryProxy = settledCollectorResult(results[11], "collectSemiconductorFoundryProxyFactors");
      const semiconductorMemory = settledCollectorResult(results[12], "collectSemiconductorMemoryFactors");
      const semiconductorExternalRows = [
        ...(semiconductorAiCapex.rows ?? []),
        ...(semiconductorFoundryProxy.rows ?? []),
        ...(semiconductorMemory.rows ?? []),
      ];
      const semiconductorExternalPersisted = await maybePersistSemiconductorExternalFactors(
        semiconductorExternalRows,
      );
      const semiconductorAiCapexEventsPersisted = await maybePersistSemiconductorAiCapexEvents(
        semiconductorAiCapex.eventRows ?? [],
      );
      const mergedRow = mergeRows(
        krx.row,
        ecos.row,
        fred.row,
        alphaVantage.row,
        chinaMacro.row,
        bdi.row,
        scfi.row,
        yahooGold.row,
        yahooCopper.row,
        yahooSemiconductorPeers.row,
        semiconductorAiCapex.row,
        semiconductorFoundryProxy.row,
        semiconductorMemory.row,
      );
      const persisted = krx.status === "completed" ? await maybePersistMarketFactors(mergedRow) : false;
      const statuses = [
        krx.status,
        ecos.status,
        fred.status,
        alphaVantage.status,
        chinaMacro.status,
        bdi.status,
        scfi.status,
        yahooGold.status,
        yahooCopper.status,
        yahooSemiconductorPeers.status,
        semiconductorAiCapex.status,
        semiconductorFoundryProxy.status,
        semiconductorMemory.status,
      ];
      const status = statuses.includes("completed")
        ? krx.status === "completed"
          ? statuses.includes("warning")
            ? "warning"
            : "completed"
          : "empty"
        : statuses.includes("failed")
          ? "failed"
          : statuses.includes("blocked")
            ? "blocked"
            : "planned";
      return {
        status,
        notes: [
          krx.detail,
          ecos.detail,
          fred.detail,
          alphaVantage.detail,
          chinaMacro.detail,
          bdi.detail,
          scfi.detail,
          yahooGold.detail,
          yahooCopper.detail,
          yahooSemiconductorPeers.detail,
          semiconductorAiCapex.detail,
          semiconductorFoundryProxy.detail,
          semiconductorMemory.detail,
          semiconductorExternalPersisted
            ? `semiconductor_external_factor_daily upserted (${semiconductorExternalRows.length} rows).`
            : semiconductorExternalRows.length > 0
              ? "semiconductor_external_factor_daily upsert skipped."
              : "semiconductor external raw rows empty.",
          semiconductorAiCapexEventsPersisted
            ? `semiconductor_ai_capex_event upserted (${semiconductorAiCapex.eventRows.length} events).`
            : "semiconductor_ai_capex_event upsert skipped.",
          persisted
            ? "market_daily_factors upserted."
            : krx.status === "completed"
              ? "DB upsert skipped."
              : "DB upsert skipped because KRX market data was empty.",
        ].join(" | "),
      };
    }
    case "load_stock_daily_snapshot": {
      const result = await collectStockDailySnapshot(tradeDate);
      const persisted = await maybePersistStockDaily(result.rows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "stock_daily_snapshot upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_kiwoom_foreign_ownership": {
      const result = await collectKiwoomForeignOwnership(tradeDate, {
        tickerLimit: kiwoomOptions.foreignOwnershipTickerLimit,
      });
      const persisted = await maybePersistStockForeignOwnership(result.rows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "stock_foreign_ownership_daily upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_kiwoom_investor_flow_ranks": {
      const result = await collectKiwoomInvestorFlowRanks(tradeDate);
      const persisted = await maybePersistStockInvestorFlowRanks(result.rows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "stock_investor_flow_rank_snapshot upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_kiwoom_short_sale": {
      const result = await collectKiwoomShortSale(tradeDate, {
        tickerLimit: kiwoomOptions.shortSaleTickerLimit,
      });
      const persisted = await maybePersistStockShortSale(result.rows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "stock_short_sale_daily upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_kiwoom_themes": {
      const result = await collectKiwoomThemes(tradeDate, {
        themeGroupLimit: kiwoomOptions.themeGroupLimit,
      });
      const persisted = await maybePersistThemeRows(result.groupRows, result.componentRows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "theme snapshots upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_kiwoom_program_trading": {
      const result = await collectKiwoomProgramTrading(tradeDate);
      const persisted = await maybePersistStockProgramTrading(result.rows);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "stock_program_trading_daily upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_dart_disclosure_events": {
      const result = await collectDartDisclosureEvents(tradeDate);
      const persisted = await maybePersistDartDisclosure(result);
      return {
        status: result.status,
        notes: `${result.detail} | ${persisted ? "dart disclosure rows upserted." : "DB upsert skipped."}`,
      };
    }
    case "load_dart_financial_statements":
      return loadDartFinancialStatementsResult(tradeDate);
    case "build_stock_disclosure_daily":
      return buildStockDisclosureDailyResult();
    case "build_stock_financial_daily":
      return buildStockFinancialDailyResult();
    case "build_sector_daily_snapshot":
      return buildSectorSnapshotResult();
    case "build_stock_trait_profiles":
      return buildStockTraitProfilesResult(tradeDate);
    case "build_macro_daily":
      return buildMacroDailyResult();
    case "build_feature_target_daily":
      return buildFeatureTargetResult();
    case "run_prediction_models":
      return {
        status: "skipped",
        notes: "Legacy sector/stock predictions are retired; industry and individual predictions run in dedicated nightly steps.",
      };
    case "run_quality_checks":
      return buildQualityCheckResult();
    default:
      throw new Error(`Unknown batch step: ${stepName}`);
  }
}

function normalizeStepError(error) {
  return error instanceof Error ? error.message : String(error);
}

function settledCollectorResult(result, fallbackCollector) {
  if (result.status === 'fulfilled') {
    return result.value;
  }

  return {
    collector: fallbackCollector,
    status: 'failed',
    detail: normalizeStepError(result.reason),
    row: null,
    rows: [],
  };
}

async function persistPlan(runId, payload) {
  const outputDir = path.resolve(process.cwd(), getEnv("BATCH_OUTPUT_DIR", "artifacts/batch-runs"));
  await mkdir(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, `${runId}.json`);
  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(payload, null, 2), "utf8");
  await rename(temporaryPath, outputPath);
  return outputPath;
}

async function loadLatestPendingCheckpoint() {
  const outputDir = path.resolve(process.cwd(), getEnv("BATCH_OUTPUT_DIR", "artifacts/batch-runs"));
  const names = await readdir(outputDir).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const candidates = await Promise.all(names.filter((name) => /^(backfill|daily)-\d+\.json$/.test(name)).map(async (name) => ({
    name,
    modifiedAt: (await stat(path.join(outputDir, name))).mtimeMs,
  })));
  candidates.sort((a, b) => b.modifiedAt - a.modifiedAt);
  for (const candidate of candidates) {
    let payload;
    try {
      payload = JSON.parse(await readFile(path.join(outputDir, candidate.name), "utf8"));
    } catch (error) {
      console.warn(`[batch] unreadable checkpoint ${candidate.name}: ${error.message}`);
      continue;
    }
    if (payload.run_id !== candidate.name.slice(0, -5)
      || !["daily", "backfill"].includes(payload.mode)
      || !Array.isArray(payload.targets)) continue;
    if (payload.checkpoint_version === 1 && ["running", "failed"].includes(payload.run_status)) {
      return payload;
    }
  }
  return null;
}

function addCalendarDays(dateText, offset) {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function canReplayCurrentKiwoomSnapshot(tradeDate) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (tradeDate === today) return true;
  const todayCheck = await getKrxBusinessDayCheck(today);
  if (!todayCheck.available || todayCheck.isBusinessDay !== false) return false;
  let cursor = addCalendarDays(today, -1);
  for (let days = 0; days < 10; days += 1, cursor = addCalendarDays(cursor, -1)) {
    const check = await getKrxBusinessDayCheck(cursor);
    if (!check.available) return false;
    if (check.isBusinessDay) return cursor === tradeDate;
  }
  return false;
}

async function persistRunToDb(payload) {
  if (!getEnv("DATABASE_URL")) {
    return false;
  }

  await withClient(async (client) => {
    for (const target of payload.targets) {
      const runId = `${payload.run_id}-${target.trade_date}`;
      const startedAt = payload.started_at;
      const finishedAt = new Date().toISOString();
      const status = determineTargetStatus(target);
      await insertBatchRun(client, {
        run_id: runId,
        mode: payload.mode,
        trade_date: target.trade_date,
        started_at: startedAt,
        finished_at: finishedAt,
        status,
        step_count: target.steps.length,
        notes: buildTargetSummary(target),
      });

      for (const step of target.steps) {
        await insertBatchStep(client, runId, {
          ...step,
          started_at: step.started_at ?? startedAt,
          finished_at: step.finished_at ?? finishedAt,
        });
      }
    }
  });

  return true;
}

async function run() {
  if (String(getEnv("BATCH_DEBUG_ARGS", "false")).toLowerCase() === "true") {
    const args = parseArgs(process.argv.slice(2));
    console.log(JSON.stringify({
      argv: process.argv.slice(2),
      parsed: args,
      targets: buildRunTargets(args),
    }, null, 2));
    return;
  }

  const resumeLatest = process.argv.includes("--resume-latest");
  const checkpoint = resumeLatest ? await loadLatestPendingCheckpoint() : null;
  if (resumeLatest && !checkpoint) {
    console.log("[batch] no incomplete checkpoint to resume");
    return;
  }
  const args = checkpoint ? { mode: checkpoint.mode, steps: checkpoint.selected_steps?.join(",") ?? null } : parseArgs(process.argv.slice(2));
  const runId = checkpoint?.run_id ?? `${args.mode}-${Date.now()}`;
  const targets = checkpoint?.targets.map((target) => target.trade_date) ?? buildRunTargets(args);
  const selectedSteps = args.steps ? new Set(args.steps.split(",").map((name) => name.trim()).filter(Boolean)) : null;
  if (selectedSteps) {
    const knownSteps = new Set(BATCH_STEPS.map((step) => step.name));
    const unknown = [...selectedSteps].filter((name) => !knownSteps.has(name));
    if (unknown.length) throw new Error(`Unknown batch steps: ${unknown.join(", ")}`);
  }
  const derivedSteps = new Set([
    "load_kiwoom_stock_info",
    "build_stock_disclosure_daily",
    "build_stock_financial_daily",
    "build_sector_daily_snapshot",
    "build_stock_trait_profiles",
    "build_macro_daily",
    "build_feature_target_daily",
    "run_prediction_models",
  ]);
  const requestPaceMs = Number(getEnv("BATCH_TARGET_DELAY_MS", "250"));

  const payload = checkpoint ?? {
    checkpoint_version: 1,
    run_status: "running",
    run_id: runId,
    mode: args.mode,
    selected_steps: selectedSteps ? [...selectedSteps] : null,
    started_at: new Date().toISOString(),
    sources: SOURCE_MAP,
    targets: await Promise.all(targets.map(async (tradeDate) => {
      const businessDayCheck = await getKrxBusinessDayCheck(tradeDate);
      const skipped = isWeekend(tradeDate) || (businessDayCheck.available && businessDayCheck.isBusinessDay === false);
      const reason = isWeekend(tradeDate)
        ? "Weekend only. KRX holiday calendar integration is still pending."
        : businessDayCheck.available && businessDayCheck.isBusinessDay === false
          ? `exchange_calendars confirmed non-business day (${businessDayCheck.reason})`
          : null;

      return {
        trade_date: tradeDate,
        skipped,
        reason,
        business_day_check: businessDayCheck,
        steps: BATCH_STEPS.map((step, index) => createStepLog(step, index + 1, tradeDate)),
      };
    })),
  };
  if (!checkpoint) await persistPlan(runId, payload);
  const finalExecutableTradeDate = [...payload.targets].reverse().find((target) => !target.skipped)?.trade_date ?? null;
  const configuredRetries = Number(getEnv("BATCH_AUTO_RESUME_RETRIES", "1"));
  const configuredBackoff = Number(getEnv("BATCH_AUTO_RESUME_BACKOFF_MS", "30000"));
  const maxAutoRetries = Number.isFinite(configuredRetries) && configuredRetries >= 0 ? Math.min(3, Math.floor(configuredRetries)) : 1;
  const retryBackoffMs = Number.isFinite(configuredBackoff) && configuredBackoff >= 0 ? configuredBackoff : 30000;
  const initialResumePoint = checkpoint ? findResumePoint(payload) : null;
  const retainCurrentOnly = resumeLatest && initialResumePoint
    ? !(await canReplayCurrentKiwoomSnapshot(payload.targets[initialResumePoint.targetIndex].trade_date))
    : false;
  let resumePoint = initialResumePoint;
  let attempt = 0;
  let hasBlockingIssue = false;

  for (;;) {
    if (resumePoint) {
      const step = payload.targets[resumePoint.targetIndex].steps[resumePoint.stepIndex];
      console.log(`[batch] resuming ${payload.targets[resumePoint.targetIndex].trade_date} at ${step.step_name} attempt=${attempt + 1}`);
      try {
        resetFromResumePoint(payload, resumePoint, { retainCurrentOnly });
      } catch (error) {
        payload.run_status = "requires_manual_backfill";
        payload.blocked_reason = error.message;
        await persistPlan(runId, payload);
        throw error;
      }
    }
    payload.run_status = "running";
    payload.resume_attempts = attempt;
    await persistPlan(runId, payload);

    for (const target of payload.targets) {
      if (target.skipped) continue;

      for (const step of target.steps) {
        if (step.status !== "planned") continue;
        if (selectedSteps && !selectedSteps.has(step.step_name)) {
          step.status = "skipped";
          step.notes = "Not selected for this targeted backfill.";
          await persistPlan(runId, payload);
          continue;
        }
        if (args.mode === "backfill" && derivedSteps.has(step.step_name)
          && target.trade_date !== finalExecutableTradeDate) {
          step.status = "skipped";
          step.notes = "Deferred until the final backfill date to avoid rebuilding derived tables repeatedly.";
          await persistPlan(runId, payload);
          continue;
        }
        if (PREDICTION_DEPENDENT_STEPS.has(step.step_name) && targetHasCriticalEmptyStep(target)) {
          step.status = "skipped";
          step.notes = "Skipped because a critical KRX source returned no rows; stale feature and prediction writes are blocked.";
          await persistPlan(runId, payload);
          continue;
        }

        step.status = "running";
        step.started_at = new Date().toISOString();
        await persistPlan(runId, payload);
        try {
          const result = await executeStep(step.step_name, target.trade_date, args.mode);
          step.finished_at = new Date().toISOString();
          const annotated = annotateStepResult(step, result);
          step.status = annotated.status;
          step.notes = annotated.notes;
        } catch (error) {
          step.status = "failed";
          step.notes = summarizeError(error);
          step.finished_at = new Date().toISOString();
        }
        await persistPlan(runId, payload);
      }

      target.reason = buildTargetSummary(target);
      await persistPlan(runId, payload);
      if (requestPaceMs > 0 && target !== payload.targets.at(-1)) await sleep(requestPaceMs);
    }

    hasBlockingIssue = payload.targets.some((target) => ["failed", "blocked"].includes(determineTargetStatus(target)));
    if (!hasBlockingIssue || attempt >= maxAutoRetries) break;
    resumePoint = findResumePoint(payload);
    if (!resumePoint) break;
    attempt += 1;
    console.warn(`[batch] incomplete; retrying from failed step after ${retryBackoffMs}ms (${attempt}/${maxAutoRetries})`);
    await sleep(retryBackoffMs);
  }

  payload.run_status = hasBlockingIssue ? "failed" : "running";
  payload.finished_at = new Date().toISOString();
  const outputPath = await persistPlan(runId, payload);
  const dbPersisted = await persistRunToDb(payload);
  if (!hasBlockingIssue) {
    payload.run_status = "complete";
    await persistPlan(runId, payload);
  }
  const statusSummary = summarizeTargetStatuses(payload.targets);

  console.log(`Batch plan created: ${runId}`);
  console.log(`Mode: ${args.mode}`);
  console.log(`Targets: ${targets.length}`);
  console.log(`Plan file: ${outputPath}`);
  console.log(`DB logging: ${dbPersisted ? "enabled" : "skipped (DATABASE_URL missing)"}`);
  console.log(`Target status summary: ${statusSummary}`);
  console.log("");

  for (const target of payload.targets) {
    const prefix = target.skipped ? "[SKIP]" : "[PLAN]";
    console.log(`${prefix} ${target.trade_date}`);
    if (target.reason) {
      console.log(`  summary: ${target.reason}`);
      if (target.skipped) {
        continue;
      }
    }

    for (const step of target.steps) {
      console.log(`  ${String(step.step_order).padStart(2, "0")}. ${step.step_name} (${step.status})`);
      if (step.status === "failed" || step.status === "warning" || step.status === "blocked") {
        console.log(`      ${truncateText(step.notes, 240)}`);
      }
    }
  }

  if (hasBlockingIssue) {
    process.exitCode = 1;
  }
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
