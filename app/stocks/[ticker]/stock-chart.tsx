"use client";

import { useState } from "react";

type ChartPoint = {
  tradeDate: string | null; openPrice: number | null; highPrice: number | null; lowPrice: number | null;
  closePrice: number | null; volume: number | null; tradingValue: number | null; sharesOutstanding: number | null; changeRate: number | null;
};
type Timeframe = "daily" | "weekly" | "monthly";
type AggregatedPoint = { label: string; axisLabel: string; closePrice: number; ma5: number | null; ma20: number | null; ma60: number | null; ma120: number | null };
const TIMEFRAME_LABELS: Record<Timeframe, string> = { daily: "\uC77C\uBD09", weekly: "\uC8FC\uBD09", monthly: "\uC6D4\uBD09" };
const SERIES = [
  { key: "closePrice", label: "\uC885\uAC00", color: "#17211d", width: 2.8 },
  { key: "ma5", label: "MA 5", color: "#c4682e", width: 2 },
  { key: "ma20", label: "MA 20", color: "#197a61", width: 2 },
  { key: "ma60", label: "MA 60", color: "#3569b7", width: 2 },
  { key: "ma120", label: "MA 120", color: "#8a4bb8", width: 2 },
] as const;
function formatPrice(value: number | null) { return value === null || !Number.isFinite(value) ? "-" : `${Math.round(value).toLocaleString("ko-KR")}\uC6D0`; }
function getWeekKey(value: string) {
  const date = new Date(`${value}T00:00:00+09:00`); const day = date.getDay() || 7;
  date.setDate(date.getDate() + 4 - day); const yearStart = new Date(date.getFullYear(), 0, 1);
  const week = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getFullYear()}-W${String(week).padStart(2, "0")}`;
}
function addMovingAverages(points: Array<{ label: string; axisLabel: string; closePrice: number }>): AggregatedPoint[] {
  const windows = [5, 20, 60, 120] as const;
  return points.map((point, index) => {
    const averages = new Map<number, number | null>();
    for (const window of windows) {
      if (index + 1 < window) { averages.set(window, null); continue; }
      let total = 0; for (let cursor = index - window + 1; cursor <= index; cursor += 1) total += points[cursor].closePrice;
      averages.set(window, total / window);
    }
    return { ...point, ma5: averages.get(5) ?? null, ma20: averages.get(20) ?? null, ma60: averages.get(60) ?? null, ma120: averages.get(120) ?? null };
  });
}
function confirmedShareActionFactor(before: ChartPoint, after: ChartPoint) {
  if (!before.closePrice || !after.closePrice || !before.sharesOutstanding || !after.sharesOutstanding
    || before.closePrice <= 0 || after.closePrice <= 0 || before.sharesOutstanding <= 0 || after.sharesOutstanding <= 0
    || after.changeRate === null || !Number.isFinite(after.changeRate) || Math.abs(after.changeRate) > 0.32) return null;
  const priceRatio = after.closePrice / before.closePrice;
  const referenceFactor = priceRatio / (1 + after.changeRate);
  const shareFactor = before.sharesOutstanding / after.sharesOutstanding;
  const isExtreme = (value: number) => value >= 1.5 || value <= 1 / 1.5;
  if (!Number.isFinite(referenceFactor) || referenceFactor <= 0 || !isExtreme(referenceFactor) || !isExtreme(shareFactor)) return null;
  return Math.abs(Math.log(referenceFactor / shareFactor)) <= 0.16 ? shareFactor : null;
}
function aggregateHistory(history: ChartPoint[], timeframe: Timeframe): AggregatedPoint[] {
  const source = history.filter((row): row is ChartPoint & { tradeDate: string; closePrice: number } => Boolean(row.tradeDate) && typeof row.closePrice === "number" && Number.isFinite(row.closePrice));
  const basisFactors = source.map(() => 1);
  for (let eventIndex = source.length - 1; eventIndex > 0; eventIndex -= 1) {
    const before = source[eventIndex - 1], after = source[eventIndex];
    const factor = confirmedShareActionFactor(before, after);
    if (factor === null) continue;
    for (let priorIndex = 0; priorIndex < eventIndex; priorIndex += 1) basisFactors[priorIndex] *= factor;
  }
  const adjustedSource = source.map((row, index) => ({ ...row, closePrice: row.closePrice * basisFactors[index] }));
  if (timeframe === "daily") return addMovingAverages(adjustedSource.map((row) => ({ label: row.tradeDate, axisLabel: row.tradeDate, closePrice: row.closePrice })));
  const grouped = new Map<string, { closePrice: number; lastDate: string }>();
  for (const row of adjustedSource) {
    const key = timeframe === "weekly" ? getWeekKey(row.tradeDate) : row.tradeDate.slice(0, 7);
    grouped.set(key, { closePrice: row.closePrice, lastDate: row.tradeDate });
  }
  return addMovingAverages(Array.from(grouped.entries()).map(([key, value]) => ({
    label: timeframe === "weekly" ? `${key} (${value.lastDate})` : key,
    axisLabel: value.lastDate, closePrice: value.closePrice,
  })).sort((a, b) => a.axisLabel.localeCompare(b.axisLabel)));
}
function dateTicks(points: AggregatedPoint[], timeframe: Timeframe) {
  if (!points.length) return [] as Array<{ index: number; label: string }>;
  const indexes = new Set([0, points.length - 1]);
  let previous = "";
  points.forEach((point, index) => {
    const bucket = timeframe === "monthly" ? point.axisLabel.slice(0, 4) : point.axisLabel.slice(0, 7);
    if (bucket !== previous) { indexes.add(index); previous = bucket; }
  });
  const maxTicks = 7;
  const selected = [...indexes].sort((a, b) => a - b);
  const spaced = selected.length > maxTicks ? selected.filter((_, i) => i === 0 || i === selected.length - 1 || i % Math.ceil(selected.length / (maxTicks - 1)) === 0) : selected;
  return spaced.map((index) => ({ index, label: points[index].axisLabel }));
}
function linePath(points: AggregatedPoint[], key: keyof AggregatedPoint, x: (i: number) => number, y: (v: number) => number) {
  let started = false;
  return points.map((point, index) => {
    const value = point[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return "";
    const command = started ? "L" : "M"; started = true;
    return `${command}${x(index).toFixed(2)},${y(value).toFixed(2)}`;
  }).filter(Boolean).join(" ");
}

export function StockChart({ history }: { history: ChartPoint[] }) {
  const [timeframe, setTimeframe] = useState<Timeframe>("daily");
  const visibleHistory = history.slice(-120);
  const points = aggregateHistory(visibleHistory, timeframe);
  const hasAdjustedHistory = visibleHistory.some((point, index) => {
    if (index === 0) return false;
    return confirmedShareActionFactor(visibleHistory[index - 1], point) !== null;
  });
  const latest = points.at(-1) ?? null;
  const width = 1000, height = 390, left = 92, right = 28, top = 22, bottom = 48;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const allValues = points.flatMap((point) => SERIES.map((series) => point[series.key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value)));
  const dataMin = allValues.length ? Math.min(...allValues) : 0, dataMax = allValues.length ? Math.max(...allValues) : 1;
  const pad = (dataMax - dataMin) * 0.06 || Math.max(dataMax * 0.01, 1);
  const min = Math.max(0, dataMin - pad), max = dataMax + pad;
  const x = (index: number) => left + (index / Math.max(points.length - 1, 1)) * plotWidth;
  const y = (value: number) => top + ((max - value) / (max - min || 1)) * plotHeight;
  const priceTicks = Array.from({ length: 5 }, (_, index) => max - ((max - min) * index) / 4);
  const dateLabels = dateTicks(points, timeframe);

  return <section className="panel">
    <div className="panel-header chart-header"><div><p className="eyebrow">PRICE CHART</p><h2>{"\uC885\uAC00\uC640 \uC774\uB3D9\uD3C9\uADE0 \uAC00\uACA9"}</h2><small>{"\uC138\uB85C\uCD95\uC740 \uC885\uAC00 \uAE30\uC900\uC2E4\uC81C \uAC00\uACA9(\uC6D0)\uC744 \uD45C\uC2DC\uD569\uB2C8\uB2E4."}</small></div>
      <div className="chart-controls" role="tablist" aria-label="\uCC28\uD2B8 \uC8FC\uAE30">{(["daily", "weekly", "monthly"] as Timeframe[]).map((item) => <button className={`chart-control-button ${timeframe === item ? "active" : ""}`} key={item} onClick={() => setTimeframe(item)} type="button">{TIMEFRAME_LABELS[item]}</button>)}</div>
    </div>
    <div className="chart-summary-row stock-ma-summary">{SERIES.map((series) => <div className="chart-summary-card" key={series.key}><span style={{ color: series.color }}>{series.label}</span><strong>{formatPrice(latest ? latest[series.key] : null)}</strong><small>{latest?.label ?? "-"}</small></div>)}</div>
    {points.length ? <div className="trend-chart-wrap stock-chart-with-prices">
      <svg className="trend-chart stock-price-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="\uC885\uAC00\uC640 \uC774\uB3D9\uD3C9\uADE0 \uAC00\uACA9 \uCC28\uD2B8">
        <rect x="0" y="0" width={width} height={height} rx="18" fill="rgba(255,255,255,0.96)" />
        {priceTicks.map((tick) => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="#dde3d7" strokeDasharray="4 6" /><text x={left - 10} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#53645a">{Math.round(tick).toLocaleString("ko-KR")}</text></g>)}
        <text x="12" y="18" fontSize="11" fill="#53645a">{"\uAC00\uACA9 (\uC6D0)"}</text>
        {SERIES.map((series) => <path key={series.key} d={linePath(points, series.key, x, y)} fill="none" stroke={series.color} strokeWidth={series.width} strokeLinecap="round" strokeLinejoin="round"><title>{`${series.label}: ${formatPrice(latest ? latest[series.key] : null)}`}</title></path>)}
        {SERIES.map((series) => { const value = latest?.[series.key]; return typeof value === "number" ? <circle key={series.key} cx={x(points.length - 1)} cy={y(value)} r="3.5" fill={series.color}><title>{`${series.label}: ${formatPrice(value)}`}</title></circle> : null; })}
        {dateLabels.map((item) => <g key={`${item.index}-${item.label}`}><line x1={x(item.index)} x2={x(item.index)} y1={height - bottom} y2={height - bottom + 5} stroke="#8d9a91" /><text x={x(item.index)} y={height - 12} textAnchor={item.index === 0 ? "start" : item.index === points.length - 1 ? "end" : "middle"} fontSize="10" fill="#647066">{item.label}</text></g>)}
      </svg>
      <div className="legend-row">{SERIES.map((series) => <span className="legend-item" key={series.key}><span className="legend-swatch" style={{ background: series.color }} /><span>{series.label}</span></span>)}</div>
      <p className="chart-caption">{"\uCD5C\uADFC 120\uAC70\uB798\uC77C \uC885\uAC00\uC640 \uC774\uB3D9\uD3C9\uADE0\uC785\uB2C8\uB2E4. \uC2E4\uC81C \uAC70\uB798\uB7C9\uC774 \uC788\uB294 \uC77C\uC790\uB9CC \uD3EC\uD568\uD558\uACE0, \uD655\uC778\uB41C \uBD84\uD560\u00B7\uBCD1\uD569\uC740 \uD604\uC7AC \uC8FC\uC2DD \uAE30\uC900\uC73C\uB85C \uD658\uC0B0\uD569\uB2C8\uB2E4. \uC704 \uC694\uC57D\uC740 \uC2E4\uC81C \uC6D0\uD654 \uAC00\uACA9\uC785\uB2C8\uB2E4."}{hasAdjustedHistory ? <><br />{"\uC774 \uC885\uBAA9\uC740 \uBC1C\uD589\uC8FC\uC2DD\uC218\uC640 \uAC70\uB798\uC18C \uB4F1\uB77D\uB960\uB85C \uBD84\uD560\u00B7\uBCD1\uD569 \uD658\uC0B0\uC744 \uD655\uC778\uD588\uC2B5\uB2C8\uB2E4."}</> : null}</p>
    </div> : <div className="table-empty">{"\uC800\uC7A5\uB41C \uC2DC\uC138 \uC774\uB825\uC774 \uC5C6\uC2B5\uB2C8\uB2E4."}</div>}
  </section>;
}
