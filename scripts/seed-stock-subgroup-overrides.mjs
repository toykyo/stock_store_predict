import { closePool, withClient } from "./lib/db.mjs";
import { SEMICONDUCTOR_STRICT_SUBGROUP_ROWS } from "./config/stock-subgroup-seeds.mjs";
import { upsertStockSubgroupOverrideRows } from "./repositories/stock-subgroup-overrides.mjs";

function parseArgs(argv) {
  return {
    apply: argv.includes("--apply"),
  };
}

async function loadNameCheckRows(client, tickers) {
  const { rows } = await client.query(
    `
      select
        m.ticker,
        m.name_kr,
        m.sector_name,
        m.kiwoom_up_name
      from stock_master m
      where m.ticker = any($1::varchar[])
      order by m.ticker
    `,
    [tickers],
  );

  return rows;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const seedRows = SEMICONDUCTOR_STRICT_SUBGROUP_ROWS;

  const result = await withClient(async (client) => {
    const tickers = seedRows.map((row) => row.ticker);
    const dbRows = await loadNameCheckRows(client, tickers);
    const byTicker = new Map(dbRows.map((row) => [row.ticker, row]));

    const preview = seedRows.map((row) => ({
      ticker: row.ticker,
      subgroup_key: row.subgroup_key,
      classification_level: row.classification_level,
      stock_name: byTicker.get(row.ticker)?.name_kr ?? null,
      sector_name: byTicker.get(row.ticker)?.sector_name ?? null,
      kiwoom_up_name: byTicker.get(row.ticker)?.kiwoom_up_name ?? null,
      exists_in_master: byTicker.has(row.ticker),
    }));

    if (!args.apply) {
      return {
        mode: "preview",
        seedCount: seedRows.length,
        matchedCount: preview.filter((row) => row.exists_in_master).length,
        missingCount: preview.filter((row) => !row.exists_in_master).length,
        preview,
      };
    }

    const upsertResult = await upsertStockSubgroupOverrideRows(client, seedRows);
    return {
      mode: "apply",
      seedCount: seedRows.length,
      matchedCount: preview.filter((row) => row.exists_in_master).length,
      missingCount: preview.filter((row) => !row.exists_in_master).length,
      upsertResult,
      preview,
    };
  });

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
