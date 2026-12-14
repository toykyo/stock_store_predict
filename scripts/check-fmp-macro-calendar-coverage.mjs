import { closePool, withClient } from "./lib/db.mjs";

function parseArgs(argv) {
  const args = { from: "2024-01-01", to: new Date().toISOString().slice(0, 10) };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--from") args.from = argv[index + 1];
    if (argv[index] === "--to") args.to = argv[index + 1];
  }
  return args;
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const rows = await withClient(async (client) => {
    const result = await client.query(
      `
        select indicator_key, count(*)::integer as events,
          count(*) filter (where actual_value is not null and previous_value is not null)::integer as actual_previous_rows,
          count(*) filter (where consensus_value is not null)::integer as consensus_rows,
          count(*) filter (where actual_value is not null and consensus_value is not null and outcome_class is not null)::integer as eligible_rows
        from macro_release_event
        where country_code = 'US' and indicator_key in ('us_cpi_yoy', 'us_ppi_yoy', 'us_unemployment_rate', 'us_fed_funds_rate')
          and scheduled_at::date between $1::date and $2::date
        group by indicator_key order by indicator_key
      `,
      [args.from, args.to],
    );
    return result.rows.map((row) => ({
      ...row,
      actualPreviousCoverage: Number(row.events) === 0 ? 0 : Number(row.actual_previous_rows) / Number(row.events),
      consensusCoverage: Number(row.events) === 0 ? 0 : Number(row.consensus_rows) / Number(row.events),
      eligibleCoverage: Number(row.events) === 0 ? 0 : Number(row.eligible_rows) / Number(row.events),
    }));
  });
  console.log(JSON.stringify({ status: "ok", ...args, rows }, null, 2));
}

run().catch((error) => {
  console.error("[fmp-macro-calendar] coverage check failed");
  console.error(error);
  process.exitCode = 1;
}).finally(closePool);
