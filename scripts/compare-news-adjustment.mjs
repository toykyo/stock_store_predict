import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";
import { getActiveModels, getHistoricalPredictionFeatureRows } from "./repositories/prediction-pipeline.mjs";

const MAX_ADJUSTMENT = Math.max(0, Math.min(0.05, Number(getEnv("NEWS_MAX_PROBABILITY_ADJUSTMENT", "0.02")) || 0.02));
const TOP_COUNTS = { sector: 5, stock: 20, stock_1d: 20 };

function asNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateText(value) {
  return String(value).slice(0, 10);
}

function clamp(value) {
  return Math.max(0.0001, Math.min(0.9999, value));
}

function newsAdjustment(row, modelType) {
  if (modelType === "sector") {
    return MAX_ADJUSTMENT * Math.max(-1, Math.min(1, asNumber(row.news_market_bias_score))) * Math.max(0, Math.min(1, asNumber(row.news_intensity)));
  }
  return MAX_ADJUSTMENT * Math.max(-1, Math.min(1, asNumber(row.news_signal_score))) * Math.max(0, Math.min(1, asNumber(row.news_attention_score)));
}

function summarize(rows) {
  if (!rows.length) return { picks: 0, hitRate: null, averageReturn: null };
  return {
    picks: rows.length,
    hitRate: rows.filter((row) => asNumber(row.actual_return) > 0).length / rows.length,
    averageReturn: rows.reduce((sum, row) => sum + asNumber(row.actual_return), 0) / rows.length,
  };
}

function compareRows(rows, modelType) {
  const byDate = new Map();
  for (const row of rows) {
    const date = dateText(row.trade_date);
    if (!byDate.has(date)) byDate.set(date, []);
    const baseProbability = predictProbability(row.model, row);
    const adjustment = newsAdjustment(row, modelType);
    byDate.get(date).push({ ...row, baseProbability, adjustedProbability: clamp(baseProbability + adjustment), adjustment });
  }

  const basePicks = [];
  const adjustedPicks = [];
  let affectedDates = 0;
  let overlap = 0;
  for (const dateRows of byDate.values()) {
    if (!dateRows.some((row) => Math.abs(row.adjustment) > 0.000001)) continue;
    affectedDates += 1;
    const base = [...dateRows].sort((a, b) => b.baseProbability - a.baseProbability).slice(0, TOP_COUNTS[modelType]);
    const adjusted = [...dateRows].sort((a, b) => b.adjustedProbability - a.adjustedProbability).slice(0, TOP_COUNTS[modelType]);
    const baseKeys = new Set(base.map((row) => row.ticker ?? row.sector_code));
    overlap += adjusted.filter((row) => baseKeys.has(row.ticker ?? row.sector_code)).length;
    basePicks.push(...base);
    adjustedPicks.push(...adjusted);
  }

  const baseSummary = summarize(basePicks);
  const adjustedSummary = summarize(adjustedPicks);
  return {
    affectedDates,
    topCount: TOP_COUNTS[modelType],
    overlapRate: basePicks.length ? overlap / basePicks.length : null,
    base: baseSummary,
    newsAdjusted: adjustedSummary,
    hitRateDelta: baseSummary.hitRate === null || adjustedSummary.hitRate === null ? null : adjustedSummary.hitRate - baseSummary.hitRate,
    averageReturnDelta: baseSummary.averageReturn === null || adjustedSummary.averageReturn === null ? null : adjustedSummary.averageReturn - baseSummary.averageReturn,
  };
}

async function main() {
  const output = await withClient(async (client) => {
    const models = (await getActiveModels(client)).filter((row) => !row.metadata?.ticker);
    const comparisons = [];
    for (const modelType of ["sector", "stock", "stock_1d"]) {
      const modelRow = models.find((row) => row.model_type === modelType);
      if (!modelRow?.metadata?.model) continue;
      const rows = await getHistoricalPredictionFeatureRows(client, modelType, {
        dateFrom: "2026-01-01",
        dateTo: modelRow.trained_to,
      });
      const withModel = rows.map((row) => ({ ...row, model: modelRow.metadata.model }));
      comparisons.push({
        modelType,
        modelVersion: modelRow.model_version,
        trainedTo: dateText(modelRow.trained_to),
        ...compareRows(withModel, modelType),
      });
    }
    return comparisons;
  });
  console.log(JSON.stringify({ maxProbabilityAdjustment: MAX_ADJUSTMENT, comparisons: output }, null, 2));
}

main()
  .catch((error) => {
    console.error("[news-compare] failed");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closePool);
