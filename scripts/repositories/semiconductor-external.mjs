function normalizePayload(payload) {
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
}

export async function ensureSemiconductorExternalFactorTable(client) {
  await client.query(`
    create table if not exists semiconductor_external_factor_daily (
      trade_date date not null,
      factor_key varchar(120) not null,
      factor_value numeric(24, 6),
      factor_unit varchar(40),
      source_name text,
      source_series_id text,
      source_mode varchar(30),
      note text,
      collected_at timestamp not null default current_timestamp,
      primary key (trade_date, factor_key)
    );

    alter table semiconductor_external_factor_daily alter column source_name type text;
    alter table semiconductor_external_factor_daily alter column source_series_id type text;

    create index if not exists idx_semiconductor_external_factor_key_date
      on semiconductor_external_factor_daily (factor_key, trade_date desc);
  `);
}

export async function upsertSemiconductorExternalFactorRows(client, rows) {
  if (!rows || rows.length === 0) {
    return;
  }

  await ensureSemiconductorExternalFactorTable(client);

  for (const rawRow of rows) {
    const row = normalizePayload(rawRow);
    await client.query(
      `
        insert into semiconductor_external_factor_daily (
          trade_date,
          factor_key,
          factor_value,
          factor_unit,
          source_name,
          source_series_id,
          source_mode,
          note,
          collected_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9, current_timestamp))
        on conflict (trade_date, factor_key) do update
        set factor_value = excluded.factor_value,
            factor_unit = excluded.factor_unit,
            source_name = excluded.source_name,
            source_series_id = excluded.source_series_id,
            source_mode = excluded.source_mode,
            note = excluded.note,
            collected_at = excluded.collected_at
      `,
      [
        row.trade_date,
        row.factor_key,
        row.factor_value ?? null,
        row.factor_unit ?? null,
        row.source_name ?? null,
        row.source_series_id ?? null,
        row.source_mode ?? null,
        row.note ?? null,
        row.collected_at ?? null,
      ],
    );
  }
}
