export async function ensureStockSubgroupOverrideTable(client) {
  await client.query(`
    create table if not exists stock_subgroup_override (
      ticker varchar(12) not null,
      subgroup_key varchar(80) not null,
      subgroup_label varchar(200),
      classification_level varchar(20) not null default 'strict',
      is_active smallint not null default 1,
      note text,
      source varchar(40) not null default 'manual',
      created_at timestamp not null default current_timestamp,
      updated_at timestamp not null default current_timestamp,
      primary key (ticker),
      constraint fk_stock_subgroup_override_ticker
        foreign key (ticker) references stock_master (ticker)
    );
  `);

  await client.query(`
    create index if not exists idx_stock_subgroup_override_subgroup
      on stock_subgroup_override (subgroup_key, classification_level, is_active);
  `);
}

export async function upsertStockSubgroupOverrideRows(client, rows) {
  await ensureStockSubgroupOverrideTable(client);

  let upsertedCount = 0;
  let skippedMissingMaster = 0;

  for (const row of rows) {
    const exists = await client.query(
      "select 1 from stock_master where ticker = $1 limit 1",
      [row.ticker],
    );

    if (exists.rowCount === 0) {
      skippedMissingMaster += 1;
      continue;
    }

    await client.query(
      `
        insert into stock_subgroup_override (
          ticker,
          subgroup_key,
          subgroup_label,
          classification_level,
          is_active,
          note,
          source,
          created_at,
          updated_at
        )
        values (
          $1,
          $2,
          $3,
          coalesce($4, 'strict'),
          coalesce($5, 1),
          $6,
          coalesce($7, 'manual'),
          current_timestamp,
          current_timestamp
        )
        on conflict (ticker) do update
        set subgroup_key = excluded.subgroup_key,
            subgroup_label = excluded.subgroup_label,
            classification_level = excluded.classification_level,
            is_active = excluded.is_active,
            note = excluded.note,
            source = excluded.source,
            updated_at = current_timestamp
      `,
      [
        row.ticker,
        row.subgroup_key,
        row.subgroup_label ?? null,
        row.classification_level ?? "strict",
        row.is_active ?? 1,
        row.note ?? null,
        row.source ?? "manual",
      ],
    );

    upsertedCount += 1;
  }

  return {
    upsertedCount,
    skippedMissingMaster,
  };
}

export async function getActiveStockSubgroupOverrides(client, subgroupKey = null) {
  await ensureStockSubgroupOverrideTable(client);

  const { rows } = await client.query(
    `
      select
        ticker,
        subgroup_key,
        subgroup_label,
        classification_level,
        is_active,
        note,
        source,
        created_at,
        updated_at
      from stock_subgroup_override
      where is_active = 1
        and ($1::varchar is null or subgroup_key = $1::varchar)
      order by subgroup_key, ticker
    `,
    [subgroupKey],
  );

  return rows;
}
