import { execFile } from "node:child_process";

import { closePool, withClient } from "./lib/db.mjs";

function parseArgs(argv) {
  const args = {
    sectorMaxDates: 10,
    stockMaxDates: 20,
    maxPasses: 40,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith("--")) {
      continue;
    }

    const withoutPrefix = raw.slice(2);
    const [keyFromEquals, valueFromEquals] = withoutPrefix.includes("=")
      ? withoutPrefix.split("=")
      : [withoutPrefix, null];
    const key = keyFromEquals;
    const value = valueFromEquals ?? argv[index + 1];

    if (!value || (!valueFromEquals && value.startsWith("--"))) {
      continue;
    }

    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      continue;
    }

    if (key === "sector-max-dates") {
      args.sectorMaxDates = Math.floor(parsed);
    } else if (key === "stock-max-dates") {
      args.stockMaxDates = Math.floor(parsed);
    } else if (key === "max-passes") {
      args.maxPasses = Math.floor(parsed);
    }

    if (!valueFromEquals) {
      index += 1;
    }
  }

  return args;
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
  if (matched) {
    return matched[0];
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return text;
  }

  return parsed.toISOString().slice(0, 10);
}

function runNodeScript(args) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      args,
      {
        cwd: process.cwd(),
        env: process.env,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (stdout) {
          process.stdout.write(stdout);
        }
        if (stderr) {
          process.stderr.write(stderr);
        }

        if (error) {
          reject(new Error(`Command failed: node ${args.join(" ")} (${error.message})`));
          return;
        }

        resolve(undefined);
      },
    );
  });
}

async function getModelProgress(client, modelType) {
  const predictionTable = modelType === "sector" ? "sector_prediction_daily" : "stock_prediction_daily";
  const entityType = modelType === "sector" ? "sector" : "stock";
  const { rows } = await client.query(
    `
      with active as (
        select model_version
        from model_registry
        where model_type = $1
          and status = 'active'
        order by created_at desc
        limit 1
      )
      select
        a.model_version,
        (
          select max(prediction_date)
          from ${predictionTable}
          where model_version = a.model_version
        ) as max_prediction_date,
        (
          select max(prediction_date)
          from prediction_evaluation_daily
          where model_version = a.model_version
            and entity_type = $2
        ) as max_evaluated_date
      from active a
    `,
    [modelType, entityType],
  );

  const row = rows[0] ?? {};
  const maxPredictionDate = toDateText(row.max_prediction_date);
  const maxEvaluatedDate = toDateText(row.max_evaluated_date);

  return {
    modelType,
    modelVersion: row.model_version ?? null,
    maxPredictionDate,
    maxEvaluatedDate,
    isUpToDate: Boolean(maxPredictionDate) && maxPredictionDate === maxEvaluatedDate,
  };
}

async function runSectorResumeLoop(args) {
  const progressLog = [];

  for (let pass = 1; pass <= args.maxPasses; pass += 1) {
    const before = await withClient((client) => getModelProgress(client, "sector"));
    progressLog.push({ phase: "before", pass, ...before });

    if (!before.modelVersion || before.isUpToDate) {
      break;
    }

    await runNodeScript([
      "--env-file=.env",
      "scripts/evaluate-models.mjs",
      "--modelType=sector",
      `--maxDates=${args.sectorMaxDates}`,
    ]);

    const after = await withClient((client) => getModelProgress(client, "sector"));
    progressLog.push({ phase: "after", pass, ...after });

    if (after.isUpToDate) {
      break;
    }

    if (after.maxEvaluatedDate === before.maxEvaluatedDate) {
      break;
    }
  }

  return progressLog;
}

async function run() {
  const args = parseArgs(process.argv.slice(2));

  await runNodeScript([
    "--env-file=.env",
    "scripts/evaluate-models.mjs",
    "--modelType=stock",
    `--maxDates=${args.stockMaxDates}`,
  ]);

  const sectorProgress = await runSectorResumeLoop(args);
  const finalStock = await withClient((client) => getModelProgress(client, "stock"));
  const finalSector = await withClient((client) => getModelProgress(client, "sector"));

  console.log(JSON.stringify({
    stock: finalStock,
    sector: finalSector,
    sectorProgress,
  }, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
