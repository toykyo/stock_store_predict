alter table individual_stock_model_prediction_daily add column if not exists model_scope varchar(30) not null default 'individual';
alter table individual_stock_model_prediction_daily add column if not exists model_source_industry varchar(200);
alter table individual_stock_model_prediction_daily add column if not exists fallback_reason text;
