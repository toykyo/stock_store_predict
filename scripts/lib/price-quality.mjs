// Conservative raw-price quality policy, not a universal exchange price-limit rule.
// Apply the same exclusion to baseline and candidate; never replace a bad return with zero.
export const PRICE_JUMP_THRESHOLD = 0.31;
export function forwardPriceWindow(prices, start, horizon) {
  if (!Number.isInteger(start) || start < 0 || !Number.isInteger(horizon) || horizon < 1) {
    throw new Error('Expected a nonnegative start and a positive integer horizon');
  }
  if (start + horizon >= prices.length) return {value: null, reason: 'incomplete_forward_window'};
  for (let i = start; i <= start + horizon; i++) {
    if (!Number.isFinite(prices[i]) || prices[i] <= 0) return {value: null, reason: 'missing_or_invalid_price', index: i};
  }
  for (let i = start + 1; i <= start + horizon; i++) {
    const change = prices[i] / prices[i - 1] - 1;
    if (Math.abs(change) > PRICE_JUMP_THRESHOLD + 1e-12) {
      return {value: null, reason: 'abnormal_price_jump', index: i,
        previousPrice: prices[i - 1], price: prices[i], change};
    }
  }
  return {value: prices[start + horizon] / prices[start] - 1, reason: null};
}
