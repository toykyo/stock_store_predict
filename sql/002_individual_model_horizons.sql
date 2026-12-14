create table if not exists individual_stock_model_prediction_daily (
  prediction_date date not null,
  target_date date not null,
  ticker varchar(12) not null references stock_master(ticker),
  horizon_days integer not null check (horizon_days in (1,5,20,60)),
  model_version varchar(200) not null,
  probability numeric(12,8) not null,
  expected_return numeric(18,8),
  actual_return numeric(18,8),
  hit_flag integer,
  evaluated_at timestamptz,
  created_at timestamptz not null default current_timestamp,
  primary key (prediction_date,ticker,horizon_days,model_version)
);
create index if not exists idx_individual_prediction_eval on individual_stock_model_prediction_daily(ticker,horizon_days,target_date);
