import { closePool, withClient } from "./lib/db.mjs";
import { collectExistingMarketFactorObservations, refreshNaverIndustryFactorRequirements } from "./repositories/industry-data.mjs";

const lookbackDays = Number(process.env.INDUSTRY_FACTOR_SYNC_LOOKBACK_DAYS ?? 14);
const fullSync = process.argv.includes("--full");
try {
  const result = await withClient(async (client) => {
    const catalog = await refreshNaverIndustryFactorRequirements(client);
    const observations = await collectExistingMarketFactorObservations(client, { lookbackDays, fullSync });
    const summary = await client.query(`
      select count(distinct naver_sector)::int as sectors,
        count(*)::int as requirements,
        count(*) filter (where collection_status='collected')::int as collected_requirements,
        count(*) filter (where collection_status='partial')::int as partial_requirements,
        count(*) filter (where collection_status='awaiting_data')::int as awaiting_data_requirements,
        count(*) filter (where collection_status='planned')::int as planned_requirements,
        count(distinct naver_sector) filter (where mapping_status='needs_review')::int as sectors_needing_review
      from naver_industry_factor_requirement
    `);
    return { ...catalog, observationsUpserted: observations, ...summary.rows[0] };
  });
  console.log(JSON.stringify({ status: "ok", ...result }));
} catch (error) {
  console.error("[industry-factor-catalog] refresh failed");
  console.error(error);
  process.exitCode = 1;
} finally {
  await closePool();
}
