// Daily inputs may be reused briefly when their source misses a release.
// A missing value older than these limits remains missing.
export const FEATURE_FALLBACK_LIMITS = Object.freeze({
  short_sale_trade_weight_1d: { sessions: 1, calendarDays: 4 },
  program_net_buy_ratio_1d: { sessions: 1, calendarDays: 4 },
  program_trade_ratio_1d: { sessions: 1, calendarDays: 4 },
  theme_count_10d: { sessions: 2, calendarDays: 7 },
  top_theme_profit_rate_10d: { sessions: 2, calendarDays: 7 },
});

const finite = value => value !== null && value !== undefined && value !== ''
  && Number.isFinite(Number(value));
const dateText = value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
const ageDays = (later, earlier) => (Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86400000;

export function fillBoundedFeatureGaps(rows) {
  const ordered = [...rows].sort((left, right) =>
    String(left.ticker).localeCompare(String(right.ticker))
      || dateText(left.trade_date).localeCompare(dateText(right.trade_date)));
  const stateByTicker = new Map();
  const filled = [];
  for (const row of ordered) {
    const ticker = String(row.ticker);
    if (!stateByTicker.has(ticker)) stateByTicker.set(ticker, { index: 0, values: new Map() });
    const state = stateByTicker.get(ticker);
    const date = dateText(row.trade_date);
    state.index++;
    for (const [feature, limit] of Object.entries(FEATURE_FALLBACK_LIMITS)) {
      if (finite(row[feature])) {
        state.values.set(feature, { value: row[feature], date, index: state.index });
        continue;
      }
      const prior = state.values.get(feature);
      if (!prior) continue;
      const days = ageDays(date, prior.date);
      if (state.index - prior.index > limit.sessions || days < 0 || days > limit.calendarDays) continue;
      row[feature] = prior.value;
      filled.push({ ticker, tradeDate: date, feature, sourceDate: prior.date });
    }
  }
  return filled;
}
