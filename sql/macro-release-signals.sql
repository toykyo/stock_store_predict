create table if not exists macro_release_observation (
  observation_id bigserial primary key,
  indicator_key text not null,
  country_code text not null,
  event_name text not null,
  released_at timestamptz not null,
  available_at timestamptz not null,
  raw_import_id bigint not null references macro_calendar_external_import_raw(raw_import_id),
  actual_value numeric not null,
  forecast_value numeric not null,
  surprise_value numeric not null,
  outcome_class text not null,
  availability_basis text not null,
  created_at timestamptz not null default current_timestamp,
  unique (indicator_key, released_at, raw_import_id),
  check (available_at >= released_at)
);
create index if not exists macro_release_observation_available_idx on macro_release_observation(available_at);
create table if not exists macro_release_signal_daily (
  trade_date date primary key,
  cutoff_at timestamptz not null,
  signals jsonb not null,
  updated_at timestamptz not null default current_timestamp
);
create table if not exists macro_release_weight_experiment (
  run_id text primary key,
  created_at timestamptz not null default current_timestamp,
  status text not null,
  config jsonb not null,
  report jsonb not null
);
create table if not exists stock_macro_release_weight (
  run_id text not null references macro_release_weight_experiment(run_id),
  ticker text not null,
  horizon integer not null,
  model jsonb not null,
  validation jsonb not null,
  primary key (run_id, ticker, horizon)
);
