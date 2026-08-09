"use client";

import { useMemo, useState } from "react";

import type { MacroTrendPoint } from "../../monitoring/shared";

type Timeframe = "daily" | "weekly" | "monthly";
type SeriesKey = "usdkrwClose" | "wtiClose" | "brentClose" | "kospiClose" | "kosdaqClose";

type ChartRecord = {
  label: string;
  axisLabel: string;
  usdkrwClose: number | null;
  wtiClose: number | null;
  brentClose: number | null;
  kospiClose: number | null;
  kosdaqClose: number | null;
};

const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  daily: "일",
  weekly: "주",
  monthly: "월",
};

const SERIES_META: Record<SeriesKey, { label: string; color: string }> = {
  usdkrwClose: { label: "USD/KRW", color: "#1d5444" },
  wtiClose: { label: "WTI", color: "#c4682e" },
  brentClose: { label: "Brent", color: "#3569b7" },
  kospiClose: { label: "KOSPI", color: "#17211d" },
  kosdaqClose: { label: "KOSDAQ", color: "#8a4bb8" },
};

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

function aggregateHistory(history: MacroTrendPoint[], timeframe: Timeframe): ChartRecord[] {
  if (timeframe === "daily") {
    return history.map((row) => ({
      label: row.tradeDate,
      axisLabel: row.tradeDate,
      usdkrwClose: row.usdkrwClose,
      wtiClose: row.wtiClose,
      brentClose: row.brentClose,
      kospiClose: row.kospiClose,
      kosdaqClose: row.kosdaqClose,
    }));
  }

  const grouped = new Map<string, ChartRecord>();

  for (const row of history) {
    const key = timeframe === "weekly" ? getWeekKey(row.tradeDate) : getMonthKey(row.tradeDate);
    grouped.set(key, {
      label: timeframe === "weekly" ? `${key} (${row.tradeDate})` : key,
      axisLabel: timeframe === "weekly" ? row.tradeDate : `${key}-01`,
      usdkrwClose: row.usdkrwClose,
      wtiClose: row.wtiClose,
      brentClose: row.brentClose,
      kospiClose: row.kospiClose,
      kosdaqClose: row.kosdaqClose,
    });
  }

  return Array.from(grouped.values()).sort((left, right) => left.label.localeCompare(right.label));
}

function buildAxisLabels(points: ChartRecord[]) {
  const labels = new Set<number>();
  if (points.length === 0) {
    return [] as Array<{ index: number; label: string }>;
  }

  labels.add(0);
  labels.add(points.length - 1);

  let previousMonth: string | null = null;
  points.forEach((point, index) => {
    const monthKey = point.axisLabel.slice(0, 7);
    if (monthKey !== previousMonth) {
      labels.add(index);
      previousMonth = monthKey;
    }
  });

  return Array.from(labels)
    .sort((left, right) => left - right)
    .map((index) => ({ index, label: points[index].axisLabel }));
}

function normalizeSeries(points: ChartRecord[], key: SeriesKey) {
  let base: number | null = null;

  return points.map((point) => {
    const value = point[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return null;
    }

    if (base === null) {
      base = value;
    }

    if (!base || base === 0) {
      return null;
    }

    return (value / base) * 100;
  });
}

function buildLine(values: Array<number | null>, width: number, height: number, top: number, bottom: number) {
  const numericValues = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (numericValues.length < 2) {
    return "";
  }

  const min = Math.min(...numericValues);
  const max = Math.max(...numericValues);
  const usableHeight = height - top - bottom;
  const safeRange = max - min || 1;
  let started = false;

  return values
    .map((value, index) => {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        started = false;
        return "";
      }

      const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
      const y = top + ((max - value) / safeRange) * usableHeight;
      const command = started ? "L" : "M";
      started = true;
      return `${command}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .filter(Boolean)
    .join(" ");
}

export function MacroMarketRelativeChart({
  history,
  title,
  eyebrow,
  caption,
  seriesKeys,
}: {
  history: MacroTrendPoint[];
  title: string;
  eyebrow: string;
  caption: string;
  seriesKeys: SeriesKey[];
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>("daily");

  const aggregated = useMemo(() => aggregateHistory(history, timeframe), [history, timeframe]);
  const visiblePoints = useMemo(() => aggregated.slice(-260), [aggregated]);
  const axisLabels = useMemo(() => buildAxisLabels(visiblePoints), [visiblePoints]);
  const normalizedSeries = useMemo(
    () =>
      Object.fromEntries(
        seriesKeys.map((key) => [key, normalizeSeries(visiblePoints, key)]),
      ) as Record<SeriesKey, Array<number | null>>,
    [seriesKeys, visiblePoints],
  );

  const latestIndex = (key: SeriesKey) => {
    const values = normalizedSeries[key];
    for (let index = values.length - 1; index >= 0; index -= 1) {
      if (typeof values[index] === "number" && Number.isFinite(values[index])) {
        return values[index] as number;
      }
    }
    return null;
  };

  const width = 960;
  const height = 360;
  const top = 18;
  const bottom = 30;

  return (
    <section className="panel">
      <div className="panel-header chart-header">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <div className="chart-controls" role="tablist" aria-label={`${title} 차트 주기`}>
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
        {seriesKeys.map((key) => (
          <div className="chart-summary-card" key={`${title}-${key}`}>
            <span>{SERIES_META[key].label}</span>
            <strong>{latestIndex(key) === null ? "-" : `${latestIndex(key)!.toFixed(1)}`}</strong>
            <small>기준일=100 정규화</small>
          </div>
        ))}
      </div>

      <div className="trend-chart-wrap">
        <svg className="trend-chart stock-price-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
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
          {seriesKeys.map((key) => (
            <path
              key={key}
              d={buildLine(normalizedSeries[key], width, height, top, bottom)}
              fill="none"
              stroke={SERIES_META[key].color}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {axisLabels.map((item) => {
            const x = visiblePoints.length === 1 ? width / 2 : (item.index / (visiblePoints.length - 1)) * width;
            return (
              <text
                key={`${title}-${item.index}-${item.label}`}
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
          {seriesKeys.map((key) => (
            <span className="legend-item" key={`${title}-legend-${key}`}>
              <span className="legend-swatch" style={{ background: SERIES_META[key].color }} />
              <span>{SERIES_META[key].label}</span>
            </span>
          ))}
        </div>
        <p className="chart-caption">{caption}</p>
      </div>
    </section>
  );
}
