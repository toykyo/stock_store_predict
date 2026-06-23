import { closePool, withAdvisoryLock, withClient, withDeadlockRetry } from "./lib/db.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";
import { classifyStockStrategy, groupRankedRowsByStrategy } from "./lib/stock-strategy.mjs";
import {
  getActiveModels,
  getHistoricalPredictionFeatureRows,
  refreshPredictionEvaluations,
} from "./repositories/prediction-pipeline.mjs";

const STOCK_PROGRAM_NET_BUY_ALPHA = 0.03;
const STOCK_PROGRAM_TRADE_RATIO_ALPHA = 0.02;
const STOCK_PROGRAM_NET_BUY_FEATURE = "program_net_buy_ratio_1d";
const STOCK_PROGRAM_TRADE_RATIO_FEATURE = "program_trade_ratio_1d";
const PREDICTION_WRITE_LOCK_KEY = 42011;

function toDateText(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}

function chunk(array, size) {
  const output = [];
  for (let index = 0; index < array.length; index += size) {
    output.push(array.slice(index, index + size));
  }
  return output;
}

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

function rankRowsByDate(rows, modelType) {
  const grouped = new Map();

  for (const row of rows) {
    const tradeDate = toDateText(row.trade_date);
    if (!grouped.has(tradeDate)) {
      grouped.set(tradeDate, []);
    }
    grouped.get(tradeDate).push(row);
  }

  const ranked = [];
  for (const [tradeDate, groupRows] of grouped.entries()) {
    const featureStats = modelType === "stock"
      ? buildFeatureStats(groupRows, [STOCK_PROGRAM_NET_BUY_FEATURE, STOCK_PROGRAM_TRADE_RATIO_FEATURE])
      : null;

    groupRows
      .map((row) => {
        const score = modelType === "stock"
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
      .forEach((row, index) => {
        ranked.push({
          ...row,
          prediction_date: tradeDate,
          rank: index + 1,
        });
      });
  }

  return ranked;
}

async function deleteHistoricalPredictions(client, modelType, modelVersion, cutoffDate) {
  if (modelType === "sector") {
    await client.query(
      `
        delete from sector_prediction_daily
        where model_version = $1
          and prediction_date <= $2
      `,
      [modelVersion, cutoffDate],
    );
    await client.query(
      `
        delete from prediction_evaluation_daily
        where model_version = $1
          and entity_type = 'sector'
          and prediction_date <= $2
      `,
      [modelVersion, cutoffDate],
    );
    return;
  }

  await client.query(
    `
      delete from stock_prediction_daily
      where model_version = $1
        and prediction_date <= $2
    `,
    [modelVersion, cutoffDate],
  );
  await client.query(
    `
      delete from prediction_evaluation_daily
      where model_version = $1
        and entity_type = 'stock'
        and prediction_date <= $2
    `,
    [modelVersion, cutoffDate],
  );
}

async function insertSectorPredictionBatch(client, rows) {
  if (rows.length === 0) {
    return;
  }

  const values = [];
  const placeholders = rows.map((row, index) => {
    const offset = index * 7;
    values.push(
      row.prediction_date,
      row.sector_code,
      row.sector_name,
      row.model_version,
      row.probability,
      row.score,
      row.rank,
    );
    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, current_timestamp)`;
  });

  await client.query(
    `
      insert into sector_prediction_daily (
        prediction_date,
        sector_code,
        sector_name,
        model_version,
        probability,
        score,
        rank,
        created_at
      )
      values ${placeholders.join(", ")}
      on conflict (prediction_date, sector_code, model_version) do update
      set sector_name = excluded.sector_name,
          probability = excluded.probability,
          score = excluded.score,
          rank = excluded.rank,
          created_at = current_timestamp
    `,
    values,
  );
}

async function insertStockPredictionBatch(client, rows) {
  if (rows.length === 0) {
    return;
  }

  const values = [];
  const placeholders = rows.map((row, index) => {
    const offset = index * 15;
    values.push(
      row.prediction_date,
      row.ticker,
      row.sector_code,
      row.sector_name,
      row.model_version,
      row.probability,
      row.score,
      row.rank,
      row.strategy_type ?? "neutral",
      row.strategy_rank ?? null,
      row.strategy_reason ?? null,
      row.pre_filter_status ?? "pass",
      row.financial_judgement ?? "unavailable",
      row.financial_risk_score ?? null,
      row.financial_reason_summary ?? null,
    );
    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10}, $${offset + 11}, $${offset + 12}, $${offset + 13}, $${offset + 14}, $${offset + 15}, current_timestamp)`;
  });

  await client.query(
    `
      insert into stock_prediction_daily (
        prediction_date,
        ticker,
        sector_code,
        sector_name,
        model_version,
        probability,
        score,
        rank,
        strategy_type,
        strategy_rank,
        strategy_reason,
        pre_filter_status,
        financial_judgement,
        financial_risk_score,
        financial_reason_summary,
        created_at
      )
      values ${placeholders.join(", ")}
      on conflict (prediction_date, ticker, model_version) do update
      set sector_code = excluded.sector_code,
          sector_name = excluded.sector_name,
          probability = excluded.probability,
          score = excluded.score,
          rank = excluded.rank,
          strategy_type = excluded.strategy_type,
          strategy_rank = excluded.strategy_rank,
          strategy_reason = excluded.strategy_reason,
          pre_filter_status = excluded.pre_filter_status,
          financial_judgement = excluded.financial_judgement,
          financial_risk_score = excluded.financial_risk_score,
          financial_reason_summary = excluded.financial_reason_summary,
          created_at = current_timestamp
    `,
    values,
  );
}

async function evaluateModelHistory(client, modelRow) {
  const modelType = modelRow.model_type;
  const modelVersion = modelRow.model_version;
  const metadata = modelRow.metadata ?? {};
  const model = metadata.model;

  if (!model) {
    return {
      modelType,
      modelVersion,
      status: "skipped",
      reason: "Model metadata is missing serialized weights.",
    };
  }

  const featureRows = await getHistoricalPredictionFeatureRows(client, modelType);
  if (featureRows.length === 0) {
    return {
      modelType,
      modelVersion,
      status: "skipped",
      reason: "No evaluable feature rows were found.",
    };
  }

  const cutoffDate = String(featureRows.at(-1).trade_date).slice(0, 10);
  const predictionDateFrom = toDateText(featureRows[0].trade_date);
  const predictionDateTo = toDateText(featureRows.at(-1).trade_date);
  await deleteHistoricalPredictions(client, modelType, modelVersion, predictionDateTo);

  const rankedRows = rankRowsByDate(
    featureRows.map((row) => ({
      ...row,
      model_version: modelVersion,
      probability: predictProbability(model, row),
    })),
    modelType,
  );
  const enrichedRows = modelType === "stock"
    ? groupRankedRowsByStrategy(rankedRows.map((row) => {
      const strategy = classifyStockStrategy(row);
      return {
        ...row,
        strategy_type: strategy.strategyType,
        strategy_reason: strategy.strategyReason,
        strategy_score_adjustment: strategy.scoreAdjustment,
      };
    }))
    : rankedRows;

  const batches = chunk(enrichedRows, 500);
  for (const batch of batches) {
    if (modelType === "sector") {
      await insertSectorPredictionBatch(client, batch);
    } else {
      await insertStockPredictionBatch(client, batch);
    }
  }

  return {
    modelType,
    modelVersion,
    status: "completed",
    predictionDateFrom,
    predictionDateTo,
    rows: enrichedRows.length,
    dates: new Set(featureRows.map((row) => toDateText(row.trade_date))).size,
    rankedRows: enrichedRows,
  };
}

async function run() {
  const result = await withClient(async (client) => {
    return withAdvisoryLock(client, PREDICTION_WRITE_LOCK_KEY, async () => {
      const models = await getActiveModels(client);
      const outputs = [];
      const sectorModelRow = models.find((row) => row.model_type === "sector");
      const stockModelRow = models.find((row) => row.model_type === "stock");
      let sectorWindow = null;
      let stockWindow = null;

      if (sectorModelRow) {
        const sectorOutput = await withDeadlockRetry(() => evaluateModelHistory(client, sectorModelRow));
        sectorWindow = sectorOutput.status === "completed"
          ? {
            from: sectorOutput.predictionDateFrom,
            to: sectorOutput.predictionDateTo,
            modelVersion: sectorModelRow.model_version,
          }
          : null;
        outputs.push({
          ...sectorOutput,
          rankedRows: undefined,
        });
      }

      if (stockModelRow) {
        const stockOutput = await withDeadlockRetry(() => evaluateModelHistory(client, stockModelRow));
        stockWindow = stockOutput.status === "completed"
          ? {
            from: stockOutput.predictionDateFrom,
            to: stockOutput.predictionDateTo,
            modelVersion: stockModelRow.model_version,
          }
          : null;
        outputs.push({
          ...stockOutput,
          rankedRows: undefined,
        });
      }

      await withDeadlockRetry(() => refreshPredictionEvaluations(client, {
        sectorDateFrom: sectorWindow?.from ?? null,
        sectorDateTo: sectorWindow?.to ?? null,
        sectorModelVersion: sectorWindow?.modelVersion ?? null,
        stockDateFrom: stockWindow?.from ?? null,
        stockDateTo: stockWindow?.to ?? null,
        stockModelVersion: stockWindow?.modelVersion ?? null,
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
