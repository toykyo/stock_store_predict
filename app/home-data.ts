import { Pool } from "pg";

type SearchOption = { kind: "industry" | "stock"; label: string; subtitle: string; href: string; terms: string[] };
type ModelSignal = { name: string; label: string; previous: number; current: number; unit: string; category: string; logitChange: number; covered: number };
type Mover = {
  kind: "industry" | "stock";
  name: string;
  ticker: string | null;
  industry: string;
  href: string;
  changePct: number;
  fiveDayPct: number | null;
  tradingValueRatio: number | null;
  advancing: number | null;
  covered: number | null;
  newsTitle: string | null;
  analysisLines?: string[];
  analysisStatus?: string;
  analysisSources?: Array<{ title: string; url: string; type: string; publishedAt: string }>;
  modelSignal?: { modelVersion: string | null; modelType: string | null; previousDate: string; covered: number; predictionRecorded: boolean; signals: ModelSignal[] };
};

let pool: Pool | undefined;
function getPool() {
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  return pool;
}

const numberOrNull = (value: unknown) => value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);

export async function getHomeDashboard(requestedDate: string | null) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for the home page.");
  const client = await getPool().connect();
  try {
    const validDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : null;
    const dates = await client.query(`select max(trade_date)::text latest_date,
      max(trade_date) filter(where $1::date is null or trade_date<=$1::date)::text selected_date
      from stock_feature_daily`, [validDate]);
    const latestDate = dates.rows[0]?.latest_date as string | null;
    const selectedDate = dates.rows[0]?.selected_date as string | null;

    const [industryOptions, stockOptions] = await Promise.all([
      client.query(`select distinct naver_sector from industry_universe_daily
        where trade_date=(select max(trade_date) from industry_universe_daily)
        and naver_sector is not null order by naver_sector`),
      client.query(`select ticker,name_kr,naver_sector from stock_master
        where name_kr is not null order by name_kr,ticker`),
    ]);
    const searchOptions: SearchOption[] = [
      ...industryOptions.rows.map((row) => ({ kind: "industry" as const, label: String(row.naver_sector), subtitle: "업종", href: `/industry/${encodeURIComponent(String(row.naver_sector))}`, terms: [String(row.naver_sector)] })),
      ...stockOptions.rows.map((row) => ({ kind: "stock" as const, label: String(row.name_kr), subtitle: `${row.ticker} · ${row.naver_sector ?? "업종 미분류"}`, href: `/stocks/${encodeURIComponent(String(row.ticker))}`, terms: [String(row.name_kr), String(row.ticker), String(row.naver_sector ?? "")] })),
    ];
    if (!selectedDate) return { latestDate, selectedDate, searchOptions, industries: [] as Mover[], stocks: [] as Mover[] };

    const industryResult = await client.query(`
      with membership_date as (select max(trade_date) trade_date from industry_universe_daily where trade_date<=$1::date),
      member as (select distinct u.naver_sector,u.ticker from industry_universe_daily u
        join membership_date d on d.trade_date=u.trade_date),
      daily as (select m.naver_sector,f.ticker,f.stock_return_1d,f.stock_return_5d,
        s.trading_value,f.avg_trading_value_20d from member m
        join stock_feature_daily f on f.ticker=m.ticker and f.trade_date=$1::date
        join stock_daily_snapshot s on s.ticker=f.ticker and s.trade_date=f.trade_date
        where s.volume>0 and s.close_price>0 and f.stock_return_1d between -0.31 and 0.31)
      select naver_sector,avg(stock_return_1d)*100 change_pct,avg(stock_return_5d)*100 five_day_pct,
        sum(trading_value)/nullif(sum(avg_trading_value_20d),0) trading_value_ratio,
        count(*) filter(where stock_return_1d>0)::int advancing,count(*)::int covered
      from daily group by naver_sector having count(*)>=3 and avg(stock_return_1d)>0
      order by avg(stock_return_1d) desc,naver_sector limit 10
    `, [selectedDate]);
    const stockResult = await client.query(`
      with membership_date as (select max(trade_date) trade_date from industry_universe_daily where trade_date<=$1::date),
      member as (select distinct on (u.ticker) u.ticker,u.naver_sector from industry_universe_daily u
        join membership_date d on d.trade_date=u.trade_date order by u.ticker,u.naver_sector)
      select f.ticker,m.name_kr,coalesce(member.naver_sector,m.naver_sector,'미분류') naver_sector,
        f.stock_return_1d*100 change_pct,f.stock_return_5d*100 five_day_pct,
        s.trading_value/nullif(f.avg_trading_value_20d,0) trading_value_ratio
      from stock_feature_daily f join stock_master m on m.ticker=f.ticker
      join stock_daily_snapshot s on s.ticker=f.ticker and s.trade_date=f.trade_date
      left join member on member.ticker=f.ticker
      where f.trade_date=$1::date and s.volume>0 and s.close_price>0
        and f.stock_return_1d>0 and f.stock_return_1d<=0.31
      order by f.stock_return_1d desc,s.trading_value desc,f.ticker limit 10
    `, [selectedDate]);
    const sectorNames = industryResult.rows.map((row) => String(row.naver_sector));
    const tickers = stockResult.rows.map((row) => String(row.ticker));
    const [industryNews, stockNews] = await Promise.all([
      sectorNames.length ? client.query(`select distinct on (i.naver_sector) i.naver_sector,t.title
        from economic_news_industry_impact i join economic_news_topic t on t.topic_id=i.topic_id
        where i.naver_sector=any($2::text[]) and t.topic_date between $1::date-interval '3 days' and $1::date
          and t.created_at<($1::date+interval '1 day') and i.first_seen_at<($1::date+interval '1 day')
        order by i.naver_sector,(i.relevance*i.confidence) desc,t.topic_date desc,t.topic_id desc`, [selectedDate, sectorNames]) : Promise.resolve({ rows: [] }),
      tickers.length ? client.query(`select distinct on (a.ticker) a.ticker,t.title
        from economic_news_stock_attention a join economic_news_topic t on t.topic_id=a.topic_id
        where a.ticker=any($2::text[]) and t.topic_date between $1::date-interval '3 days' and $1::date
          and t.created_at<($1::date+interval '1 day')
        order by a.ticker,a.relevance_score*a.impact_strength desc,t.topic_date desc,t.topic_id desc`, [selectedDate, tickers]) : Promise.resolve({ rows: [] }),
    ]);
    const sectorNewsMap = new Map(industryNews.rows.map((row) => [String(row.naver_sector), String(row.title)]));
    const stockNewsMap = new Map(stockNews.rows.map((row) => [String(row.ticker), String(row.title)]));
    const industries: Mover[] = industryResult.rows.map((row) => {
      const industry = String(row.naver_sector);
      return { kind: "industry", name: industry, ticker: null, industry,
        href: `/industry/${encodeURIComponent(industry)}`, changePct: Number(row.change_pct),
        fiveDayPct: numberOrNull(row.five_day_pct), tradingValueRatio: numberOrNull(row.trading_value_ratio),
        advancing: Number(row.advancing), covered: Number(row.covered), newsTitle: sectorNewsMap.get(industry) ?? null };
    });
    const stocks: Mover[] = stockResult.rows.map((row) => ({ kind: "stock", name: String(row.name_kr),
      ticker: String(row.ticker), industry: String(row.naver_sector), href: `/stocks/${encodeURIComponent(String(row.ticker))}`,
      changePct: Number(row.change_pct), fiveDayPct: numberOrNull(row.five_day_pct),
      tradingValueRatio: numberOrNull(row.trading_value_ratio), advancing: null, covered: null,
      newsTitle: stockNewsMap.get(String(row.ticker)) ?? null }));
    const table = await client.query(`select to_regclass('home_mover_explanation') as name`);
    if (table.rows[0]?.name) {
      const analyses = await client.query(`select entity_type,entity_key,status,lines,sources
        from home_mover_explanation where analysis_date=$1::date`, [selectedDate]);
      const byEntity = new Map(analyses.rows.map((row) => [`${row.entity_type}|${row.entity_key}`, row]));
      for (const item of [...industries, ...stocks]) {
        const saved = byEntity.get(`${item.kind}|${item.ticker ?? item.industry}`);
        if (!saved) continue;
        item.analysisStatus = String(saved.status);
        item.analysisLines = Array.isArray(saved.lines) ? saved.lines.map(String).slice(0, 5) : [];
        item.analysisSources = Array.isArray(saved.sources) ? saved.sources
          .filter((source: { url?: unknown; title?: unknown }) => typeof source.url === "string" && typeof source.title === "string")
          .map((source: { url: string; title: string; type?: string; publishedAt?: string }) => ({ title: source.title, url: source.url, type: source.type ?? "article", publishedAt: source.publishedAt ?? "" })).slice(0, 4) : [];
      }
    }
    const signalTable = await client.query(`select to_regclass('home_mover_model_signal') as name`);
    if (signalTable.rows[0]?.name) {
      const signalResult = await client.query(`select entity_type,entity_key,previous_date::text previous_date,
        model_version,model_type,covered,signals,prediction_recorded from home_mover_model_signal where analysis_date=$1::date`, [selectedDate]);
      const signalByEntity = new Map(signalResult.rows.map(row => [`${row.entity_type}|${row.entity_key}`, row]));
      for (const item of [...industries, ...stocks]) {
        const signal = signalByEntity.get(`${item.kind}|${item.ticker ?? item.industry}`);
        if (!signal) continue;
        item.modelSignal = { modelVersion: signal.model_version == null ? null : String(signal.model_version), modelType: signal.model_type == null ? null : String(signal.model_type),
          previousDate: String(signal.previous_date), covered: Number(signal.covered), predictionRecorded: Boolean(signal.prediction_recorded),
          signals: Array.isArray(signal.signals) ? signal.signals : [] };
      }
    }
    return { latestDate, selectedDate, searchOptions, industries, stocks };
  } finally {
    client.release();
  }
}
