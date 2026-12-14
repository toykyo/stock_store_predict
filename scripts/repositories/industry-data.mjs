import { FACTORS, PROFILES, BASE_FACTORS, getNaverIndustryDataProfile } from "../config/naver-industry-data.mjs";

const IDENTIFIER = /^[a-z][a-z0-9_]*$/;

export async function ensureIndustryDataTables(client) {
  await client.query(`
    create table if not exists naver_industry_factor_requirement (
      naver_sector varchar(120) not null,
      profile_key varchar(80) not null,
      mapping_status varchar(24) not null default 'mapped',
      factor_key varchar(100) not null,
      factor_name varchar(200) not null,
      unit varchar(40),
      cadence varchar(40) not null,
      collection_status varchar(24) not null,
      source_provider varchar(160) not null,
      source_url text,
      source_table varchar(80),
      source_field varchar(100),
      rationale text,
      updated_at timestamp not null default current_timestamp,
      primary key (naver_sector, factor_key)
    );
    create table if not exists industry_factor_observation (
      factor_key varchar(100) not null,
      as_of_date date not null,
      source_observed_date date,
      value numeric(28, 10) not null,
      unit varchar(40),
      source_provider varchar(160) not null,
      source_reference text,
      collected_at timestamp not null default current_timestamp,
      raw_payload jsonb not null default '{}'::jsonb,
      primary key (factor_key, as_of_date, source_provider)
    );
    alter table naver_industry_factor_requirement add column if not exists source_table varchar(80);
    create index if not exists idx_industry_factor_observation_date
      on industry_factor_observation (factor_key, as_of_date desc);
    create index if not exists idx_naver_industry_factor_requirement_profile
      on naver_industry_factor_requirement (profile_key, collection_status, naver_sector);
  `);
}

export async function refreshNaverIndustryFactorRequirements(client) {
  await ensureIndustryDataTables(client);
  const { rows: sectors } = await client.query(`
    select distinct naver_sector
    from stock_master
    where status='active' and naver_sector is not null and btrim(naver_sector)<>''
    order by naver_sector
  `);

  await client.query("begin");
  try {
    await client.query("delete from naver_industry_factor_requirement");
    const requirementRows = [];
    for (const { naver_sector: naverSector } of sectors) {
      const profile = getNaverIndustryDataProfile(naverSector);
      const factorKeys = [...new Set([...BASE_FACTORS, ...profile.factors])];
      for (const factorKey of factorKeys) {
        const factor = FACTORS[factorKey];
        if (!factor) throw new Error(`Unknown industry factor in catalog: ${factorKey}`);
        requirementRows.push([
          naverSector,
          profile.key,
          profile.needsReview ? "needs_review" : "mapped",
          factorKey,
          factor.name,
          factor.unit,
          factor.cadence,
          factor.status,
          factor.provider,
          factor.url || null,
          factor.catalogTable ?? factor.table ?? null,
          factor.catalogField ?? factor.field ?? null,
          factor.rationale ?? (factor.status === "planned"
            ? "Collector/source must be implemented and historical coverage verified before model use."
            : factor.status === "partial" ? "Collection path exists; historical coverage or freshness is incomplete and must be checked." : null),
        ]);
      }
    }
    const columns = [
      "naver_sector", "profile_key", "mapping_status", "factor_key", "factor_name", "unit", "cadence",
      "collection_status", "source_provider", "source_url", "source_table", "source_field", "rationale",
    ];
    const chunkSize = 100;
    for (let offset = 0; offset < requirementRows.length; offset += chunkSize) {
      const chunk = requirementRows.slice(offset, offset + chunkSize);
      const values = [];
      const params = [];
      for (const row of chunk) {
        const base = params.length;
        values.push(`(${row.map((_, index) => `$${base + index + 1}`).join(",")},current_timestamp)`);
        params.push(...row);
      }
      await client.query(`insert into naver_industry_factor_requirement (${columns.join(",")},updated_at) values ${values.join(",")}`, params);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
  return { sectorCount: sectors.length, mappedSectorCount: sectors.filter(({ naver_sector: name }) => !getNaverIndustryDataProfile(name).needsReview).length };
}

export async function collectExistingMarketFactorObservations(client, { lookbackDays = 14, fullSync = false } = {}) {
  let total = 0;
  for (const [factorKey, factor] of Object.entries(FACTORS)) {
    if (!factor.field) continue;
    if (!IDENTIFIER.test(factor.field)) throw new Error(`Unsafe source field in factor catalog: ${factor.field}`);
    if (factor.observedDateField && !IDENTIFIER.test(factor.observedDateField)) throw new Error(`Unsafe source observation-date field in factor catalog: ${factor.observedDateField}`);
    if (factor.sourceKeyField && !IDENTIFIER.test(factor.sourceKeyField)) throw new Error(`Unsafe source key field in factor catalog: ${factor.sourceKeyField}`);
    const sourceTable = factor.table ?? "market_daily_factors";
    if (!["market_daily_factors", "macro_feature_daily", "semiconductor_external_factor_daily"].includes(sourceTable)) throw new Error(`Unsupported factor source table: ${sourceTable}`);
    const observedDateExpression = factor.observedDateField ? `m.${factor.observedDateField}` : "null::date";
    const sourceKeyClause = factor.sourceKeyField ? `and m.${factor.sourceKeyField}=$9::varchar` : "";
    const params = [factorKey, factor.unit, factor.provider, factor.url || null, sourceTable, factor.field, fullSync, lookbackDays];
    if (factor.sourceKeyField) params.push(factorKey);
    const result = await client.query(`
      insert into industry_factor_observation (
        factor_key,as_of_date,source_observed_date,value,unit,source_provider,source_reference,collected_at,raw_payload
      )
      select $1::varchar,m.trade_date,${observedDateExpression},m.${factor.field},$2::varchar,$3::varchar,$4::text,current_timestamp,
        jsonb_build_object('sourceTable',$5::varchar,'sourceField',$6::varchar)
      from ${sourceTable} m
      where m.${factor.field} is not null
        ${sourceKeyClause}
        and ($7::boolean or m.trade_date >= coalesce(
          (select max(as_of_date) - ($8::text || ' days')::interval
           from industry_factor_observation where factor_key=$1::varchar and source_provider=$3::varchar),
          '1900-01-01'::date
        ))
      on conflict (factor_key,as_of_date,source_provider) do update set
        source_observed_date=excluded.source_observed_date,value=excluded.value,unit=excluded.unit,source_reference=excluded.source_reference,
        collected_at=excluded.collected_at,raw_payload=excluded.raw_payload
      returning 1
      `, params);
    total += result.rowCount;
  }

  // Semiconductor source series are stored by factor_key in a dedicated raw table.
  // Copy only the catalogued DRAM/NAND spot series from that collector table.
  const semiconductorRows = await client.query(`
    insert into industry_factor_observation (
      factor_key,as_of_date,source_observed_date,value,unit,source_provider,source_reference,collected_at,raw_payload
    )
    select s.factor_key,s.trade_date,null::date,s.factor_value,
      coalesce(s.factor_unit,f.unit)::varchar,f.provider::varchar,
      coalesce(s.source_series_id,f.url)::text,current_timestamp,
      jsonb_build_object('sourceTable','semiconductor_external_factor_daily',
        'sourceName',s.source_name,'sourceMode',s.source_mode,'note',s.note)
    from semiconductor_external_factor_daily s
    join jsonb_to_recordset($1::jsonb) as f(factor_key text,unit text,provider text,url text)
      on f.factor_key=s.factor_key
    where s.factor_value is not null
      and ($2::boolean or s.trade_date >= coalesce(
        (select max(as_of_date) - ($3::text || ' days')::interval
         from industry_factor_observation where factor_key=s.factor_key and source_provider=f.provider),
        '1900-01-01'::date
      ))
    on conflict (factor_key,as_of_date,source_provider) do update set
      source_observed_date=excluded.source_observed_date,value=excluded.value,unit=excluded.unit,
      source_reference=excluded.source_reference,collected_at=excluded.collected_at,raw_payload=excluded.raw_payload
    returning 1
  `, [
    JSON.stringify(["semiconductor_dram_price_spot", "semiconductor_nand_price_spot"].map((factorKey) => ({
      factor_key: factorKey,
      unit: FACTORS[factorKey].unit,
      provider: FACTORS[factorKey].provider,
      url: FACTORS[factorKey].url ?? null,
    }))),
    fullSync,
    lookbackDays,
  ]);
  total += semiconductorRows.rowCount;
  return total;
}

export async function upsertIndustryFactorObservations(client, observations) {
  await ensureIndustryDataTables(client);
  let written = 0;
  for (const row of observations) {
    if (!FACTORS[row.factorKey]) throw new Error(`Factor is not registered: ${row.factorKey}`);
    if (!row.asOfDate || !Number.isFinite(Number(row.value))) continue;
    const result = await client.query(`
      insert into industry_factor_observation (
        factor_key,as_of_date,source_observed_date,value,unit,source_provider,source_reference,collected_at,raw_payload
      ) values ($1,$2,$3,$4,$5,$6,$7,current_timestamp,$8::jsonb)
      on conflict (factor_key,as_of_date,source_provider) do update set
        source_observed_date=excluded.source_observed_date,value=excluded.value,
        unit=excluded.unit,source_reference=excluded.source_reference,
        collected_at=excluded.collected_at,raw_payload=excluded.raw_payload
    `, [
      row.factorKey,
      row.asOfDate,
      row.sourceObservedDate ?? null,
      row.value,
      row.unit ?? FACTORS[row.factorKey].unit,
      row.sourceProvider ?? FACTORS[row.factorKey].provider,
      row.sourceReference ?? FACTORS[row.factorKey].url ?? null,
      JSON.stringify(row.rawPayload ?? {}),
    ]);
    written += result.rowCount;
  }
  return written;
}

export function getConfiguredNaverSectorProfiles() {
  return PROFILES.map(({ key, sectors, factors }) => ({ key, sectors, factors }));
}
