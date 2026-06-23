import { buildStockTraitProfile, getSubgroupRuleDefinition } from "../lib/stock-trait-rules.mjs";

function getSubgroupConfidence(level) {
  if (level === "strict") {
    return 1;
  }

  if (level === "candidate") {
    return 0.7;
  }

  return 0.85;
}

function mergeUnique(primary = [], secondary = []) {
  return [...new Set([...(primary ?? []), ...(secondary ?? [])])];
}

export async function rebuildStockTraitProfiles(client, tradeDate) {
  await client.query(`
    create table if not exists stock_trait_profile_daily (
      trade_date date not null,
      ticker varchar(12) not null,
      market varchar(10) not null,
      sector_code varchar(20),
      sector_name varchar(100),
      subgroup_key varchar(80),
      subgroup_label varchar(200),
      subgroup_confidence numeric(8, 6),
      subgroup_classification_level varchar(20),
      matched_by_override smallint not null default 0,
      trait_flags_json jsonb not null default '{}'::jsonb,
      recommended_driver_keys_json jsonb not null default '[]'::jsonb,
      recommended_collection_keys_json jsonb not null default '[]'::jsonb,
      source_summary text,
      collected_at timestamp not null default current_timestamp,
      primary key (trade_date, ticker),
      constraint fk_stock_trait_profile_daily_ticker
        foreign key (ticker) references stock_master (ticker)
    );
  `);

  await client.query(`
    alter table stock_trait_profile_daily add column if not exists subgroup_key varchar(80);
    alter table stock_trait_profile_daily add column if not exists subgroup_label varchar(200);
    alter table stock_trait_profile_daily add column if not exists subgroup_confidence numeric(8, 6);
    alter table stock_trait_profile_daily add column if not exists subgroup_classification_level varchar(20);
    alter table stock_trait_profile_daily add column if not exists matched_by_override smallint not null default 0;
  `);

  const { rows } = await client.query(
    `
      with latest_theme as (
        select max(query_date) as query_date
        from theme_component_snapshot
        where query_date <= $1::date
      ),
      theme_by_ticker as (
        select
          tc.ticker,
          array_remove(array_agg(distinct tg.theme_name order by tg.theme_name), null) as theme_names
        from theme_component_snapshot tc
        join latest_theme lt
          on lt.query_date = tc.query_date
        left join theme_group_snapshot tg
          on tg.query_date = tc.query_date
         and tg.theme_group_code = tc.theme_group_code
         and tg.days_back = tc.days_back
         and tg.exchange_type = tc.exchange_type
        group by tc.ticker
      ),
      active_override as (
        select
          ticker,
          subgroup_key,
          subgroup_label,
          classification_level,
          note,
          source
        from stock_subgroup_override
        where is_active = 1
      )
      select
        s.trade_date,
        s.ticker,
        s.market,
        c.sector_code,
        c.sector_name,
        coalesce(t.theme_names, '{}'::varchar[]) as theme_names,
        o.subgroup_key,
        o.subgroup_label,
        o.classification_level as subgroup_classification_level,
        o.note as override_note,
        o.source as override_source
      from stock_daily_snapshot s
      join stock_industry_classification c
        on c.ticker = s.ticker
       and c.is_current = 1
      left join theme_by_ticker t
        on t.ticker = s.ticker
      left join active_override o
        on o.ticker = s.ticker
      where s.trade_date = $1::date
      order by s.ticker
    `,
    [tradeDate],
  );

  await client.query(`delete from stock_trait_profile_daily where trade_date = $1::date`, [tradeDate]);

  let insertedCount = 0;
  for (const row of rows) {
    const autoProfile = buildStockTraitProfile({
      sectorName: row.sector_name,
      themeNames: row.theme_names ?? [],
    });
    const subgroupRule = getSubgroupRuleDefinition(row.subgroup_key);

    const traitFlags = {
      ...autoProfile.traitFlags,
    };

    let driverKeys = [...autoProfile.recommendedDriverKeys];
    let collectionKeys = [...autoProfile.recommendedCollectionKeys];
    let sourceSummary = autoProfile.sourceSummary;
    let matchedByOverride = 0;
    let subgroupConfidence = null;

    if (row.subgroup_key) {
      matchedByOverride = 1;
      subgroupConfidence = getSubgroupConfidence(row.subgroup_classification_level);

      if (subgroupRule?.traitKey) {
        traitFlags[subgroupRule.traitKey] = 1;
      }

      if (subgroupRule) {
        driverKeys = mergeUnique(driverKeys, subgroupRule.recommendedDriverKeys);
        collectionKeys = mergeUnique(collectionKeys, subgroupRule.recommendedCollectionKeys);
      }

      sourceSummary = [
        autoProfile.sourceSummary,
        `override=${row.subgroup_key}`,
        row.subgroup_classification_level ? `level=${row.subgroup_classification_level}` : null,
        row.override_source ? `source=${row.override_source}` : null,
      ]
        .filter(Boolean)
        .join(";");
    }

    await client.query(
      `
        insert into stock_trait_profile_daily (
          trade_date,
          ticker,
          market,
          sector_code,
          sector_name,
          subgroup_key,
          subgroup_label,
          subgroup_confidence,
          subgroup_classification_level,
          matched_by_override,
          trait_flags_json,
          recommended_driver_keys_json,
          recommended_collection_keys_json,
          source_summary,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb, $14, current_timestamp
        )
        on conflict (trade_date, ticker) do update
        set market = excluded.market,
            sector_code = excluded.sector_code,
            sector_name = excluded.sector_name,
            subgroup_key = excluded.subgroup_key,
            subgroup_label = excluded.subgroup_label,
            subgroup_confidence = excluded.subgroup_confidence,
            subgroup_classification_level = excluded.subgroup_classification_level,
            matched_by_override = excluded.matched_by_override,
            trait_flags_json = excluded.trait_flags_json,
            recommended_driver_keys_json = excluded.recommended_driver_keys_json,
            recommended_collection_keys_json = excluded.recommended_collection_keys_json,
            source_summary = excluded.source_summary,
            collected_at = current_timestamp
      `,
      [
        row.trade_date,
        row.ticker,
        row.market,
        row.sector_code,
        row.sector_name,
        row.subgroup_key ?? null,
        row.subgroup_label ?? subgroupRule?.label ?? null,
        subgroupConfidence,
        row.subgroup_classification_level ?? null,
        matchedByOverride,
        JSON.stringify(traitFlags),
        JSON.stringify(driverKeys),
        JSON.stringify(collectionKeys),
        sourceSummary,
      ],
    );

    insertedCount += 1;
  }

  return {
    tradeDate,
    insertedCount,
  };
}
