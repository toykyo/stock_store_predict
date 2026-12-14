import fs from "node:fs";
import path from "node:path";
import pg from "pg";

function getDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) throw new Error("DATABASE_URL is not set and .env is missing.");
  const line = fs.readFileSync(envPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)
    .find((value) => value.trimStart().startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL was not found in .env.");
  const value = line.slice(line.indexOf("=") + 1).trim();
  return value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")
    ? value.slice(1, -1)
    : value;
}

function csv(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const client = new pg.Client({ connectionString: getDatabaseUrl() });
await client.connect();
try {
  const { rows } = await client.query(`
    with changes as (
      select s.ticker,m.name_kr,s.trade_date,s.close_price,s.shares_outstanding,s.market_cap,s.change_rate,
        lag(s.trade_date) over(partition by s.ticker order by s.trade_date) previous_date,
        lag(s.close_price) over(partition by s.ticker order by s.trade_date) previous_close,
        lag(s.shares_outstanding) over(partition by s.ticker order by s.trade_date) previous_shares,
        lag(s.market_cap) over(partition by s.ticker order by s.trade_date) previous_market_cap
      from stock_daily_snapshot s join stock_master m using(ticker)
    ), ratios as (
      select *, close_price/nullif(previous_close,0) price_ratio,
        shares_outstanding::numeric/nullif(previous_shares,0) share_ratio,
        market_cap::numeric/nullif(previous_market_cap,0) market_cap_ratio
      from changes where previous_close>0
    )
    select ticker,name_kr,previous_date::text,trade_date::text,previous_close,close_price,
      round(price_ratio::numeric,6) price_ratio,previous_shares,shares_outstanding,
      round(share_ratio::numeric,8) share_ratio,round((1/nullif(share_ratio,0))::numeric,8) prior_price_factor,
      previous_market_cap,market_cap,round(market_cap_ratio::numeric,6) market_cap_ratio,
      change_rate,round((price_ratio/nullif(1+change_rate,0))::numeric,6) reference_price_factor,
      ((share_ratio>=1.8 or share_ratio<=1/1.8) and abs(price_ratio*share_ratio-1)<=0.32) share_action_candidate,
      (abs(change_rate)<=0.32 and (price_ratio/nullif(1+change_rate,0)>=1.5 or price_ratio/nullif(1+change_rate,0)<=1/1.5)) reference_action_candidate
    from ratios
    where price_ratio>=1.31 or price_ratio<=1/1.31
    order by trade_date desc,ticker
  `);
  const headers = ["ticker","name_kr","previous_date","trade_date","previous_close","close_price","price_ratio","previous_shares","shares_outstanding","share_ratio","prior_price_factor","previous_market_cap","market_cap","market_cap_ratio","change_rate","reference_price_factor","share_action_candidate","reference_action_candidate"];
  const output = [headers.join(","), ...rows.map((row) => headers.map((key) => csv(row[key])).join(","))].join("\r\n");
  const reportPath = path.join(process.env.TEMP || process.env.TMP || process.cwd(), `stock-price-discontinuity-audit-${new Date().toISOString().slice(0, 10)}-${process.pid}.csv`);
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, output, "utf8");

  const actionRows = rows.filter((row) => row.reference_action_candidate);
  const crossCheckedRows = actionRows.filter((row) => row.share_action_candidate);
  const tickerCount = new Set(rows.map((row) => row.ticker)).size;
  console.log(JSON.stringify({
    stocksScanned: (await client.query("select count(distinct ticker)::int count from stock_daily_snapshot")).rows[0].count,
    priceRows: (await client.query("select count(*)::int count from stock_daily_snapshot")).rows[0].count,
    largeJumpEvents: rows.length,
    affectedTickers: tickerCount,
    likelyShareActionEvents: actionRows.length,
    likelyShareActionTickers: new Set(actionRows.map((row) => row.ticker)).size,
    crossCheckedByShares: crossCheckedRows.length,
    unresolvedEvents: rows.length - actionRows.length,
    reportPath,
    recentShareActionCandidates: actionRows.slice(0, 20).map((row) => ({
      ticker: row.ticker,name: row.name_kr,previousDate: row.previous_date,date: row.trade_date,
      priceRatio: row.price_ratio,changeRate: row.change_rate,referencePriceFactor: row.reference_price_factor,
      shareRatio: row.share_ratio,priorPriceFactor: row.prior_price_factor,
    })),
  }, null, 2));
} finally {
  await client.end();
}
