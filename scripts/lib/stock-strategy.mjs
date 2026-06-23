function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return null;
  }

  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
}

export function classifyStockStrategy(row) {
  const stockReturn1d = toFiniteNumber(row.stock_return_1d);
  const stockReturn5d = toFiniteNumber(row.stock_return_5d);
  const stockReturn20d = toFiniteNumber(row.stock_return_20d);
  const priceVsMa20 = toFiniteNumber(row.price_vs_ma20);
  const priceVsMa60 = toFiniteNumber(row.price_vs_ma60);
  const relativeStrength20d = toFiniteNumber(row.relative_strength_vs_sector_20d);
  const relativeVolume5d = toFiniteNumber(row.relative_volume_5d);
  const relativeVolume20d = toFiniteNumber(row.relative_volume_20d);
  const foreign1d = toFiniteNumber(row.investor_net_buy_foreign_ratio_1d);
  const inst1d = toFiniteNumber(row.investor_net_buy_inst_ratio_1d);
  const programNetBuy1d = toFiniteNumber(row.program_net_buy_ratio_1d);
  const programTrade1d = toFiniteNumber(row.program_trade_ratio_1d);
  const themeProfit10d = toFiniteNumber(row.top_theme_profit_rate_10d);
  const isOrderContractDisclosureDay = Number(row.is_order_contract_disclosure_day ?? 0) === 1;

  const trendSignals = [];
  const reboundSignals = [];
  const reboundConfirmationSignals = [];

  if (stockReturn20d !== null && stockReturn20d >= 0.03) {
    trendSignals.push(`20D ${formatPercent(stockReturn20d)}`);
  }
  if (stockReturn5d !== null && stockReturn5d >= 0.02) {
    trendSignals.push(`5D ${formatPercent(stockReturn5d)}`);
  }
  if (priceVsMa20 !== null && priceVsMa20 >= -0.02) {
    trendSignals.push(`MA20 ${formatPercent(priceVsMa20)}`);
  }
  if (priceVsMa60 !== null && priceVsMa60 >= -0.03) {
    trendSignals.push(`MA60 ${formatPercent(priceVsMa60)}`);
  }
  if (relativeStrength20d !== null && relativeStrength20d >= 0.02) {
    trendSignals.push(`RS20 ${formatPercent(relativeStrength20d)}`);
  }
  if (foreign1d !== null && foreign1d > 0) {
    trendSignals.push(`foreign ${formatPercent(foreign1d)}`);
  }
  if (inst1d !== null && inst1d > 0) {
    trendSignals.push(`inst ${formatPercent(inst1d)}`);
  }
  if (programNetBuy1d !== null && programNetBuy1d > 0) {
    trendSignals.push(`program ${formatPercent(programNetBuy1d)}`);
  }
  if (programTrade1d !== null && programTrade1d >= 0.12) {
    trendSignals.push(`program-trade ${formatPercent(programTrade1d)}`);
  }
  if (themeProfit10d !== null && themeProfit10d >= 0.05) {
    trendSignals.push(`theme ${formatPercent(themeProfit10d)}`);
  }

  if (stockReturn20d !== null && stockReturn20d <= -0.12) {
    reboundSignals.push(`20D ${formatPercent(stockReturn20d)}`);
  }
  if (stockReturn5d !== null && stockReturn5d <= -0.06) {
    reboundSignals.push(`5D ${formatPercent(stockReturn5d)}`);
  }
  if (priceVsMa20 !== null && priceVsMa20 <= -0.06) {
    reboundSignals.push(`MA20 ${formatPercent(priceVsMa20)}`);
  }
  if (priceVsMa60 !== null && priceVsMa60 <= -0.10) {
    reboundSignals.push(`MA60 ${formatPercent(priceVsMa60)}`);
  }
  if (stockReturn1d !== null && stockReturn1d > 0) {
    reboundSignals.push(`1D rebound ${formatPercent(stockReturn1d)}`);
  }
  if (relativeVolume5d !== null && relativeVolume5d >= 1.05) {
    reboundSignals.push(`RV5 ${relativeVolume5d.toFixed(2)}x`);
    if (relativeVolume5d >= 1.1) {
      reboundConfirmationSignals.push(`RV5 ${relativeVolume5d.toFixed(2)}x`);
    }
  }
  if (relativeVolume20d !== null && relativeVolume20d >= 1.05) {
    reboundSignals.push(`RV20 ${relativeVolume20d.toFixed(2)}x`);
  }
  if (foreign1d !== null && foreign1d > 0) {
    reboundSignals.push(`foreign ${formatPercent(foreign1d)}`);
    reboundConfirmationSignals.push(`foreign ${formatPercent(foreign1d)}`);
  }
  if (inst1d !== null && inst1d > 0) {
    reboundSignals.push(`inst ${formatPercent(inst1d)}`);
    reboundConfirmationSignals.push(`inst ${formatPercent(inst1d)}`);
  }
  if (programNetBuy1d !== null && programNetBuy1d > 0) {
    reboundSignals.push(`program ${formatPercent(programNetBuy1d)}`);
    reboundConfirmationSignals.push(`program ${formatPercent(programNetBuy1d)}`);
  }
  if (isOrderContractDisclosureDay) {
    reboundSignals.push("order disclosure");
  }
  if (themeProfit10d !== null && themeProfit10d >= 0.05) {
    reboundSignals.push(`theme ${formatPercent(themeProfit10d)}`);
  }

  const isTrend =
    (stockReturn20d !== null && stockReturn20d >= 0.01) &&
    (priceVsMa20 !== null && priceVsMa20 >= -0.03) &&
    (relativeStrength20d !== null && relativeStrength20d >= 0) &&
    trendSignals.length >= 3;

  const isRebound =
    (stockReturn20d !== null && stockReturn20d <= -0.10) &&
    (priceVsMa20 !== null && priceVsMa20 <= -0.05) &&
    reboundSignals.length >= 4;

  const reboundGuardrailFailures = [];

  if (stockReturn20d !== null && stockReturn20d < -0.35) {
    reboundGuardrailFailures.push(`20D too weak ${formatPercent(stockReturn20d)}`);
  }
  if (stockReturn5d !== null && stockReturn5d < -0.20) {
    reboundGuardrailFailures.push(`5D too weak ${formatPercent(stockReturn5d)}`);
  }
  if (priceVsMa20 !== null && priceVsMa20 < -0.25) {
    reboundGuardrailFailures.push(`MA20 gap ${formatPercent(priceVsMa20)}`);
  }
  if (priceVsMa60 !== null && priceVsMa60 < -0.40) {
    reboundGuardrailFailures.push(`MA60 gap ${formatPercent(priceVsMa60)}`);
  }
  if (reboundConfirmationSignals.length === 0) {
    reboundGuardrailFailures.push("no turnover or flow confirmation");
  }

  if (isTrend) {
    return {
      strategyType: "trend",
      strategyReason: `Trend: ${trendSignals.slice(0, 4).join(", ")}`,
      scoreAdjustment: 0,
    };
  }

  if (isRebound) {
    if (reboundGuardrailFailures.length > 0) {
      return {
        strategyType: "neutral",
        strategyReason: `Neutral: rebound guardrail fail - ${reboundGuardrailFailures.slice(0, 3).join(", ")}`,
        scoreAdjustment: -0.12,
      };
    }

    return {
      strategyType: "rebound",
      strategyReason: `Rebound: ${reboundSignals.slice(0, 5).join(", ")}`,
      scoreAdjustment: 0,
    };
  }

  return {
    strategyType: "neutral",
    strategyReason: "Neutral: mixed trend/rebound signals",
    scoreAdjustment: 0,
  };
}

export function groupRankedRowsByStrategy(rows) {
  const counters = new Map();

  return rows.map((row) => {
    const key = row.strategy_type ?? "neutral";
    const current = (counters.get(key) ?? 0) + 1;
    counters.set(key, current);
    return {
      ...row,
      strategy_rank: current,
    };
  });
}
