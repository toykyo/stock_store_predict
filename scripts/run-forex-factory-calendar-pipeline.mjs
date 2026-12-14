import { spawn } from "node:child_process";
import { access, stat } from "node:fs/promises";
import path from "node:path";

import { getEnv, requireEnv } from "./lib/env.mjs";

function parseArgs(argv) {
  const args = {};
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--from" || argv[index] === "--start-date") args.from = argv[index + 1];
    if (argv[index] === "--to" || argv[index] === "--end-date") args.to = argv[index + 1];
    if (argv[index] === "--dry-run") args.dryRun = true;
    if (!argv[index].startsWith("--")) positional.push(argv[index]);
  }
  args.from ??= positional[0];
  args.to ??= positional[1];
  return args;
}

function requireIsoDate(value, name) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) {
    throw new Error(`${name} must be YYYY-MM-DD`);
  }
  return value;
}

function parseCollectorArgs() {
  const raw = getEnv("FOREX_FACTORY_COLLECTOR_ARGS_JSON", "[]");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("FOREX_FACTORY_COLLECTOR_ARGS_JSON must be a JSON string array");
  }
  if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== "string")) {
    throw new Error("FOREX_FACTORY_COLLECTOR_ARGS_JSON must be a JSON string array");
  }
  return parsed;
}

function runProcess(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, shell: false, stdio: "inherit" });
    const timeoutMs = Number(getEnv("FOREX_FACTORY_COLLECTOR_TIMEOUT_MS", "900000"));
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error(`Collector timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(`Collector exited with code ${code ?? "unknown"}${signal ? ` (${signal})` : ""}`));
    });
  });
}

async function main() {
  if (getEnv("FOREX_FACTORY_PIPELINE_ENABLED", "false").toLowerCase() !== "true") {
    throw new Error("FOREX_FACTORY_PIPELINE_ENABLED must be true to run the external collector");
  }

  const args = parseArgs(process.argv.slice(2));
  const from = requireIsoDate(args.from, "--start-date");
  const to = requireIsoDate(args.to, "--end-date");
  if (from > to) throw new Error("--start-date must be on or before --end-date");

  const collectorCommand = requireEnv("FOREX_FACTORY_COLLECTOR_COMMAND");
  const collectorWorkingDirectory = path.resolve(requireEnv("FOREX_FACTORY_COLLECTOR_WORKDIR"));
  const outputFile = path.resolve(requireEnv("FOREX_FACTORY_CSV_OUTPUT_PATH"));
  const startedAt = Date.now();
  const fromArg = getEnv("FOREX_FACTORY_COLLECTOR_FROM_ARG", "--from").trim();
  const toArg = getEnv("FOREX_FACTORY_COLLECTOR_TO_ARG", "--end").trim();
  const outputArg = getEnv("FOREX_FACTORY_COLLECTOR_OUTPUT_ARG", "").trim();
  if (!fromArg || !toArg) throw new Error("FOREX_FACTORY_COLLECTOR_FROM_ARG and FOREX_FACTORY_COLLECTOR_TO_ARG are required");
  const collectorArgs = [
    ...parseCollectorArgs(),
    fromArg, from,
    toArg, to,
  ];
  if (outputArg) collectorArgs.push(outputArg, outputFile);
  // Refresh cached calendar weeks on each run so released Actual values and
  // revised Forecast/Previous values are accumulated instead of staying stale.
  if (!collectorArgs.includes("--refresh")) collectorArgs.push("--refresh");

  console.log(JSON.stringify({
    stage: "collect",
    collectorCommand,
    collectorWorkingDirectory,
    from,
    to,
    outputFile,
    outputArg: outputArg || "environment variable",
  }, null, 2));

  await runProcess(collectorCommand, collectorArgs, {
    cwd: collectorWorkingDirectory,
    env: {
      ...process.env,
      FOREX_FACTORY_FROM: from,
      FOREX_FACTORY_TO: to,
      FOREX_FACTORY_CSV_OUTPUT_PATH: outputFile,
    },
  });

  await access(outputFile);
  const outputStat = await stat(outputFile);
  if (outputStat.size === 0) throw new Error("Collector output CSV is empty");
  if (outputStat.mtimeMs + 1_000 < startedAt) {
    throw new Error("Collector did not create or update the configured CSV output file");
  }

  const importerArgs = ["--env-file=.env", "scripts/import-forex-factory-calendar-csv.mjs", "--file", outputFile, "--from", from, "--to", to];
  if (args.dryRun) importerArgs.push("--dry-run");

  console.log(JSON.stringify({ stage: "import", outputFile, dryRun: Boolean(args.dryRun) }, null, 2));
  await runProcess(process.execPath, importerArgs, {
    cwd: process.cwd(),
    env: { ...process.env, FOREX_FACTORY_CSV_IMPORT_ENABLED: "true" },
  });
}

main().catch((error) => {
  console.error("[forex-factory-pipeline] failed");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
