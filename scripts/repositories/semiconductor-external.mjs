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

export async function ensureSemiconductorAiCapexEventTable(client) {
  await client.query(`
    create table if not exists semiconductor_ai_capex_event (
      company varchar(20) not null,
      concept_name varchar(160) not null,
      fiscal_year integer not null,
      fiscal_period varchar(10) not null,
      form varchar(20),
      period_end date not null,
      announcement_date date not null,
      capex_value numeric(24, 6) not null,
      source_url text,
      note text,
      collected_at timestamp not null default current_timestamp,
      primary key (company, concept_name, fiscal_year, fiscal_period, period_end)
    );

    create index if not exists idx_semiconductor_ai_capex_event_announcement
      on semiconductor_ai_capex_event (announcement_date desc, company);
  `);
}

export async function upsertSemiconductorAiCapexEventRows(client, rows) {
  if (!rows || rows.length === 0) {
    return;
  }

  await ensureSemiconductorAiCapexEventTable(client);

  for (const rawRow of rows) {
    const row = normalizePayload(rawRow);
    await client.query(
      `
        insert into semiconductor_ai_capex_event (
          company, concept_name, fiscal_year, fiscal_period, form, period_end,
          announcement_date, capex_value, source_url, note, collected_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, current_timestamp)
        on conflict (company, concept_name, fiscal_year, fiscal_period, period_end) do update
        set form = excluded.form,
            announcement_date = least(semiconductor_ai_capex_event.announcement_date, excluded.announcement_date),
            capex_value = excluded.capex_value,
            source_url = excluded.source_url,
            note = excluded.note,
            collected_at = current_timestamp
      `,
      [
        row.company,
        row.concept_name,
        row.fiscal_year,
        row.fiscal_period,
        row.form ?? null,
        row.period_end,
        row.announcement_date,
        row.capex_value,
        row.source_url ?? null,
        row.note ?? null,
      ],
    );
  }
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
