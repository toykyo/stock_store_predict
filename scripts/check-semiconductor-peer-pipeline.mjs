import { closePool, withClient } from "./lib/db.mjs";

const tradeDate = process.argv[2] ?? "2026-06-19";
const ticker = process.argv[3] ?? "005930";

const result = await withClient(async (client) => {
  const market = await client.query(
    `
      select
        trade_date,
        peer_nvda_return_1d,
        peer_tsm_return_1d,
        peer_asml_return_1d,
        peer_mu_return_1d,
        semiconductor_peer_avg_return_1d
      from market_daily_factors
      where trade_date = $1::date
    `,
    [tradeDate],
  );

  const macro = await client.query(
    `
      select
        trade_date,
        peer_nvda_return_1d,
        peer_tsm_return_1d,
        peer_asml_return_1d,
        peer_mu_return_1d,
        semiconductor_peer_avg_return_1d
      from macro_feature_daily
      where trade_date = $1::date
    `,
    [tradeDate],
  );

  const stock = await client.query(
    `
      select
        trade_date,
        ticker,
        subgroup_key,
        peer_nvda_return_1d,
        peer_tsm_return_1d,
        peer_asml_return_1d,
        peer_mu_return_1d,
        semiconductor_peer_avg_return_1d,
        semiconductor_peer_avg_return_1d_x_subgroup_semiconductor
      from stock_feature_daily
      where trade_date = $1::date
        and ticker = $2
    `,
    [tradeDate, ticker],
  );

  return {
    market: market.rows[0] ?? null,
    macro: macro.rows[0] ?? null,
    stock: stock.rows[0] ?? null,
  };
});

console.log(JSON.stringify(result, null, 2));
await closePool();
