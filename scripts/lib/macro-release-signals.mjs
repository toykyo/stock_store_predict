// Separate countries, units, and release stages: revisions are distinct events.
export const RELEASE_INDICATORS = [
  ['USD', 'US', 'us_cpi_yoy', 'CPI y/y'],
  ['USD', 'US', 'us_cpi_mom', 'CPI m/m'],
  ['USD', 'US', 'us_core_cpi_yoy', 'Core CPI y/y'],
  ['USD', 'US', 'us_core_cpi_mom', 'Core CPI m/m'],
  ['USD', 'US', 'us_ppi_mom', 'PPI m/m'],
  ['USD', 'US', 'us_core_ppi_mom', 'Core PPI m/m'],
  ['USD', 'US', 'us_core_pce_mom', 'Core PCE Price Index m/m'],
  ['USD', 'US', 'us_unemployment_rate', 'Unemployment Rate'],
  ['USD', 'US', 'us_nonfarm_payrolls', 'Non-Farm Employment Change'],
  ['USD', 'US', 'us_adp_employment', 'ADP Non-Farm Employment Change'],
  ['USD', 'US', 'us_initial_claims', 'Unemployment Claims'],
  ['USD', 'US', 'us_wages_mom', 'Average Hourly Earnings m/m'],
  ['USD', 'US', 'us_fed_funds_rate', 'Federal Funds Rate'],
  ['USD', 'US', 'us_ism_manufacturing', 'ISM Manufacturing PMI'],
  ['USD', 'US', 'us_ism_services', 'ISM Services PMI'],
  ['USD', 'US', 'us_retail_sales_mom', 'Retail Sales m/m'],
  ['USD', 'US', 'us_core_retail_sales_mom', 'Core Retail Sales m/m'],
  ['USD', 'US', 'us_industrial_production_mom', 'Industrial Production m/m'],
  ['USD', 'US', 'us_consumer_sentiment_prelim', 'Prelim UoM Consumer Sentiment'],
  ['USD', 'US', 'us_consumer_sentiment_revised', 'Revised UoM Consumer Sentiment'],
  ['USD', 'US', 'us_gdp_advance_qoq', 'Advance GDP q/q'],
  ['USD', 'US', 'us_gdp_prelim_qoq', 'Prelim GDP q/q'],
  ['USD', 'US', 'us_gdp_final_qoq', 'Final GDP q/q'],
  ['CNY', 'CN', 'china_cpi_yoy', 'CPI y/y'],
  ['CNY', 'CN', 'china_ppi_yoy', 'PPI y/y'],
  ['CNY', 'CN', 'china_pmi_manufacturing', 'Manufacturing PMI'],
  ['CNY', 'CN', 'china_pmi_non_manufacturing', 'Non-Manufacturing PMI'],
  ['CNY', 'CN', 'china_private_manufacturing_pmi', 'RatingDog Manufacturing PMI', 'Caixin Manufacturing PMI'],
  ['CNY', 'CN', 'china_private_services_pmi', 'RatingDog Services PMI', 'Caixin Services PMI'],
  ['CNY', 'CN', 'china_industrial_production_yoy', 'Industrial Production y/y'],
  ['CNY', 'CN', 'china_retail_sales_yoy', 'Retail Sales y/y'],
  ['CNY', 'CN', 'china_m2_yoy', 'M2 Money Supply y/y'],
  ['CNY', 'CN', 'china_gdp_yoy', 'GDP q/y'],
  // Euro-area releases; Japanese events are excluded by model input policy.
  ['EUR', 'EU', 'euro_ecb_rate', 'Main Refinancing Rate'],
  ['EUR', 'EU', 'euro_cpi_yoy', 'CPI Flash Estimate y/y'],
  ['EUR', 'EU', 'euro_core_cpi_yoy', 'Core CPI Flash Estimate y/y'],
  ['EUR', 'EU', 'euro_gdp_qoq', 'Flash GDP q/q'],
  ['EUR', 'EU', 'euro_manufacturing_pmi', 'Flash Manufacturing PMI'],
].map(([currency, country, key, ...names]) => ({currency, country, key, names}));

export function matchRelease(currency, name) {
  return RELEASE_INDICATORS.find((d) => d.currency === currency && d.names.includes(name)) ?? null;
}

export function releaseNumber(value) {
  const text = String(value ?? '').trim().replaceAll(',', '');
  if (!text || text === '-' || /^n\/?a$/i.test(text)) return null;
  const m = text.match(/^([+-]?\d+(?:\.\d+)?)([KMBT])?%?$/i);
  if (!m) return null;
  return Number(m[1]) * ({K: 1e3, M: 1e6, B: 1e9, T: 1e12}[m[2]?.toUpperCase()] ?? 1);
}

export function releaseOutcome(actual, forecast) {
  if (actual === null || forecast === null) return null;
  return actual > forecast ? 'above' : actual < forecast ? 'below' : 'in_line';
}

export function utcRelease(date, time, timezone = 'UTC') {
  if (timezone !== 'UTC' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const iso = `${date}T${time}:00.000Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && new Date(ms).toISOString() === iso ? iso : null;
}

// End-of-day forecasts use the 15:30 KST close, not the batch's wall-clock time.
export const closeCutoff = (date) => Date.parse(`${date}T06:30:00Z`);
export function lowerBound(values, value) {
  let lo = 0, hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (values[mid] < value) lo = mid + 1; else hi = mid;
  }
  return lo;
}

export function buildReleaseDays(dates, observations) {
  const cutoffs = dates.map(closeCutoff);
  const enabledKeys = new Set(RELEASE_INDICATORS.map(({ key }) => key));
  const pending = observations.filter((o) => enabledKeys.has(o.indicator_key)).map((o) => ({...o, releasedMs: Date.parse(o.released_at), availableMs: Date.parse(o.available_at)}))
    .sort((a, b) => a.availableMs - b.availableMs || Number(a.observation_id) - Number(b.observation_id));
  const current = new Map();
  let cursor = 0;
  return dates.map((date, index) => {
    while (cursor < pending.length && pending[cursor].availableMs <= cutoffs[index]) {
      const o = pending[cursor++];
      if (o.releasedMs > cutoffs[index]) continue;
      const existing = current.get(o.indicator_key);
      if (!existing || o.releasedMs >= existing.releasedMs) current.set(o.indicator_key, o);
    }
    const signals = {};
    for (const [key, o] of current) {
      const age = index - lowerBound(cutoffs, o.releasedMs);
      if (age < 0 || age > 20) continue;
      signals[key] = {
        observationId: o.observation_id, releasedAt: o.released_at, availableAt: o.available_at,
        actual: o.actual_value, forecast: o.forecast_value,
        surprise: o.surprise_value, outcome: o.outcome_class,
        ageTradingDays: age, ageHours: (cutoffs[index] - o.releasedMs) / 3600000,
      };
    }
    return {trade_date: date, cutoff_at: new Date(cutoffs[index]).toISOString(), signals};
  });
}

export const TIME_PROFILES = {
  immediate: (age) => age === 0 ? 1 : 0,
  short: (age) => age <= 2 ? 1 : 0,
  delayed: (age) => age >= 3 && age <= 5 ? 1 : 0,
  persistent: (age) => age <= 20 ? 1 : 0,
  decay5: (age) => age <= 20 ? 2 ** (-age / 5) : 0,
};
