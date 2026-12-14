"use client";

import { useMemo, useState } from "react";

import type { MarketFactorPoint } from "../monitoring/shared";

type FactorKey = Exclude<keyof MarketFactorPoint, "tradeDate" | "kospiClose" | "kosdaqClose">;
type Period = "3m" | "1y" | "all";

type FactorMeta = { key: FactorKey; label: string; group: string; color: string };

const FACTORS: FactorMeta[] = [
  { key: "usdkrwClose", label: "USD/KRW", group: "FX", color: "#D81B60" },
  { key: "dxyClose", label: "DXY", group: "FX", color: "#7B1FA2" },
  { key: "chinaUsdcnyClose", label: "USD/CNY", group: "FX", color: "#1565C0" },
  { key: "kr3yYield", label: "KR 3Y yield", group: "Rates", color: "#00695C" },
  { key: "kr10yYield", label: "KR 10Y yield", group: "Rates", color: "#00897B" },
  { key: "krBaseRate", label: "KR base rate", group: "Rates", color: "#43A047" },
  { key: "us2yYield", label: "US 2Y yield", group: "Rates", color: "#EF6C00" },
  { key: "us10yYield", label: "US 10Y yield", group: "Rates", color: "#FB8C00" },
  { key: "usFedFundsRate", label: "US fed funds", group: "Rates", color: "#F4511E" },
  { key: "usHighYieldSpread", label: "US high-yield spread", group: "Credit", color: "#C62828" },
  { key: "krCreditSpread", label: "KR credit spread", group: "Credit", color: "#AD1457" },
  { key: "krCp91dRate", label: "KR CP 91D", group: "Credit", color: "#6A1B9A" },
  { key: "usBreakevenInflation", label: "US breakeven inflation", group: "Credit", color: "#5E35B1" },
  { key: "usRealYield", label: "US 10Y real yield", group: "Credit", color: "#3949AB" },
  { key: "wtiClose", label: "WTI", group: "Commodity", color: "#5D4037" },
  { key: "brentClose", label: "Brent", group: "Commodity", color: "#8D6E63" },
  { key: "goldClose", label: "Gold", group: "Commodity", color: "#9E7A00" },
  { key: "copperClose", label: "Copper", group: "Commodity", color: "#BF360C" },
  { key: "scfiClose", label: "SCFI", group: "Trade", color: "#00838F" },
  { key: "chinaProxyClose", label: "China proxy", group: "China", color: "#283593" },
  { key: "vixClose", label: "VIX", group: "Risk", color: "#212121" },
  { key: "krExportYoy", label: "KR export YoY", group: "Korea economy", color: "#2E7D32" },
  { key: "krConsumerSentiment", label: "KR consumer sentiment", group: "Korea economy", color: "#558B2F" },
  { key: "krLeadingIndex", label: "KR leading index", group: "Korea economy", color: "#827717" },
  { key: "krUnemploymentRate", label: "KR unemployment", group: "Korea economy", color: "#455A64" },
  { key: "krManufacturingBsi", label: "KR manufacturing BSI", group: "Korea economy", color: "#546E7A" },
  { key: "usCpiYoy", label: "US CPI YoY", group: "US economy", color: "#37474F" },
  { key: "usUnemploymentRate", label: "US unemployment", group: "US economy", color: "#78909C" },
  { key: "usConsumerSentiment", label: "US consumer sentiment", group: "US economy", color: "#455A64" },
];

function normalize(values: Array<number | null>) {
  const first = values.find((value): value is number => value !== null && Number.isFinite(value));
  return values.map((value) => first === undefined || value === null ? null : (value / first) * 100);
}

function correlation(left: Array<number | null>, right: Array<number | null>) {
  const pairs = left.flatMap((value, index) => value === null || right[index] === null ? [] : [[value, right[index] as number] as const]);
  if (pairs.length < 3) return null;
  const meanLeft = pairs.reduce((sum, [value]) => sum + value, 0) / pairs.length;
  const meanRight = pairs.reduce((sum, [, value]) => sum + value, 0) / pairs.length;
  const numerator = pairs.reduce((sum, [a, b]) => sum + (a - meanLeft) * (b - meanRight), 0);
  const leftScale = Math.sqrt(pairs.reduce((sum, [a]) => sum + (a - meanLeft) ** 2, 0));
  const rightScale = Math.sqrt(pairs.reduce((sum, [, b]) => sum + (b - meanRight) ** 2, 0));
  return leftScale === 0 || rightScale === 0 ? null : numerator / (leftScale * rightScale);
}

function linePath(values: Array<number | null>, width: number, height: number, top: number, bottom: number) {
  const finite = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (finite.length < 2) return "";
  const max = Math.max(...finite);
  const min = Math.min(...finite);
  const range = max - min || 1;
  let started = false;
  return values.map((value, index) => {
    if (value === null || !Number.isFinite(value)) return "";
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = top + ((max - value) / range) * (height - top - bottom);
    const command = started ? "L" : "M";
    started = true;
    return `${command}${x.toFixed(2)},${y.toFixed(2)}`;
  }).filter(Boolean).join(" ");
}

export function MarketFactorChart({ history }: { history: MarketFactorPoint[] }) {
  const [selectedKeys, setSelectedKeys] = useState<FactorKey[]>(["usdkrwClose", "wtiClose"]);
  const [period, setPeriod] = useState<Period>("1y");
  const [includeMarkets, setIncludeMarkets] = useState(true);
  const limit = period === "3m" ? 65 : period === "1y" ? 260 : history.length;
  const rows = history.slice(-limit);
  const selected = FACTORS.filter((factor) => selectedKeys.includes(factor.key));
  const width = 980;
  const height = 400;
  const labels = rows.length === 0 ? [] : [0, Math.floor((rows.length - 1) / 2), rows.length - 1];
  const chartSeries = useMemo(() => [
    ...selected.map((factor) => ({ label: factor.label, color: factor.color, values: normalize(rows.map((row) => row[factor.key])) })),
    ...(includeMarkets ? [
      { label: "KOSPI", color: "#111111", values: normalize(rows.map((row) => row.kospiClose)) },
      { label: "KOSDAQ", color: "#0057B8", values: normalize(rows.map((row) => row.kosdaqClose)) },
    ] : []),
  ], [includeMarkets, rows, selected]);

  function toggleFactor(key: FactorKey) {
    setSelectedKeys((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key);
      return current.length >= 3 ? [...current.slice(1), key] : [...current, key];
    });
  }

  return <section className="factor-workspace">
    <aside className="factor-sidebar panel">
      <p className="eyebrow">Variables</p>
      <h2>전역 변수 비교</h2>
      <small>최대 3개 변수를 선택합니다. KOSPI/KOSDAQ는 별도로 표시합니다.</small>
      <div className="factor-list factor-list-expanded">
        {FACTORS.map((factor) => <button className={selectedKeys.includes(factor.key) ? "active" : ""} key={factor.key} onClick={() => toggleFactor(factor.key)} type="button">
          <span className="factor-color-dot" style={{ background: factor.color }} />
          <strong>{factor.label}</strong><em>{factor.group}</em>
        </button>)}
      </div>
    </aside>
    <section className="factor-main panel">
      <div className="panel-header factor-header"><div><p className="eyebrow">Relative performance</p><h2>선택 변수 간 추세 비교</h2><small>모든 선은 시작값 100으로 정규화됩니다. 단위가 다른 변수도 같은 방향성과 변화 폭을 비교할 수 있습니다.</small></div><div className="factor-controls">{(["3m", "1y", "all"] as Period[]).map((item) => <button className={period === item ? "active" : ""} key={item} onClick={() => setPeriod(item)} type="button">{item}</button>)}<button className={includeMarkets ? "active" : ""} onClick={() => setIncludeMarkets((value) => !value)} type="button">시장지수</button></div></div>
      <div className="factor-kpis">{selected.map((factor) => { const values = rows.map((row) => row[factor.key]); return <div key={factor.key}><span>{factor.label} / KOSPI</span><strong>{correlation(values, rows.map((row) => row.kospiClose))?.toFixed(2) ?? "-"}</strong><small>KOSDAQ {correlation(values, rows.map((row) => row.kosdaqClose))?.toFixed(2) ?? "-"}</small></div>; })}</div>
      <svg className="trend-chart factor-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="선택 경제변수와 시장지수 비교 차트"><rect x="0" y="0" width={width} height={height} rx="18" fill="rgba(255,255,255,0.96)" />{[0.2, 0.4, 0.6, 0.8].map((ratio) => <line key={ratio} x1="0" x2={width} y1={36 + 320 * ratio} y2={36 + 320 * ratio} stroke="#d4d8c9" strokeDasharray="4 6" />)}{chartSeries.map((series) => <path d={linePath(series.values, width, height, 24, 42)} fill="none" key={series.label} stroke={series.color} strokeWidth={series.label === "KOSPI" || series.label === "KOSDAQ" ? 2.1 : 2.5} strokeLinecap="round" strokeLinejoin="round" />)}{labels.map((index) => { const x = rows.length === 1 ? width / 2 : (index / (rows.length - 1)) * width; return <text key={index} x={x} y={height - 12} textAnchor={index === 0 ? "start" : index === rows.length - 1 ? "end" : "middle"} fontSize="9" fill="#47534a">{rows[index]?.tradeDate}</text>; })}</svg>
      <div className="legend-row factor-legend">{chartSeries.map((series) => <span className="legend-item" key={series.label}><span className="legend-swatch factor-legend-swatch" style={{ background: series.color }} />{series.label}</span>)}</div>
      <div className="factor-comparison-table"><div className="factor-comparison-header"><span>변수</span><span>KOSPI 상관</span><span>KOSDAQ 상관</span><span>선택 변수 간 상관</span></div>{selected.map((factor) => <div className="factor-comparison-row" key={`table-${factor.key}`}><span><i style={{ background: factor.color }} />{factor.label}</span><span>{correlation(rows.map((row) => row[factor.key]), rows.map((row) => row.kospiClose))?.toFixed(2) ?? "-"}</span><span>{correlation(rows.map((row) => row[factor.key]), rows.map((row) => row.kosdaqClose))?.toFixed(2) ?? "-"}</span><span>{selected.filter((other) => other.key !== factor.key).map((other) => `${other.label} ${correlation(rows.map((row) => row[factor.key]), rows.map((row) => row[other.key]))?.toFixed(2) ?? "-"}`).join(" · ") || "-"}</span></div>)}</div>
      <p className="chart-caption">상관계수는 선택 기간의 원값 기준 피어슨 상관계수입니다. 상관은 인과관계나 미래 수익률을 의미하지 않습니다.</p>
    </section>
  </section>;
}
