alter table stock_target_daily add column if not exists stock_return_20d_fwd numeric(12, 6);
alter table stock_target_daily add column if not exists stock_return_60d_fwd numeric(12, 6);
