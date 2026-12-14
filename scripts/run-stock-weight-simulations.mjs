import { mkdir, appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { closePool, withClient } from "./lib/db.mjs";
import { predictProbability } from "./lib/logistic-regression.mjs";
import {
  getActiveModels,
  getHistoricalPredictionDates,
  getHistoricalPredictionFeatureRows,
} from "./repositories/prediction-pipeline.mjs";

const ARTIFACT_DIR = "artifacts/ablation-history";
const HISTORY_FILE = "stock-weight-simulation-history.jsonl";
const TOP_N = 20;
const SEMICONDUCTOR_GRID_WEIGHTS = [0.01, 0.02, 0.03];

function readArgument(name) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length) ?? null;
}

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
  semiconductor_external: [
    { feature: "semiconductor_ai_capex_yoy_x_subgroup_semiconductor", direction: 1 },
    { feature: "semiconductor_ai_capex_qoq_x_subgroup_semiconductor", direction: 1 },
    { feature: "semiconductor_ai_capex_regime_x_subgroup_semiconductor", direction: 1 },
    { feature: "semiconductor_tsmc_revenue_mom_x_subgroup_semiconductor", direction: 1 },
    { feature: "semiconductor_tsmc_revenue_yoy_x_subgroup_semiconductor", direction: 1 },
    { feature: "semiconductor_foundry_cycle_x_subgroup_semiconductor", direction: 1 },
  ],
};

const EXPERIMENTS = [
  { id: "baseline", description: "Probability only baseline", weights: {} },
  { id: "semiconductor_external_001", description: "Semiconductor external signal +0.01", weights: { semiconductor_external: 0.01 } },
  { id: "semiconductor_external_002", description: "Semiconductor external signal +0.02", weights: { semiconductor_external: 0.02 } },
  { id: "semiconductor_external_003", description: "Semiconductor external signal +0.03", weights: { semiconductor_external: 0.03 } },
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

function buildSemiconductorExperiments() {
  const experiments = [
    { id: "semiconductor_baseline", description: "Semiconductor external signal baseline", weights: {} },
  ];

  for (const weight of SEMICONDUCTOR_GRID_WEIGHTS) {
    experiments.push({
      id: `semiconductor_external_${String(weight).replace(".", "")}`,
      description: `All semiconductor external signals +${weight.toFixed(2)}`,
      weights: { semiconductor_external: weight },
    });
  }

  const aiCapex = [
    "semiconductor_ai_capex_yoy_x_subgroup_semiconductor",
    "semiconductor_ai_capex_qoq_x_subgroup_semiconductor",
    "semiconductor_ai_capex_regime_x_subgroup_semiconductor",
  ];
  const foundry = [
    "semiconductor_tsmc_revenue_mom_x_subgroup_semiconductor",
    "semiconductor_tsmc_revenue_yoy_x_subgroup_semiconductor",
    "semiconductor_foundry_cycle_x_subgroup_semiconductor",
  ];

  for (const [familyName, features] of [["ai_capex", aiCapex], ["foundry", foundry]]) {
    for (const weight of SEMICONDUCTOR_GRID_WEIGHTS) {
      for (const feature of features) {
        experiments.push({
          id: `semiconductor_${familyName}_${feature.includes("yoy") ? "yoy" : feature.includes("qoq") ? "qoq" : feature.includes("mom") ? "mom" : feature.includes("regime") ? "regime" : "cycle"}_${String(weight).replace(".", "")}`,
          description: `${familyName} ${feature.split("_").at(-1)} +${weight.toFixed(2)}`,
          weights: { [`feature:${feature}`]: weight },
        });
      }
    }
  }

  for (const aiWeight of [0, ...SEMICONDUCTOR_GRID_WEIGHTS]) {
    for (const foundryWeight of [0, ...SEMICONDUCTOR_GRID_WEIGHTS]) {
      if (aiWeight === 0 && foundryWeight === 0) {
        continue;
      }
      experiments.push({
        id: `semiconductor_family_ai${String(aiWeight).replace(".", "") || "0"}_tsmc${String(foundryWeight).replace(".", "") || "0"}`,
        description: `AI CAPEX family +${aiWeight.toFixed(2)}, TSMC/foundry family +${foundryWeight.toFixed(2)}`,
        weights: {
          ...(aiWeight ? { "feature-family:ai_capex": aiWeight } : {}),
          ...(foundryWeight ? { "feature-family:foundry": foundryWeight } : {}),
        },
      });
    }
  }

  return experiments;
}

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

        for (const { feature, direction } of definitions) {
          const raw = getFiniteNumber(row[feature]);
          const stats = featureStats.get(feature);
          groupSignals[`feature:${feature}`] = raw === null || !stats || !Number.isFinite(stats.stddev) || stats.stddev === 0
            ? 0
            : direction * ((raw - stats.mean) / stats.stddev);
        }
      }

      groupSignals["feature-family:ai_capex"] = [
        "semiconductor_ai_capex_yoy_x_subgroup_semiconductor",
        "semiconductor_ai_capex_qoq_x_subgroup_semiconductor",
        "semiconductor_ai_capex_regime_x_subgroup_semiconductor",
      ].map((feature) => groupSignals[`feature:${feature}`] ?? 0)
        .reduce((sum, value) => sum + value, 0) / 3;
      groupSignals["feature-family:foundry"] = [
        "semiconductor_tsmc_revenue_mom_x_subgroup_semiconductor",
        "semiconductor_tsmc_revenue_yoy_x_subgroup_semiconductor",
        "semiconductor_foundry_cycle_x_subgroup_semiconductor",
      ].map((feature) => groupSignals[`feature:${feature}`] ?? 0)
        .reduce((sum, value) => sum + value, 0) / 3;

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

    if (groupName.startsWith("feature:")) {
      const feature = groupName.slice("feature:".length);
      score += weight * (groupSignals[`feature:${feature}`] ?? 0);
      continue;
    }

    if (groupName === "feature-family:ai_capex") {
      score += weight * (groupSignals["feature-family:ai_capex"] ?? 0);
      continue;
    }

    if (groupName === "feature-family:foundry") {
      score += weight * (groupSignals["feature-family:foundry"] ?? 0);
      continue;
    }

    const signal = groupSignals[groupName] ?? 0;
    score += weight * signal;
  }

  return score;
}

function evaluateExperiment(rows, signalsByRow, experiment, topN) {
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
      .slice(0, topN);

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
    totals: {
      rows: topRows.length,
      dates: new Set(topRows.map((row) => row.trade_date_text)).size,
      hitSum: hitValues.reduce((sum, value) => sum + value, 0),
      returnSum: topRows.reduce((sum, row) => sum + Number(row.actual_return_5d), 0),
      excessReturnSum: topRows.reduce((sum, row) => sum + Number(row.actual_excess_return_5d), 0),
      probabilitySum: topRows.reduce((sum, row) => sum + Number(row.probability), 0),
      scoreSum: topRows.reduce((sum, row) => sum + Number(row.simulated_score), 0),
      semiconductorPickCount: topRows.filter((row) => String(row.subgroup_key ?? "").startsWith("semiconductor_")).length,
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

function mergeExperimentResults(accumulator, result) {
  const previous = accumulator.get(result.id) ?? {
    id: result.id,
    description: result.description,
    weights: result.weights,
    totals: {
      rows: 0, dates: 0, hitSum: 0, returnSum: 0, excessReturnSum: 0,
      probabilitySum: 0, scoreSum: 0, semiconductorPickCount: 0,
    },
    latestTop10: [],
  };

  for (const [key, value] of Object.entries(result.totals)) {
    previous.totals[key] += Number(value ?? 0);
  }
  previous.latestTop10 = result.latestTop10;
  accumulator.set(result.id, previous);
}

function finalizeExperimentResults(accumulator) {
  return [...accumulator.values()].map((experiment) => {
    const rows = experiment.totals.rows;
    return {
      ...experiment,
      metrics: {
        rows,
        dates: experiment.totals.dates,
        hitRatio: roundMetric(rows ? experiment.totals.hitSum / rows : null),
        avgReturn5d: roundMetric(rows ? experiment.totals.returnSum / rows : null),
        avgExcessReturn5d: roundMetric(rows ? experiment.totals.excessReturnSum / rows : null),
        avgProbability: roundMetric(rows ? experiment.totals.probabilitySum / rows : null),
        avgScore: roundMetric(rows ? experiment.totals.scoreSum / rows : null),
        semiconductorPickRatio: roundMetric(rows ? experiment.totals.semiconductorPickCount / rows : null),
      },
    };
  });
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

async function getStockModel(client, requestedModelVersion) {
  if (requestedModelVersion) {
    const { rows } = await client.query(
      `
        select model_version, model_type, feature_version, horizon_days, status, metadata
        from model_registry
        where model_version = $1
          and model_type = 'stock'
        limit 1
      `,
      [requestedModelVersion],
    );
    return rows[0] ?? null;
  }

  const models = await getActiveModels(client);
  return models.find((row) => row.model_type === "stock" && row.status === "active" && !row.metadata?.ticker) ?? null;
}

async function run() {
  const startedAt = new Date().toISOString();
  const requestedModelVersion = readArgument("modelVersion");
  const semiconductorOnly = process.argv.includes("--semiconductor-only");
  const semiconductorGrid = process.argv.includes("--semiconductor-grid");
  const requestedTopN = Number(readArgument("topN"));
  const requestedChunkDays = Number(readArgument("chunkDays"));
  const chunkDays = Number.isInteger(requestedChunkDays) && requestedChunkDays > 0 ? requestedChunkDays : 15;
  const topN = Number.isInteger(requestedTopN) && requestedTopN > 0
    ? requestedTopN
    : semiconductorOnly ? 5 : TOP_N;

  const payload = await withClient(async (client) => {
    const stockModelRow = await getStockModel(client, requestedModelVersion);
    const stockModel = stockModelRow?.metadata?.model;

    if (!stockModelRow || !stockModel) {
      throw new Error("Active stock model metadata is missing.");
    }

    const evaluationMap = await getHistoricalEvaluationMap(client, stockModelRow.model_version);
    const experimentDefinitions = semiconductorOnly || semiconductorGrid ? buildSemiconductorExperiments() : EXPERIMENTS;
    const historicalDates = await getHistoricalPredictionDates(client, "stock");
    const experimentResults = new Map();
    let sourceRowCount = 0;
    let evaluatedDateCount = 0;

    for (let startIndex = 0; startIndex < historicalDates.length; startIndex += chunkDays) {
      const dateChunk = historicalDates.slice(startIndex, startIndex + chunkDays);
      const sourceRows = await getHistoricalPredictionFeatureRows(client, "stock", {
        dateFrom: toDateText(dateChunk[0]),
        dateTo: toDateText(dateChunk.at(-1)),
        subgroupOnly: semiconductorOnly ? "semiconductor_" : null,
      });
      sourceRowCount += sourceRows.length;

      const rowsWithProbabilities = buildRowsWithProbabilities(sourceRows, stockModel)
        .map((row) => {
          const evaluation = evaluationMap.get(`${row.trade_date_text}|${row.ticker}`);
          return {
            ...row,
            actual_return_5d: evaluation?.actual_return_5d ?? getFiniteNumber(row.actual_return),
            actual_excess_return_5d: evaluation?.actual_excess_return_5d ?? getFiniteNumber(row.actual_excess_return_5d),
            hit_flag: evaluation?.hit_flag ?? Number(row.hit_flag ?? 0),
          };
        })
        .filter((row) => row.actual_return_5d !== null && row.actual_excess_return_5d !== null);
      evaluatedDateCount += new Set(rowsWithProbabilities.map((row) => row.trade_date_text)).size;
      const signalsByRow = buildGroupSignals(rowsWithProbabilities);

      for (const experiment of experimentDefinitions) {
        mergeExperimentResults(experimentResults, evaluateExperiment(rowsWithProbabilities, signalsByRow, experiment, topN));
      }
    }

    const experiments = finalizeExperimentResults(experimentResults);

    experiments.sort((left, right) => (right.metrics.avgExcessReturn5d ?? -999) - (left.metrics.avgExcessReturn5d ?? -999));

    return {
      startedAt,
      finishedAt: new Date().toISOString(),
      modelVersion: stockModelRow.model_version,
      modelStatus: stockModelRow.status,
      scope: semiconductorOnly ? "semiconductor_subgroups_only" : "all_stocks",
      experimentScope: semiconductorGrid ? "semiconductor_external_weight_grid" : "default_weight_grid",
      topN,
      chunkDays,
      sourceRowCount,
      evaluatedDateCount,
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
