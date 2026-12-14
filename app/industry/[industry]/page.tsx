import IndustryPredictions from "./industry-predictions";
﻿import Link from "next/link";
import { getIndustryDetail } from "../../monitoring/data";
import IndustryMembersTable from "./members-table";

type TrendPoint = { date: string | null; indexValue: number };

function Trend({ points }: { points: TrendPoint[] }) {
  if (!points.length) return <div className="table-empty">No historical prices available.</div>;
  const width = 1000, height = 430, left = 82, right = 24, top = 24, bottom = 66;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const values = points.map((point) => point.indexValue);
  const rawMin = Math.min(...values, 100), rawMax = Math.max(...values, 100);
  const padding = Math.max((rawMax - rawMin) * 0.08, 1);
  const min = rawMin - padding, max = rawMax + padding;
  const x = (index: number) => left + (index / Math.max(points.length - 1, 1)) * plotWidth;
  const y = (value: number) => top + ((max - value) / (max - min)) * plotHeight;
  const line = points.map((point, index) => x(index) + "," + y(point.indexValue)).join(" ");
  const yTicks = Array.from({ length: 5 }, (_, index) => max - ((max - min) * index) / 4);
  const xTickIndexes = [...new Set([0, Math.round((points.length - 1) / 4), Math.round((points.length - 1) / 2), Math.round(((points.length - 1) * 3) / 4), points.length - 1])];
  const dateLabel = (value: string | null) => value ? value.slice(0, 10) : "-";
  const first = points[0], last = points[points.length - 1];
  return <div className="industry-chart-wrap">
    <svg className="industry-trend-chart" viewBox={"0 0 " + width + " " + height} role="img" aria-label="Industry equal-weight index; dashed baseline is 100">
      {yTicks.map((tick) => <g key={tick}>
        <line x1={left} x2={width-right} y1={y(tick)} y2={y(tick)} className="chart-grid-line" />
        <text x={left-12} y={y(tick)+4} textAnchor="end" className="chart-axis-label">{tick.toFixed(1)}</text>
      </g>)}
      <line x1={left} x2={width-right} y1={y(100)} y2={y(100)} className="chart-baseline" />
      <text x={width-right-4} y={y(100)-7} textAnchor="end" className="chart-baseline-label">{"\uAE30\uC900\uC120 100"}</text>
      <line x1={left} x2={width-right} y1={top+plotHeight} y2={top+plotHeight} className="chart-axis-line" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      <circle cx={x(0)} cy={y(first.indexValue)} r="4" className="chart-point" />
      <circle cx={x(points.length-1)} cy={y(last.indexValue)} r="5" className="chart-point latest" />
      {xTickIndexes.map((index) => <g key={index}>
        <line x1={x(index)} x2={x(index)} y1={top+plotHeight} y2={top+plotHeight+5} className="chart-axis-line" />
        <text x={x(index)} y={height-22} textAnchor={index===0?"start":index===points.length-1?"end":"middle"} className="chart-axis-label">{dateLabel(points[index]?.date ?? null)}</text>
      </g>)}
    </svg>
    <div className="industry-chart-legend"><span><i className="legend-line" />{"\uC5C5\uC885 \uB4F1\uAC00\uC911 \uC9C0\uC218"}</span><span><i className="legend-baseline" />{"\uAE30\uC900\uC120 100"}</span><span>{"\uC2DC\uC791 "}{dateLabel(first.date)} · {first.indexValue.toFixed(2)}</span><span>{"\uCD5C\uADFC "}{dateLabel(last.date)} · {last.indexValue.toFixed(2)}</span></div>
  </div>;
}

function amount(value: number | null) {
  if (value === null) return "-";
  if (Math.abs(value) >= 1_000_000_000_000) return (value / 1_000_000_000_000).toFixed(2) + "\uC870";
  if (Math.abs(value) >= 100_000_000) return (value / 100_000_000).toFixed(0) + "\uC5B5";
  return value.toLocaleString();
}
function pct(value: number | null) {
  return value === null ? "-" : (value * 100).toFixed(2) + "%";
}

export default async function IndustryPage({ params }: { params: Promise<{ industry: string }> }) {
  const { industry } = await params;
  const name = decodeURIComponent(industry);
  const detail = await getIndustryDetail(name);
  const latest = detail.trend.at(-1), first = detail.trend[0];
  return <main className="monitor-shell">
    <section className="hero-panel"><div><p className="eyebrow">INDUSTRY DETAIL</p><h1>{name}</h1><p className="hero-copy">{"\uD604\uC7AC DB\uC5D0 \uC801\uC7AC\uB41C \uC5C5\uC885 \uAD6C\uC131 \uC885\uBAA9\uACFC \uC2DC\uC138\u00B7\uC7AC\uBB34 \uC815\uBCF4\uC785\uB2C8\uB2E4."}</p></div><Link className="detail-link" href="/">Back</Link></section>
    <IndustryPredictions industry={name} />
    <section className="panel">
      <div className="panel-header"><div><p className="eyebrow">ACTUAL TREND</p><h2>Population price direction</h2><small>{"\uCD5C\uADFC 120\uC77C \uC911 \uAC70\uB798\uB7C9\uC774 \uC788\uB294 \uC885\uBAA9\uB9CC \uC0AC\uC6A9\uD569\uB2C8\uB2E4. \uC885\uBAA9\uBCC4 \uBD84\uD560/\uBCD1\uD569 \uD658\uC0B0 \uD6C4 \uC77C\uBCC4 \uB4F1\uAC00\uC911 \uC218\uC775\uB960\uC744 \uC0B0\uCD9C\uD558\uACE0, \uCCAB \uB0A0 \uC9C0\uC218\uB294 100\uC785\uB2C8\uB2E4. \uC608\uCE21\uC774 \uC544\uB2CC \uC2E4\uC81C \uCD94\uC138\uC785\uB2C8\uB2E4."}</small></div></div>
      <p className="trend-summary">{"\uAE30\uAC04 "}{first?.date ?? "-"} ~ {latest?.date ?? "-"} · {"\uAE30\uC900\uC120 100 · \uC9C0\uC218 "}{latest?.indexValue?.toFixed(2) ?? "-"} · {"\uAE30\uAC04 \uBCC0\uD654 "}{latest?.changePct?.toFixed(2) ?? "-"}% · {"\uC0C1\uC2B9 "}{latest?.advancing ?? 0} / {"\uD558\uB77D "}{latest?.declining ?? 0} ({latest?.covered ?? 0}{"\uAC1C \uC885\uBAA9"})</p>
      <Trend points={detail.trend.map(x=>({date:x.date,indexValue:x.indexValue}))} />
    </section>
    <section className="panel">
      <div className="panel-header"><div><p className="eyebrow">FULL POPULATION</p><h2>{detail.members.length}{"\uAC1C \uC885\uBAA9"}</h2><small>{"\uCD08\uB85D \uCCB4\uD06C\uB294 \uAC1C\uBCC4 \uC608\uCE21 \uBAA8\uB378 \uC120\uC815 \uC885\uBAA9\uC785\uB2C8\uB2E4. \uC120\uC815 \uC21C\uC704\uB85C \uC0C1\uB2E8\uC5D0 \uD45C\uC2DC\uD569\uB2C8\uB2E4."}</small></div></div>
      <IndustryMembersTable members={detail.members} />
    </section>
  </main>;
}



