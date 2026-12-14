import pg from "pg";
import { requireEnv } from "./lib/env.mjs";
import { getNaverIndustryDataProfile } from "./config/naver-industry-data.mjs";

const pool = new pg.Pool({ connectionString: requireEnv("DATABASE_URL"), max: 1 });
try {
  const { rows } = await pool.query(`
    select naver_sector, count(distinct ticker)::int as stock_count
    from stock_master
    where status='active' and naver_sector is not null
    group by naver_sector
    order by naver_sector
  `);
  const withProfiles = rows.map((row) => ({ ...row, profile: getNaverIndustryDataProfile(row.naver_sector).key, needsReview: Boolean(getNaverIndustryDataProfile(row.naver_sector).needsReview) }));
  console.log(JSON.stringify(withProfiles, null, 2));
  console.log("UNMAPPED_SECTORS", JSON.stringify(withProfiles.filter((row) => row.needsReview).map((row) => row.naver_sector)));
  console.log(`TOTAL_NAVER_SECTORS=${rows.length}`);
} finally {
  await pool.end();
}
