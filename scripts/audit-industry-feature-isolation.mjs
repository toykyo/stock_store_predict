import pg from "pg";
import { requireEnv } from "./lib/env.mjs";

const pool = new pg.Pool({ connectionString: requireEnv("DATABASE_URL"), max: 1 });
try {
  const models = await pool.query(`
    select model_version, model_type, metadata->>'ticker' ticker,
      metadata->>'naverSector' sector,
      coalesce((metadata->>'usableTrainingRowCount')::int, 0) training_rows,
      coalesce((metadata->>'selectedFeatureCount')::int, 0) feature_count,
      metadata->'featureNames' features
    from model_registry
    where status='active'
      and metadata->>'selectionMode'='industry_selected_stock'
      and metadata->>'naverSector' in ('화학','반도체와반도체장비')
    order by sector,ticker,model_type
  `);
  const grouped = new Map();
  for (const model of models.rows) {
    const key = model.sector;
    const current = grouped.get(key) ?? { sector: key, models: 0, tickers: new Set(), minRows: Infinity, maxRows: 0, minFeatures: Infinity, maxFeatures: 0, leakage: 0, oilFeatures: new Set(), semiFeatures: new Set() };
    current.models += 1;
    current.tickers.add(model.ticker);
    current.minRows = Math.min(current.minRows, model.training_rows);
    current.maxRows = Math.max(current.maxRows, model.training_rows);
    const features = Array.isArray(model.features) ? model.features : [];
    current.minFeatures = Math.min(current.minFeatures, features.length);
    current.maxFeatures = Math.max(current.maxFeatures, features.length);
    const semi = features.filter((name) => /^(semiconductor_|subgroup_|model_business_semiconductor_|peer_semiconductor_)/.test(name) || ["model_industry_semiconductor", "trait_semiconductor_flag", "sox_return_1d", "nasdaq_return_1d"].includes(name));
    const oil = features.filter((name) => ["wti_return_5d", "brent_return_5d"].includes(name));
    semi.forEach((name) => current.semiFeatures.add(name));
    oil.forEach((name) => current.oilFeatures.add(name));
    if ((key === "화학" && semi.length) || (key === "반도체와반도체장비" && oil.length)) current.leakage += 1;
    grouped.set(key, current);
  }
  console.log("MODEL_AUDIT", JSON.stringify([...grouped.values()].map((x) => ({ ...x, tickers: x.tickers.size, minRows: Number.isFinite(x.minRows) ? x.minRows : 0, minFeatures: Number.isFinite(x.minFeatures) ? x.minFeatures : 0, semiFeatures: [...x.semiFeatures], oilFeatures: [...x.oilFeatures] }))));
  const forecasts = await pool.query(`
    select m.metadata->>'naverSector' sector, max(p.prediction_date)::text prediction_date,
      count(*) filter (where p.prediction_date=(select max(prediction_date) from individual_stock_model_prediction_daily)) latest_rows,
      count(distinct p.ticker) filter (where p.prediction_date=(select max(prediction_date) from individual_stock_model_prediction_daily)) latest_tickers,
      count(distinct (p.ticker,p.horizon_days)) filter (where p.prediction_date=(select max(prediction_date) from individual_stock_model_prediction_daily)) latest_horizons
    from individual_stock_model_prediction_daily p
    join model_registry m on m.model_version=p.model_version
    where m.status='active' and m.metadata->>'selectionMode'='industry_selected_stock'
      and m.metadata->>'naverSector' in ('화학','반도체와반도체장비')
    group by 1 order by 1
  `);
  console.log("PREDICTION_AUDIT", JSON.stringify(forecasts.rows));
} finally {
  await pool.end();
}
