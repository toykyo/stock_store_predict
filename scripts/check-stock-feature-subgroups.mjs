import { closePool, withClient } from "./lib/db.mjs";

function parseArgs(argv) {
  const args = {
    tradeDate: null,
    tickers: [],
    limit: 20,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    const next = argv[index + 1];
    if (raw === "--trade-date" && next) {
      args.tradeDate = next;
      index += 1;
      continue;
    }

    if (raw === "--tickers" && next) {
      args.tickers = next.split(",").map((value) => value.trim()).filter(Boolean);
      index += 1;
      continue;
    }

    if (raw === "--limit" && next) {
      args.limit = Number(next);
      index += 1;
    }
  }

  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.tradeDate) {
    throw new Error("Missing required --trade-date YYYY-MM-DD");
  }

  const result = await withClient((client) => {
    if (args.tickers.length > 0) {
      return client.query(
        `
          select
            trade_date,
            ticker,
            subgroup_key,
            subgroup_confidence,
            matched_by_override,
            subgroup_semiconductor_flag,
            subgroup_semiconductor_memory_flag,
            subgroup_semiconductor_equipment_flag,
            subgroup_semiconductor_material_flag,
            subgroup_semiconductor_osat_flag,
            subgroup_semiconductor_test_flag,
            sox_return_1d_x_subgroup_semiconductor,
            nasdaq_return_1d_x_subgroup_semiconductor,
            usdkrw_return_1d_x_subgroup_semiconductor,
            foreign_ownership_rate_change_1d_x_subgroup_semiconductor,
            program_net_buy_ratio_1d_x_subgroup_semiconductor
          from stock_feature_daily
          where trade_date = $1::date
            and ticker = any($2::varchar[])
          order by ticker
        `,
        [args.tradeDate, args.tickers],
      );
    }

    return client.query(
      `
        select
          trade_date,
          ticker,
          subgroup_key,
          subgroup_confidence,
          matched_by_override,
          subgroup_semiconductor_flag,
          subgroup_semiconductor_memory_flag,
          subgroup_semiconductor_equipment_flag,
          subgroup_semiconductor_material_flag,
          subgroup_semiconductor_osat_flag,
          subgroup_semiconductor_test_flag,
          sox_return_1d_x_subgroup_semiconductor,
          nasdaq_return_1d_x_subgroup_semiconductor,
          usdkrw_return_1d_x_subgroup_semiconductor,
          foreign_ownership_rate_change_1d_x_subgroup_semiconductor,
          program_net_buy_ratio_1d_x_subgroup_semiconductor
        from stock_feature_daily
        where trade_date = $1::date
        order by ticker
        limit $2
      `,
      [args.tradeDate, args.limit],
    );
  });

  console.log(JSON.stringify({
    tradeDate: args.tradeDate,
    rowCount: result.rowCount,
    rows: result.rows,
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
