import { closePool, withAdvisoryLock, withClient, withDeadlockRetry } from "./lib/db.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";
import { classifyStockStrategy, groupRankedRowsByStrategy } from "./lib/stock-strategy.mjs";
import {
  getActiveModels,
  getLatestPredictionFeatureRows,
  refreshPredictionEvaluations,
  replaceSectorPredictions,
  replaceStockPredictions,
} from "./repositories/prediction-pipeline.mjs";

const STOCK_PROGRAM_NET_BUY_ALPHA = 0.03;
const STOCK_PROGRAM_TRADE_RATIO_ALPHA = 0.02;
const STOCK_PROGRAM_NET_BUY_FEATURE = "program_net_buy_ratio_1d";
const STOCK_PROGRAM_TRADE_RATIO_FEATURE = "program_trade_ratio_1d";
const PREDICTION_WRITE_LOCK_KEY = 42011;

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

function rankRows(rows, mode = "sector") {
  const featureStats = mode === "stock"
    ? buildFeatureStats(rows, [STOCK_PROGRAM_NET_BUY_FEATURE, STOCK_PROGRAM_TRADE_RATIO_FEATURE])
    : null;

  return rows
    .map((row) => {
      const score = mode === "stock"
        ? row.probability
          + (STOCK_PROGRAM_NET_BUY_ALPHA * getFeatureZScore(row, STOCK_PROGRAM_NET_BUY_FEATURE, featureStats))
          + (STOCK_PROGRAM_TRADE_RATIO_ALPHA * getFeatureZScore(row, STOCK_PROGRAM_TRADE_RATIO_FEATURE, featureStats))
          + (toFiniteNumber(row.strategy_score_adjustment) ?? 0)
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

function getSerializedModel(modelRow) {
  const metadata = modelRow.metadata ?? {};
  return metadata.model;
}

async function run() {
  const result = await withClient(async (client) => {
    return withAdvisoryLock(client, PREDICTION_WRITE_LOCK_KEY, async () => {
      const models = await getActiveModels(client);
      const outputs = [];
      const sectorModelRow = models.find((row) => row.model_type === "sector");
      const stockModelRow = models.find((row) => row.model_type === "stock");
      let latestSectorPredictionDate = null;
      let latestStockPredictionDate = null;

      if (sectorModelRow) {
        const sectorModel = getSerializedModel(sectorModelRow);
        if (!sectorModel) {
          outputs.push({
            modelType: "sector",
            modelVersion: sectorModelRow.model_version,
            status: "skipped",
            reason: "Model metadata is missing serialized weights.",
          });
        } else {
          const featureRows = await getLatestPredictionFeatureRows(client, "sector");
          if (featureRows.length === 0) {
            outputs.push({
              modelType: "sector",
              modelVersion: sectorModelRow.model_version,
              status: "skipped",
              reason: "No feature rows available for latest trade date.",
            });
          } else {
            const predictionDate = featureRows[0].trade_date;
            const ranked = rankRows(featureRows.map((row) => ({
              sector_code: row.sector_code,
              sector_name: row.sector_name,
              probability: predictProbability(sectorModel, row),
            })), "sector");
            await withDeadlockRetry(() => replaceSectorPredictions(client, predictionDate, sectorModelRow.model_version, ranked));
            latestSectorPredictionDate = predictionDate;
            outputs.push({
              modelType: "sector",
              modelVersion: sectorModelRow.model_version,
              predictionDate,
              rows: ranked.length,
              status: "completed",
            });
          }
        }
      }

      if (stockModelRow) {
        const stockModel = getSerializedModel(stockModelRow);
        if (!stockModel) {
          outputs.push({
            modelType: "stock",
            modelVersion: stockModelRow.model_version,
            status: "skipped",
            reason: "Model metadata is missing serialized weights.",
          });
        } else {
          const featureRows = await getLatestPredictionFeatureRows(client, "stock");
          if (featureRows.length === 0) {
            outputs.push({
              modelType: "stock",
              modelVersion: stockModelRow.model_version,
              status: "skipped",
              reason: "No financially filtered stock feature rows available.",
            });
          } else {
            const predictionDate = featureRows[0].trade_date;
            const ranked = groupRankedRowsByStrategy(rankRows(featureRows.map((row) => {
              const strategy = classifyStockStrategy(row);
              return {
                ticker: row.ticker,
                sector_code: row.sector_code,
                sector_name: row.sector_name,
                probability: predictProbability(stockModel, row),
                pre_filter_status: row.pre_filter_status ?? null,
                financial_judgement: row.financial_judgement ?? null,
                financial_risk_score: row.financial_risk_score ?? null,
                financial_reason_summary: row.financial_reason_summary ?? null,
                strategy_type: strategy.strategyType,
                strategy_reason: strategy.strategyReason,
                strategy_score_adjustment: strategy.scoreAdjustment,
              };
            }), "stock"));
            await withDeadlockRetry(() => replaceStockPredictions(client, predictionDate, stockModelRow.model_version, ranked));
            latestStockPredictionDate = predictionDate;
            outputs.push({
              modelType: "stock",
              modelVersion: stockModelRow.model_version,
              predictionDate,
              rows: ranked.length,
              status: "completed",
            });
          }
        }
      }

      await withDeadlockRetry(() => refreshPredictionEvaluations(client, {
        sectorDateFrom: latestSectorPredictionDate,
        sectorDateTo: latestSectorPredictionDate,
        sectorModelVersion: sectorModelRow?.model_version ?? null,
        stockDateFrom: latestStockPredictionDate,
        stockDateTo: latestStockPredictionDate,
        stockModelVersion: stockModelRow?.model_version ?? null,
      }));

      return outputs;
    });
  });

  console.log(JSON.stringify(result, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
