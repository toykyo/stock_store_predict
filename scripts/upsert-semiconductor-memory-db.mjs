import { closePool, withClient } from "./lib/db.mjs";
import { upsertSemiconductorExternalFactorRows } from "./repositories/semiconductor-external.mjs";

function parseArgs(argv) {
  const args = {
    tradeDate: null,
    dramSpot: null,
    dramReturn5d: null,
    nandSpot: null,
    nandReturn5d: null,
    hbmSupplySignal: null,
    memoryCycleScore: null,
    sourceName: "manual://semiconductor-memory-cli",
    sourceSeriesId: null,
    note: null,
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
    const value = valueFromEquals ?? argv[index + 1];
    if (!value || (!valueFromEquals && value.startsWith("--"))) {
      continue;
    }

    if (keyFromEquals in args) {
      args[keyFromEquals] = value;
      if (!valueFromEquals) {
        index += 1;
      }
    }
  }

  return args;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function buildRows(args) {
  const items = [
    ["semiconductor_dram_price_spot", toNumberOrNull(args.dramSpot), "usd"],
    ["semiconductor_dram_price_return_5d", toNumberOrNull(args.dramReturn5d), "ratio"],
    ["semiconductor_nand_price_spot", toNumberOrNull(args.nandSpot), "usd"],
    ["semiconductor_nand_price_return_5d", toNumberOrNull(args.nandReturn5d), "ratio"],
    ["semiconductor_hbm_supply_signal", toNumberOrNull(args.hbmSupplySignal), "score"],
    ["semiconductor_memory_cycle_score", toNumberOrNull(args.memoryCycleScore), "score"],
  ];

  return items
    .filter(([, factorValue]) => factorValue !== null)
    .map(([factorKey, factorValue, factorUnit]) => ({
      trade_date: args.tradeDate,
      factor_key: factorKey,
      factor_value: factorValue,
      factor_unit: factorUnit,
      source_name: args.sourceName,
      source_series_id: args.sourceSeriesId ?? args.tradeDate,
      source_mode: "manual_db",
      note: args.note,
    }));
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.tradeDate) {
    throw new Error("--tradeDate is required. Example: --tradeDate=2026-07-31");
  }

  const rows = buildRows(args);
  if (rows.length === 0) {
    throw new Error("No factor values were provided. Pass at least one of --dramSpot, --dramReturn5d, --nandSpot, --nandReturn5d, --hbmSupplySignal, --memoryCycleScore.");
  }

  await withClient(async (client) => {
    await upsertSemiconductorExternalFactorRows(client, rows);
  });

  console.log(JSON.stringify({
    tradeDate: args.tradeDate,
    upsertedRows: rows.length,
    factorKeys: rows.map((row) => row.factor_key),
  }, null, 2));
}

run()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
