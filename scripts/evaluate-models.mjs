import { closePool, withAdvisoryLock, withClient, withDeadlockRetry } from "./lib/db.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";
import { classifyStockStrategy, groupRankedRowsByStrategy } from "./lib/stock-strategy.mjs";
import {
  getActiveModels,
  getHistoricalPredictionDates,
  getHistoricalPredictionFeatureRows,
  refreshPredictionEvaluations,
} from "./repositories/prediction-pipeline.mjs";

const STOCK_PROGRAM_NET_BUY_ALPHA = 0.03;
const STOCK_PROGRAM_TRADE_RATIO_ALPHA = 0.02;
const STOCK_PROGRAM_NET_BUY_FEATURE = "program_net_buy_ratio_1d";
const STOCK_PROGRAM_TRADE_RATIO_FEATURE = "program_trade_ratio_1d";
const PREDICTION_WRITE_LOCK_KEY = 42011;
const DATE_CHUNK_SIZE = {
  sector: 120,
  stock: 20,
};

function parseArgs(argv) {
  const args = {
    from: null,
    to: null,
    modelType: null,
    maxDates: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith("--")) {
      continue;
    }

    const withoutPrefix = raw.slice(2);
    if (withoutPrefix.includes("=")) {
      const [key, value] = withoutPrefix.split("=");
      if ((key === "from" || key === "to" || key === "modelType" || key === "maxDates") && value) {
        args[key] = value;
      }
      continue;
    }

    const key = withoutPrefix;
    const next = argv[index + 1];
    if ((key === "from" || key === "to" || key === "modelType" || key === "maxDates") && next && !next.startsWith("--")) {
      args[key] = next;
      index += 1;
    }
  }

  args.maxDates = args.maxDates === null ? null : Number(args.maxDates);
  return args;
}

function toDateText(value) {
  if (!value) {
    return null;
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  if (value instanceof Date) {
    return formatter.format(value);
  }

  const text = String(value);
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return formatter.format(parsed);
  }

  const matched = text.match(/\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : text.slice(0, 10);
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
    const featureStats = modelType.startsWith("stock")
      ? buildFeatureStats(groupRows, [STOCK_PROGRAM_NET_BUY_FEATURE, STOCK_PROGRAM_TRADE_RATIO_FEATURE])
      : null;

    groupRows
      .map((row) => {
        const score = modelType.startsWith("stock")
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

function applyStockStrategiesByDate(rows) {
  const grouped = new Map();

  for (const row of rows) {
    const predictionDate = row.prediction_date;
    if (!grouped.has(predictionDate)) {
      grouped.set(predictionDate, []);
    }
    grouped.get(predictionDate).push(row);
  }

  const output = [];
  for (const groupRows of grouped.values()) {
    const classified = groupRows.map((row) => {
      const strategy = classifyStockStrategy(row);
      return {
        ...row,
        strategy_type: strategy.strategyType,
        strategy_reason: strategy.strategyReason,
        strategy_score_adjustment: strategy.scoreAdjustment,
      };
    });

    const reranked = rankRowsByDate(classified, "stock");
    output.push(...groupRankedRowsByStrategy(reranked));
  }

  return output;
}

async function deleteHistoricalPredictions(client, modelType, modelVersion, dateFrom, dateTo) {
  if (modelType === "sector") {
    await client.query(
      `
        delete from sector_prediction_daily
        where model_version = $1
          and prediction_date >= $2
          and prediction_date <= $3
      `,
      [modelVersion, dateFrom, dateTo],
    );
    await client.query(
      `
        delete from prediction_evaluation_daily
        where model_version = $1
          and entity_type = 'sector'
          and prediction_date >= $2
          and prediction_date <= $3
      `,
      [modelVersion, dateFrom, dateTo],
    );
    return;
  }

  await client.query(
    `
      delete from stock_prediction_daily
      where model_version = $1
        and prediction_date >= $2
        and prediction_date <= $3
    `,
    [modelVersion, dateFrom, dateTo],
  );
  await client.query(
    `
      delete from prediction_evaluation_daily
      where model_version = $1
        and entity_type = $4
        and prediction_date >= $2
        and prediction_date <= $3
    `,
    [modelVersion, dateFrom, dateTo, modelType],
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

function addOneDay(dateText) {
  if (!dateText) {
    return null;
  }

  const date = new Date(`${dateText}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

async function getEvaluationResumeWindow(client, modelRow, cliArgs) {
  const modelType = modelRow.model_type;
  const modelVersion = modelRow.model_version;
  const entityType = modelType === "sector" ? "sector" : modelType;
  const predictionTable = modelType === "sector" ? "sector_prediction_daily" : "stock_prediction_daily";

  const { rows } = await client.query(
    `
      select
        (
          select min(prediction_date)
          from ${predictionTable}
          where model_version = $1
        ) as min_prediction_date,
        (
          select max(prediction_date)
          from ${predictionTable}
          where model_version = $1
        ) as max_prediction_date,
        (
          select max(prediction_date)
          from prediction_evaluation_daily
          where model_version = $1
            and entity_type = $2
        ) as max_evaluated_date
    `,
    [modelVersion, entityType],
  );

  const row = rows[0] ?? {};
  const minPredictionDate = toDateText(row.min_prediction_date);
  const maxPredictionDate = toDateText(row.max_prediction_date);
  const maxEvaluatedDate = toDateText(row.max_evaluated_date);
  const trainedFrom = toDateText(modelRow.trained_from);
  const trainedTo = toDateText(modelRow.trained_to);

  const dateFrom = cliArgs.from
    ?? (
      maxEvaluatedDate
        ? addOneDay(maxEvaluatedDate)
        : trainedFrom ?? minPredictionDate
    );
  const dateTo = cliArgs.to
    ?? (
      maxEvaluatedDate
        ? maxPredictionDate
        : trainedTo ?? maxPredictionDate
    );

  return {
    minPredictionDate,
    maxPredictionDate,
    maxEvaluatedDate,
    dateFrom,
    dateTo,
    isUpToDate: !dateFrom || !dateTo || dateFrom > dateTo,
  };
}

async function evaluateModelHistory(client, modelRow) {
  const cliArgs = parseArgs(process.argv.slice(2));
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

  const resumeWindow = await getEvaluationResumeWindow(client, modelRow, cliArgs);
  if (resumeWindow.isUpToDate) {
    return {
      modelType,
      modelVersion,
      status: "skipped",
      reason: "Evaluation is already up to date for this model.",
      maxEvaluatedDate: resumeWindow.maxEvaluatedDate,
      maxPredictionDate: resumeWindow.maxPredictionDate,
    };
  }

  let predictionDates = await getHistoricalPredictionDates(client, modelType, {
    dateFrom: resumeWindow.dateFrom,
    dateTo: resumeWindow.dateTo,
  });

  if (Number.isFinite(cliArgs.maxDates) && cliArgs.maxDates > 0) {
    predictionDates = predictionDates.slice(0, Math.floor(cliArgs.maxDates));
  }

  if (predictionDates.length === 0) {
    return {
      modelType,
      modelVersion,
      status: "skipped",
      reason: "No evaluable feature rows were found.",
    };
  }

  const predictionDateFrom = toDateText(predictionDates[0]);
  const predictionDateTo = toDateText(predictionDates.at(-1));
  await deleteHistoricalPredictions(client, modelType, modelVersion, predictionDateFrom, predictionDateTo);
  const dateChunks = chunk(predictionDates, DATE_CHUNK_SIZE[modelType] ?? 20);
  let insertedRowCount = 0;

  for (const dateChunk of dateChunks) {
    const featureRows = await getHistoricalPredictionFeatureRows(client, modelType, {
      dateFrom: toDateText(dateChunk[0]),
      dateTo: toDateText(dateChunk.at(-1)),
    });

    if (featureRows.length === 0) {
      continue;
    }

    const scoredRows = featureRows.map((row) => ({
      ...row,
      model_version: modelVersion,
      probability: predictProbability(model, row),
    }));
    const rankedRows = rankRowsByDate(scoredRows, modelType);
    const enrichedRows = modelType === "stock"
      ? applyStockStrategiesByDate(rankedRows)
      : rankedRows;

    const batches = chunk(enrichedRows, 500);
    for (const batch of batches) {
      if (modelType === "sector") {
        await insertSectorPredictionBatch(client, batch);
      } else {
        await insertStockPredictionBatch(client, batch);
      }
    }

    await withDeadlockRetry(() => refreshPredictionEvaluations(client, modelType === "sector"
      ? {
        sectorDateFrom: toDateText(dateChunk[0]),
        sectorDateTo: toDateText(dateChunk.at(-1)),
        sectorModelVersion: modelVersion,
      }
      : modelType === "stock_1d"
        ? {
          stockOneDayDateFrom: toDateText(dateChunk[0]),
          stockOneDayDateTo: toDateText(dateChunk.at(-1)),
          stockOneDayModelVersion: modelVersion,
        }
        : {
          stockDateFrom: toDateText(dateChunk[0]),
          stockDateTo: toDateText(dateChunk.at(-1)),
          stockModelVersion: modelVersion,
        }));

    insertedRowCount += enrichedRows.length;
  }

  return {
    modelType,
    modelVersion,
    status: "completed",
    predictionDateFrom,
    predictionDateTo,
    rows: insertedRowCount,
    dates: predictionDates.length,
    resumedFrom: resumeWindow.dateFrom,
    resumedTo: resumeWindow.dateTo,
    processedTo: predictionDateTo,
    nextResumeFrom: addOneDay(predictionDateTo),
  };
}

async function run() {
  const result = await withClient(async (client) => {
    return withAdvisoryLock(client, PREDICTION_WRITE_LOCK_KEY, async () => {
      const models = (await getActiveModels(client)).filter((row) => !row.metadata?.ticker);
      const outputs = [];
      const cliArgs = parseArgs(process.argv.slice(2));
      const filteredModels = cliArgs.modelType
        ? models.filter((row) => row.model_type === cliArgs.modelType)
        : models;
      const sectorModelRow = filteredModels.find((row) => row.model_type === "sector");
      const stockModelRow = filteredModels.find((row) => row.model_type === "stock");
      const stockOneDayModelRow = filteredModels.find((row) => row.model_type === "stock_1d");

      if (sectorModelRow) {
        const sectorOutput = await withDeadlockRetry(() => evaluateModelHistory(client, sectorModelRow));
        outputs.push({
          ...sectorOutput,
        });
      }

      if (stockModelRow) {
        const stockOutput = await withDeadlockRetry(() => evaluateModelHistory(client, stockModelRow));
        outputs.push({
          ...stockOutput,
        });
      }

      if (stockOneDayModelRow) {
        const stockOneDayOutput = await withDeadlockRetry(() => evaluateModelHistory(client, stockOneDayModelRow));
        outputs.push({
          ...stockOneDayOutput,
        });
      }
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
