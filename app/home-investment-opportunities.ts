import { Pool } from "pg";

export type InvestmentOpportunity = {
  ticker: string;
  name: string;
  industry: string;
  horizonDays: number;
  predictionDate: string;
  targetDate: string;
  modelVersion: string;
  probability: number;
  referenceClose: number;
  evaluatedCount: number;
  directionAccuracy: number;
  brier: number;
  fiveDayReturn: number | null;
  priceVsMa20: number | null;
  relativeVolume20d: number | null;
};

export type InvestmentOpportunities = {
  asOf: string | null;
  predictionDate: string | null;
  opportunities: InvestmentOpportunity[];
};

let pool: Pool | undefined;
function getPool() {
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  return pool;
}

const finiteOrNull = (value: unknown) => value == null || !Number.isFinite(Number(value)) ? null : Number(value);

export async function getInvestmentOpportunities(): Promise<InvestmentOpportunities> {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for investment opportunities.");
  const client = await getPool().connect();
  try {
    const dates = await client.query(`select
      (select max(trade_date)::text from stock_feature_daily) as_of,
      (select max(p.prediction_date)::text from individual_stock_model_prediction_daily p
        join model_registry m on m.model_version=p.model_version and m.status='active'
        where p.model_scope='individual') prediction_date`);
    const asOf = dates.rows[0]?.as_of as string | null;
    const predictionDate = dates.rows[0]?.prediction_date as string | null;
    if (!asOf || predictionDate !== asOf) return { asOf, predictionDate, opportunities: [] };

    const result = await client.query(`with selected as (
      select distinct on (ticker) ticker,naver_sector from industry_selected_stock_daily
        where trade_date=(select max(trade_date) from industry_selected_stock_daily where trade_date<=$1::date)
      order by ticker,selection_rank,naver_sector
      ), current_prediction as (
        select distinct on (p.ticker,p.horizon_days)
          p.ticker,p.horizon_days,p.prediction_date,p.target_date,p.model_version,p.probability
        from individual_stock_model_prediction_daily p
        join model_registry m on m.model_version=p.model_version and m.status='active'
        join selected s on s.ticker=p.ticker
        where p.prediction_date=$1::date and p.model_scope='individual'
          and p.target_date>(current_timestamp at time zone 'Asia/Seoul')::date
          and p.created_at<(p.target_date+time '09:00') at time zone 'Asia/Seoul'
        order by p.ticker,p.horizon_days,p.created_at desc,p.model_version desc
      ), issued as (
        select distinct on (p.ticker,p.horizon_days,p.prediction_date)
          p.ticker,p.horizon_days,p.prediction_date,p.probability,p.actual_return,p.hit_flag
        from individual_stock_model_prediction_daily p
        where p.ticker in (select ticker from selected)
          and p.prediction_date<$1::date
          and p.evaluated_at is not null and p.actual_return is not null
          and p.created_at<(p.target_date+time '09:00') at time zone 'Asia/Seoul'
        order by p.ticker,p.horizon_days,p.prediction_date,p.created_at,p.model_version
      ), performance as (
        select ticker,horizon_days,count(*)::int evaluated_count,
          avg(hit_flag)::float8 direction_accuracy,
          avg(power(probability-case when actual_return>0 then 1 else 0 end,2))::float8 brier
        from issued group by ticker,horizon_days
      ), eligible as (
        select p.ticker,s.naver_sector,m.name_kr,p.horizon_days,
          p.prediction_date::text prediction_date,p.target_date::text target_date,
          p.model_version,p.probability::float8 probability,q.close_price::float8 reference_close,
          h.evaluated_count,h.direction_accuracy,h.brier,
          f.stock_return_5d::float8 five_day_return,
          f.price_vs_ma20::float8 price_vs_ma20,
          f.relative_volume_20d::float8 relative_volume_20d,
          row_number() over(partition by p.horizon_days order by p.probability desc,h.evaluated_count desc,p.ticker) rank
        from current_prediction p
        join selected s on s.ticker=p.ticker
        join stock_master m on m.ticker=p.ticker
        join stock_daily_snapshot q on q.ticker=p.ticker and q.trade_date=p.prediction_date
          and q.close_price>0 and q.volume>0
        join stock_feature_daily f on f.ticker=p.ticker and f.trade_date=p.prediction_date
        join performance h on h.ticker=p.ticker and h.horizon_days=p.horizon_days
        where p.probability>=0.55 and h.evaluated_count>=20
          and h.direction_accuracy>=0.5 and h.brier<=0.25
      ) select * from eligible where rank<=3 order by horizon_days,rank`, [asOf]);
    const opportunities = result.rows.map((row): InvestmentOpportunity => ({
      ticker: String(row.ticker), name: String(row.name_kr), industry: String(row.naver_sector),
      horizonDays: Number(row.horizon_days), predictionDate: String(row.prediction_date),
      targetDate: String(row.target_date), modelVersion: String(row.model_version),
      probability: Number(row.probability), referenceClose: Number(row.reference_close),
      evaluatedCount: Number(row.evaluated_count), directionAccuracy: Number(row.direction_accuracy),
      brier: Number(row.brier), fiveDayReturn: finiteOrNull(row.five_day_return),
      priceVsMa20: finiteOrNull(row.price_vs_ma20),
      relativeVolume20d: finiteOrNull(row.relative_volume_20d),
    }));
    return { asOf, predictionDate, opportunities };
  } finally {
    client.release();
  }
}
