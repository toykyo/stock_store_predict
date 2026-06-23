"use client";

import { useState } from "react";

type ChartPoint = {
  tradeDate: string | null;
  openPrice: number | null;
  highPrice: number | null;
  lowPrice: number | null;
  closePrice: number | null;
  volume: number | null;
  tradingValue: number | null;
};

type Timeframe = "daily" | "weekly" | "monthly";

type AggregatedPoint = {
  label: string;
  axisLabel: string;
  closePrice: number;
  ma5: number | null;
  ma20: number | null;
  ma60: number | null;
  ma120: number | null;
};

const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  daily: "일",
  weekly: "주",
  monthly: "월",
};

const SERIES = [
  { key: "closePrice", label: "종가", color: "#17211d" },
  { key: "ma5", label: "MA 5", color: "#c4682e" },
  { key: "ma20", label: "MA 20", color: "#197a61" },
  { key: "ma60", label: "MA 60", color: "#3569b7" },
  { key: "ma120", label: "MA 120", color: "#8a4bb8" },
] as const;

function formatPrice(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }

  return Math.round(value).toLocaleString("ko-KR");
}

function getWeekKey(value: string) {
  const date = new Date(`${value}T00:00:00+09:00`);
  const day = date.getDay() || 7;
  date.setDate(date.getDate() + 4 - day);
  const yearStart = new Date(date.getFullYear(), 0, 1);
  const week = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getFullYear()}-W${String(week).padStart(2, "0")}`;
}

function getMonthKey(value: string) {
  return value.slice(0, 7);
}

function buildAxisLabels(points: AggregatedPoint[], timeframe: Timeframe) {
  const labelIndexes = new Set<number>();

  if (points.length === 0) {
    return [] as Array<{ index: number; label: string }>;
  }

  labelIndexes.add(0);
  labelIndexes.add(points.length - 1);

  if (timeframe === "daily") {
    let previousMonth: string | null = null;
    points.forEach((point, index) => {
      const monthKey = point.label.slice(0, 7);
      if (monthKey !== previousMonth) {
        labelIndexes.add(index);
        previousMonth = monthKey;
      }
    });
  } else if (timeframe === "weekly") {
    let previousMonth: string | null = null;
    points.forEach((point, index) => {
      const match = point.label.match(/\((\d{4}-\d{2}-\d{2})\)$/);
      const monthKey = match ? match[1].slice(0, 7) : point.label.slice(0, 7);
      if (monthKey !== previousMonth) {
        labelIndexes.add(index);
        previousMonth = monthKey;
      }
    });
  } else {
    points.forEach((point, index) => {
      if (point.label.endsWith("-01")) {
        labelIndexes.add(index);
      }
    });
  }

  return Array.from(labelIndexes)
    .sort((left, right) => left - right)
    .map((index) => ({
      index,
      label: points[index].axisLabel,
    }));
}

function aggregateHistory(history: ChartPoint[], timeframe: Timeframe): AggregatedPoint[] {
  const source = history.filter(
    (row): row is ChartPoint & { tradeDate: string; closePrice: number; openPrice: number | null; highPrice: number | null; lowPrice: number | null } =>
      Boolean(row.tradeDate) && Number.isFinite(row.closePrice),
  );

  if (timeframe === "daily") {
    return addMovingAverages(
      source.map((row) => ({
        label: row.tradeDate,
        axisLabel: row.tradeDate,
        closePrice: Number(row.closePrice),
      })),
    );
  }

  const grouped = new Map<string, { closePrice: number; lastDate: string }>();

  for (const row of source) {
    const key = timeframe === "weekly" ? getWeekKey(row.tradeDate) : getMonthKey(row.tradeDate);
    grouped.set(key, {
      closePrice: Number(row.closePrice),
      lastDate: row.tradeDate,
    });
  }

  return addMovingAverages(
    Array.from(grouped.entries())
      .map(([key, value]) => ({
        label: timeframe === "weekly" ? `${key} (${value.lastDate})` : key,
        axisLabel: timeframe === "weekly" ? value.lastDate : `${key}-01`,
        closePrice: value.closePrice,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
  );
}

function addMovingAverages(points: Array<{ label: string; axisLabel: string; closePrice: number }>): AggregatedPoint[] {
  const windows = [5, 20, 60, 120] as const;

  return points.map((point, index) => {
    const sums = new Map<number, number | null>();

    for (const window of windows) {
      if (index + 1 < window) {
        sums.set(window, null);
        continue;
      }

      let total = 0;
      for (let cursor = index - window + 1; cursor <= index; cursor += 1) {
        total += points[cursor].closePrice;
      }
      sums.set(window, total / window);
    }

    return {
      label: point.label,
      axisLabel: point.axisLabel,
      closePrice: point.closePrice,
      ma5: sums.get(5) ?? null,
      ma20: sums.get(20) ?? null,
      ma60: sums.get(60) ?? null,
      ma120: sums.get(120) ?? null,
    };
  });
}

function buildLine(points: AggregatedPoint[], key: keyof AggregatedPoint, width: number, height: number, top: number, bottom: number) {
  const values = points
    .map((point) => point[key])
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  if (values.length < 2) {
    return "";
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const usableHeight = height - top - bottom;
  const safeRange = max - min || Math.max(max * 0.02, 1);

  return points
    .map((point, index) => {
      const value = point[key];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return "";
      }

      const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
      const y = top + ((max - value) / safeRange) * usableHeight;
      return `${index === 0 || !points[index - 1][key] ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .filter(Boolean)
    .join(" ");
}

export function StockChart({ history }: { history: ChartPoint[] }) {
  const [timeframe, setTimeframe] = useState<Timeframe>("daily");
  const points = aggregateHistory(history, timeframe);
  const visiblePoints = points.slice(-180);
  const latest = visiblePoints.at(-1) ?? null;
  const axisLabels = buildAxisLabels(visiblePoints, timeframe);
  const width = 960;
  const height = 360;
  const top = 18;
  const bottom = 30;

  return (
    <section className="panel">
      <div className="panel-header chart-header">
        <div>
          <p className="eyebrow">Price chart</p>
          <h2>종가와 이동평균선</h2>
        </div>
        <div className="chart-controls" role="tablist" aria-label="차트 주기">
          {(["daily", "weekly", "monthly"] as Timeframe[]).map((item) => (
            <button
              className={`chart-control-button ${timeframe === item ? "active" : ""}`}
              key={item}
              onClick={() => setTimeframe(item)}
              type="button"
            >
              {TIMEFRAME_LABELS[item]}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-summary-row">
        <div className="chart-summary-card">
          <span>Latest</span>
          <strong>{formatPrice(latest?.closePrice ?? null)}</strong>
          <small>{latest?.label ?? "-"}</small>
        </div>
        <div className="chart-summary-card">
          <span>MA 5 / 20</span>
          <strong>
            {formatPrice(latest?.ma5 ?? null)} / {formatPrice(latest?.ma20 ?? null)}
          </strong>
          <small>{TIMEFRAME_LABELS[timeframe]} 기준</small>
        </div>
        <div className="chart-summary-card">
          <span>MA 60 / 120</span>
          <strong>
            {formatPrice(latest?.ma60 ?? null)} / {formatPrice(latest?.ma120 ?? null)}
          </strong>
          <small>{visiblePoints.length.toLocaleString("ko-KR")}개 구간 표시</small>
        </div>
      </div>

      <div className="trend-chart-wrap">
        <svg className="trend-chart stock-price-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="종가와 이동평균선 차트">
          <rect x="0" y="0" width={width} height={height} rx="18" fill="rgba(255,255,255,0.96)" />
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <line
              key={ratio}
              x1="0"
              x2={width}
              y1={(top + (height - top - bottom) * ratio).toFixed(2)}
              y2={(top + (height - top - bottom) * ratio).toFixed(2)}
              stroke="#dde3d7"
              strokeDasharray="4 6"
            />
          ))}
          {SERIES.map((series) => (
            <path
              key={series.key}
              d={buildLine(visiblePoints, series.key, width, height, top, bottom)}
              fill="none"
              stroke={series.color}
              strokeWidth={series.key === "closePrice" ? 2.8 : 2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {axisLabels.map((item) => {
            const x = visiblePoints.length === 1 ? width / 2 : (item.index / (visiblePoints.length - 1)) * width;
            return (
              <text
                key={`${item.index}-${item.label}`}
                x={x}
                y={height - 10}
                textAnchor={item.index === 0 ? "start" : item.index === visiblePoints.length - 1 ? "end" : "middle"}
                fontSize="8"
                fill="#647066"
              >
                {item.label}
              </text>
            );
          })}
        </svg>

        <div className="legend-row">
          {SERIES.map((series) => (
            <span className="legend-item" key={series.key}>
              <span className="legend-swatch" style={{ background: series.color }} />
              <span>{series.label}</span>
            </span>
          ))}
        </div>
        <p className="chart-caption">
          일봉 원데이터를 기준으로 주봉/월봉은 상세 페이지에서 집계합니다. 각 주기별로 5, 20, 60, 120 이동평균선을 동시에 비교할 수 있습니다.
        </p>
      </div>
    </section>
  );
}
