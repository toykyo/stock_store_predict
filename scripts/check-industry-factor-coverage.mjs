import { closePool, withClient } from "./lib/db.mjs";
import { ensureIndustryDataTables } from "./repositories/industry-data.mjs";

try {
  const result = await withClient(async (client) => {
    await ensureIndustryDataTables(client);
    const requestedSector = process.argv.find((argument) => argument.startsWith("--sector="))?.slice("--sector=".length) ?? null;
    const sectorSummary = await client.query(`
      with factor_coverage as (
        select factor_key,count(*)::int as observations,min(as_of_date)::text as first_date,max(as_of_date)::text as latest_date
        from industry_factor_observation group by factor_key
      )
      select r.naver_sector,r.profile_key,r.mapping_status,
        count(*)::int as requirements,
        count(*) filter(where r.collection_status='collected')::int as collected_requirements,
        count(*) filter(where r.collection_status='partial')::int as partial_requirements,
        count(*) filter(where r.collection_status='awaiting_data')::int as awaiting_data_requirements,
        count(*) filter(where r.collection_status='planned')::int as planned_requirements,
        count(*) filter(where c.observations>0)::int as requirements_with_data,
        max(c.latest_date)::text as latest_observation_date
      from naver_industry_factor_requirement r
      left join factor_coverage c on c.factor_key=r.factor_key
      where ($1::text is null or r.naver_sector=$1)
      group by r.naver_sector,r.profile_key,r.mapping_status
      order by r.naver_sector
    `, [requestedSector]);
    const profileSummary = await client.query(`
      with factor_coverage as (
        select factor_key,count(*)::int as observations,max(as_of_date)::text as latest_date
        from industry_factor_observation group by factor_key
      )
      select r.profile_key,count(distinct r.naver_sector)::int as naver_sectors,
        count(*)::int as requirements,
        count(*) filter(where r.collection_status='collected')::int as collected_requirements,
        count(*) filter(where r.collection_status='partial')::int as partial_requirements,
        count(*) filter(where r.collection_status='awaiting_data')::int as awaiting_data_requirements,
        count(*) filter(where r.collection_status='planned')::int as planned_requirements,
        count(*) filter(where c.observations>0)::int as requirements_with_data,
        max(c.latest_date)::text as latest_observation_date
      from naver_industry_factor_requirement r
      left join factor_coverage c on c.factor_key=r.factor_key
      group by r.profile_key order by r.profile_key
    `);
    const sectors = await client.query(`
      select count(distinct naver_sector)::int as sectors,
        count(distinct naver_sector) filter (where mapping_status='needs_review')::int as needs_review
      from naver_industry_factor_requirement
    `);
    const factors = await client.query(`
      select collection_status,count(distinct factor_key)::int as factors,
        count(distinct factor_key) filter(where exists(select 1 from industry_factor_observation o where o.factor_key=r.factor_key))::int as with_data
      from naver_industry_factor_requirement r group by collection_status order by collection_status
    `);
    const factorDetails = process.argv.includes("--full")
      ? await client.query(`
          select distinct r.factor_key,r.factor_name,r.collection_status,r.cadence,r.source_provider,
            r.source_table,r.source_field,c.observations,c.first_date,c.latest_date
          from naver_industry_factor_requirement r
          left join (select factor_key,count(*)::int observations,min(as_of_date)::text first_date,max(as_of_date)::text latest_date from industry_factor_observation group by factor_key) c
            on c.factor_key=r.factor_key
          where ($1::text is null or r.naver_sector=$1)
          order by r.collection_status,r.factor_key
        `, [requestedSector])
      : null;
    return {
      sectors: sectors.rows[0],
      factorStatuses: factors.rows,
      profiles: profileSummary.rows,
      ...(process.argv.includes("--sectors") || process.argv.includes("--full") ? { sectorsDetail: sectorSummary.rows } : {}),
      ...(factorDetails ? { factors: factorDetails.rows } : {}),
    };
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await closePool();
}
