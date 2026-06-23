import { mkdir, appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { closePool, withClient } from "./lib/db.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";
import { getActiveModels, getHistoricalPredictionFeatureRows } from "./repositories/prediction-pipeline.mjs";

const ARTIFACT_DIR = "artifacts/ablation-history";
const HISTORY_FILE = "stock-weight-simulation-history.jsonl";
const TOP_N = 20;

const GROUP_DEFINITIONS = {
  theme: [
    { feature: "theme_count_10d", direction: 1 },
    { feature: "top_theme_profit_rate_10d", direction: 1 },
  ],
  short_sale: [
    { feature: "short_sale_trade_weight_1d", direction: -1 },
    { feature: "short_sale_trade_weight_change_5d", direction: -1 },
  ],
  program_trading: [
    { feature: "program_net_buy_ratio_1d", direction: 1 },
    { feature: "program_trade_ratio_1d", direction: 1 },
  ],
  program_net_buy: [
    { feature: "program_net_buy_ratio_1d", direction: 1 },
  ],
  program_trade_share: [
    { feature: "program_trade_ratio_1d", direction: 1 },
  ],
  foreign_ownership: [
    { feature: "foreign_ownership_rate", direction: 1 },
    { feature: "foreign_ownership_rate_change_1d", direction: 1 },
    { feature: "foreign_ownership_rate_change_5d", direction: 1 },
  ],
  investor_foreign: [
    { feature: "investor_net_buy_foreign_ratio_1d", direction: 1 },
    { feature: "investor_net_buy_foreign_ratio_5d", direction: 1 },
    { feature: "investor_net_buy_foreign_ratio_20d", direction: 1 },
  ],
  investor_institutional: [
    { feature: "investor_net_buy_inst_ratio_1d", direction: 1 },
    { feature: "investor_net_buy_inst_ratio_5d", direction: 1 },
    { feature: "investor_net_buy_inst_ratio_20d", direction: 1 },
  ],
  investor_retail: [
    { feature: "investor_net_buy_retail_ratio_1d", direction: -1 },
    { feature: "investor_net_buy_retail_ratio_5d", direction: -1 },
    { feature: "investor_net_buy_retail_ratio_20d", direction: -1 },
  ],
};

const EXPERIMENTS = [
  { id: "baseline", description: "Probability only baseline", weights: {} },
  { id: "theme_002", description: "Theme signal +0.02", weights: { theme: 0.02 } },
  { id: "theme_005", description: "Theme signal +0.05", weights: { theme: 0.05 } },
  { id: "foreign_ownership_002", description: "Foreign ownership +0.02", weights: { foreign_ownership: 0.02 } },
  { id: "foreign_ownership_005", description: "Foreign ownership +0.05", weights: { foreign_ownership: 0.05 } },
  { id: "investor_foreign_002", description: "Foreign investor net-buy +0.02", weights: { investor_foreign: 0.02 } },
  { id: "investor_foreign_005", description: "Foreign investor net-buy +0.05", weights: { investor_foreign: 0.05 } },
  { id: "investor_inst_002", description: "Institutional investor net-buy +0.02", weights: { investor_institutional: 0.02 } },
  { id: "investor_inst_005", description: "Institutional investor net-buy +0.05", weights: { investor_institutional: 0.05 } },
  { id: "program_002", description: "Program trading +0.02", weights: { program_trading: 0.02 } },
  { id: "program_005", description: "Program trading +0.05", weights: { program_trading: 0.05 } },
  { id: "short_sale_002", description: "Short-sale pressure -0.02", weights: { short_sale: 0.02 } },
  { id: "short_sale_005", description: "Short-sale pressure -0.05", weights: { short_sale: 0.05 } },
  {
    id: "foreign_combo_005",
    description: "Foreign ownership + foreign investor +0.05 each",
    weights: { foreign_ownership: 0.05, investor_foreign: 0.05 },
  },
  {
    id: "flow_combo_002",
    description: "Foreign + institutional + program +0.02 each",
    weights: { investor_foreign: 0.02, investor_institutional: 0.02, program_trading: 0.02 },
  },
  {
    id: "theme_foreign_financial_005",
    description: "Theme + foreign ownership + financial risk score each +0.05",
    weights: { theme: 0.05, foreign_ownership: 0.05, financial: 0.05 },
  },
  {
    id: "program_theme_001_001",
    description: "Program trading +0.01, theme +0.01",
    weights: { program_trading: 0.01, theme: 0.01 },
  },
  {
    id: "program_theme_001_002",
    description: "Program trading +0.01, theme +0.02",
    weights: { program_trading: 0.01, theme: 0.02 },
  },
  {
    id: "program_theme_001_003",
    description: "Program trading +0.01, theme +0.03",
    weights: { program_trading: 0.01, theme: 0.03 },
  },
  {
    id: "program_theme_002_001",
    description: "Program trading +0.02, theme +0.01",
    weights: { program_trading: 0.02, theme: 0.01 },
  },
  {
    id: "program_theme_002_002",
    description: "Program trading +0.02, theme +0.02",
    weights: { program_trading: 0.02, theme: 0.02 },
  },
  {
    id: "program_theme_002_003",
    description: "Program trading +0.02, theme +0.03",
    weights: { program_trading: 0.02, theme: 0.03 },
  },
  {
    id: "program_theme_003_001",
    description: "Program trading +0.03, theme +0.01",
    weights: { program_trading: 0.03, theme: 0.01 },
  },
  {
    id: "program_theme_003_002",
    description: "Program trading +0.03, theme +0.02",
    weights: { program_trading: 0.03, theme: 0.02 },
  },
  {
    id: "program_theme_003_003",
    description: "Program trading +0.03, theme +0.03",
    weights: { program_trading: 0.03, theme: 0.03 },
  },
  {
    id: "program_net_buy_001",
    description: "Program net-buy ratio +0.01",
    weights: { program_net_buy: 0.01 },
  },
  {
    id: "program_net_buy_002",
    description: "Program net-buy ratio +0.02",
    weights: { program_net_buy: 0.02 },
  },
  {
    id: "program_net_buy_003",
    description: "Program net-buy ratio +0.03",
    weights: { program_net_buy: 0.03 },
  },
  {
    id: "program_trade_share_001",
    description: "Program trade ratio +0.01",
    weights: { program_trade_share: 0.01 },
  },
  {
    id: "program_trade_share_002",
    description: "Program trade ratio +0.02",
    weights: { program_trade_share: 0.02 },
  },
  {
    id: "program_trade_share_003",
    description: "Program trade ratio +0.03",
    weights: { program_trade_share: 0.03 },
  },
  {
    id: "program_split_001_001",
    description: "Program net-buy +0.01, trade ratio +0.01",
    weights: { program_net_buy: 0.01, program_trade_share: 0.01 },
  },
  {
    id: "program_split_001_002",
    description: "Program net-buy +0.01, trade ratio +0.02",
    weights: { program_net_buy: 0.01, program_trade_share: 0.02 },
  },
  {
    id: "program_split_001_003",
    description: "Program net-buy +0.01, trade ratio +0.03",
    weights: { program_net_buy: 0.01, program_trade_share: 0.03 },
  },
  {
    id: "program_split_002_001",
    description: "Program net-buy +0.02, trade ratio +0.01",
    weights: { program_net_buy: 0.02, program_trade_share: 0.01 },
  },
  {
    id: "program_split_002_002",
    description: "Program net-buy +0.02, trade ratio +0.02",
    weights: { program_net_buy: 0.02, program_trade_share: 0.02 },
  },
  {
    id: "program_split_002_003",
    description: "Program net-buy +0.02, trade ratio +0.03",
    weights: { program_net_buy: 0.02, program_trade_share: 0.03 },
  },
  {
    id: "program_split_003_001",
    description: "Program net-buy +0.03, trade ratio +0.01",
    weights: { program_net_buy: 0.03, program_trade_share: 0.01 },
  },
  {
    id: "program_split_003_002",
    description: "Program net-buy +0.03, trade ratio +0.02",
    weights: { program_net_buy: 0.03, program_trade_share: 0.02 },
  },
  {
    id: "program_split_003_003",
    description: "Program net-buy +0.03, trade ratio +0.03",
    weights: { program_net_buy: 0.03, program_trade_share: 0.03 },
  },
];

function toDateText(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}

function roundMetric(value) {
  return Number.isFinite(value) ? Number(value.toFixed(6)) : null;
}

function normalizeRiskScore(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }

  return Math.max(0, Math.min(100, parsed)) / 100 - 0.5;
}

function getFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function buildRowsWithProbabilities(rows, model) {
  return rows.map((row) => ({
    ...row,
    trade_date_text: toDateText(row.trade_date),
    probability: predictProbability(model, row),
  }));
}

function buildGroupSignals(rows) {
  const grouped = new Map();

  for (const row of rows) {
    if (!grouped.has(row.trade_date_text)) {
      grouped.set(row.trade_date_text, []);
    }
    grouped.get(row.trade_date_text).push(row);
  }

  const perRowSignals = new Map();

  for (const [tradeDate, groupRows] of grouped.entries()) {
    const featureStats = new Map();

    for (const definitions of Object.values(GROUP_DEFINITIONS)) {
      for (const { feature } of definitions) {
        if (featureStats.has(feature)) {
          continue;
        }

        const values = groupRows
          .map((row) => getFiniteNumber(row[feature]))
          .filter((value) => value !== null);

        if (values.length === 0) {
          featureStats.set(feature, { mean: 0, stddev: 0 });
          continue;
        }

        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
        featureStats.set(feature, {
          mean,
          stddev: Math.sqrt(variance),
        });
      }
    }

    for (const row of groupRows) {
      const groupSignals = {};

      for (const [groupName, definitions] of Object.entries(GROUP_DEFINITIONS)) {
        const signedScores = definitions
          .map(({ feature, direction }) => {
            const raw = getFiniteNumber(row[feature]);
            const stats = featureStats.get(feature);
            if (raw === null || !stats || !Number.isFinite(stats.stddev) || stats.stddev === 0) {
              return null;
            }

            return direction * ((raw - stats.mean) / stats.stddev);
          })
          .filter((value) => value !== null);

        groupSignals[groupName] = signedScores.length > 0
          ? signedScores.reduce((sum, value) => sum + value, 0) / signedScores.length
          : 0;
      }

      perRowSignals.set(`${tradeDate}|${row.ticker}`, groupSignals);
    }
  }

  return perRowSignals;
}

function scoreRow(row, groupSignals, weights) {
  let score = row.probability;

  for (const [groupName, weight] of Object.entries(weights)) {
    if (!weight) {
      continue;
    }

    if (groupName === "financial") {
      score += weight * normalizeRiskScore(row.financial_risk_score);
      continue;
    }

    const signal = groupSignals[groupName] ?? 0;
    score += weight * signal;
  }

  return score;
}

function evaluateExperiment(rows, signalsByRow, experiment) {
  const grouped = new Map();

  for (const row of rows) {
    if (!grouped.has(row.trade_date_text)) {
      grouped.set(row.trade_date_text, []);
    }
    grouped.get(row.trade_date_text).push(row);
  }

  const topRows = [];

  for (const [tradeDate, groupRows] of grouped.entries()) {
    const ranked = groupRows
      .map((row) => {
        const groupSignals = signalsByRow.get(`${tradeDate}|${row.ticker}`) ?? {};
        return {
          ...row,
          simulated_score: scoreRow(row, groupSignals, experiment.weights),
        };
      })
      .sort((left, right) => {
        if (right.simulated_score !== left.simulated_score) {
          return right.simulated_score - left.simulated_score;
        }
        return right.probability - left.probability;
      })
      .slice(0, TOP_N);

    topRows.push(...ranked);
  }

  const hitValues = topRows.map((row) => (Number(row.hit_flag) === 1 ? 1 : 0));
  const avg = (values) => values.length > 0
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

  return {
    id: experiment.id,
    description: experiment.description,
    weights: experiment.weights,
    metrics: {
      rows: topRows.length,
      dates: new Set(topRows.map((row) => row.trade_date_text)).size,
      hitRatio: roundMetric(avg(hitValues)),
      avgReturn5d: roundMetric(avg(topRows.map((row) => Number(row.actual_return_5d)))),
      avgExcessReturn5d: roundMetric(avg(topRows.map((row) => Number(row.actual_excess_return_5d)))),
      avgProbability: roundMetric(avg(topRows.map((row) => Number(row.probability)))),
      avgScore: roundMetric(avg(topRows.map((row) => Number(row.simulated_score)))),
    },
    latestTop10: topRows
      .filter((row) => row.trade_date_text === topRows.at(-1)?.trade_date_text)
      .slice(0, 10)
      .map((row) => ({
        tradeDate: row.trade_date_text,
        ticker: row.ticker,
        probability: roundMetric(Number(row.probability)),
        simulatedScore: roundMetric(Number(row.simulated_score)),
        financialJudgement: row.financial_judgement ?? null,
        financialRiskScore: row.financial_risk_score === null ? null : roundMetric(Number(row.financial_risk_score)),
      })),
  };
}

async function persistHistory(payload) {
  await mkdir(ARTIFACT_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(":", "").replaceAll(".", "");
  const filePath = join(ARTIFACT_DIR, `stock-weight-simulation-${timestamp}.json`);
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await appendFile(join(ARTIFACT_DIR, HISTORY_FILE), `${JSON.stringify(payload)}\n`, "utf8");
  return filePath;
}

async function getHistoricalEvaluationMap(client, modelVersion) {
  const { rows } = await client.query(
    `
      select prediction_date, entity_key, actual_return_5d, actual_excess_return_5d, hit_flag
      from prediction_evaluation_daily
      where entity_type = 'stock'
        and model_version = $1
    `,
    [modelVersion],
  );

  return new Map(
    rows.map((row) => [
      `${toDateText(row.prediction_date)}|${row.entity_key}`,
      {
        actual_return_5d: getFiniteNumber(row.actual_return_5d),
        actual_excess_return_5d: getFiniteNumber(row.actual_excess_return_5d),
        hit_flag: Number(row.hit_flag ?? 0),
      },
    ]),
  );
}

async function run() {
  const startedAt = new Date().toISOString();

  const payload = await withClient(async (client) => {
    const models = await getActiveModels(client);
    const stockModelRow = models.find((row) => row.model_type === "stock" && row.status === "active");
    const stockModel = stockModelRow?.metadata?.model;

    if (!stockModelRow || !stockModel) {
      throw new Error("Active stock model metadata is missing.");
    }

    const sourceRows = await getHistoricalPredictionFeatureRows(client, "stock");
    const evaluationMap = await getHistoricalEvaluationMap(client, stockModelRow.model_version);
    const rowsWithProbabilities = buildRowsWithProbabilities(sourceRows, stockModel)
      .map((row) => {
        const evaluation = evaluationMap.get(`${row.trade_date_text}|${row.ticker}`);
        return {
          ...row,
          actual_return_5d: evaluation?.actual_return_5d ?? null,
          actual_excess_return_5d: evaluation?.actual_excess_return_5d ?? null,
          hit_flag: evaluation?.hit_flag ?? 0,
        };
      })
      .filter((row) => row.actual_return_5d !== null && row.actual_excess_return_5d !== null);
    const signalsByRow = buildGroupSignals(rowsWithProbabilities);
    const experiments = EXPERIMENTS.map((experiment) => evaluateExperiment(rowsWithProbabilities, signalsByRow, experiment));

    experiments.sort((left, right) => (right.metrics.avgExcessReturn5d ?? -999) - (left.metrics.avgExcessReturn5d ?? -999));

    return {
      startedAt,
      finishedAt: new Date().toISOString(),
      modelVersion: stockModelRow.model_version,
      topN: TOP_N,
      sourceRowCount: sourceRows.length,
      evaluatedDateCount: new Set(rowsWithProbabilities.map((row) => row.trade_date_text)).size,
      experiments,
    };
  });

  const filePath = await persistHistory(payload);
  console.log(JSON.stringify({ filePath, ...payload }, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
