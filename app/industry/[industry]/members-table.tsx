"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Member = {
  ticker: string; name: string; selected: boolean; selectionRank: number | null;
  currentPrice: number | null; changeRate: number | null; volume: number | null;
  tradingValue: number | null; marketCap: number | null; operatingMargin: number | null;
  netMargin: number | null; roe: number | null; debtToEquityRatio: number | null;
  sourceReportDate: string | null; financialAsOfDate: string | null; priceDate: string | null;
};
type Key = "name" | "currentPrice" | "changeRate" | "volume" | "tradingValue" | "marketCap" | "operatingMargin" | "netMargin" | "roe" | "debtToEquityRatio";
type Sort = { key: Key; direction: "asc" | "desc" } | null;

const columns: { key: Key; label: string }[] = [
  { key: "name", label: "\uC885\uBAA9" }, { key: "currentPrice", label: "\uD604\uC7AC\uAC00" },
  { key: "changeRate", label: "\uB4F1\uB77D\uB960" }, { key: "volume", label: "\uAC70\uB798\uB7C9" },
  { key: "tradingValue", label: "\uAC70\uB798\uB300\uAE08" }, { key: "marketCap", label: "\uC2DC\uAC00\uCD1D\uC561" },
  { key: "operatingMargin", label: "\uC601\uC5C5\uC774\uC775\uB960" }, { key: "netMargin", label: "\uC21C\uC774\uC775\uB960" },
  { key: "roe", label: "ROE" }, { key: "debtToEquityRatio", label: "\uBD80\uCC44\uBE44\uC728" },
];

function amount(value: number | null) {
  if (value === null) return "-";
  if (Math.abs(value) >= 1_000_000_000_000) return (value / 1_000_000_000_000).toFixed(2) + "\uC870";
  if (Math.abs(value) >= 100_000_000) return (value / 100_000_000).toFixed(0) + "\uC5B5";
  return value.toLocaleString();
}
function pct(value: number | null) { return value === null ? "-" : (value * 100).toFixed(2) + "%"; }
function defaultCompare(a: Member, b: Member) {
  return Number(b.selected) - Number(a.selected) ||
    (a.selectionRank ?? Number.MAX_SAFE_INTEGER) - (b.selectionRank ?? Number.MAX_SAFE_INTEGER) ||
    a.name.localeCompare(b.name, "ko");
}

export default function IndustryMembersTable({ members }: { members: Member[] }) {
  const [sort, setSort] = useState<Sort>(null);
  const rows = useMemo(() => {
    if (!sort) return [...members].sort(defaultCompare);
    return [...members].sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      if (av === null || bv === null) return av === bv ? defaultCompare(a, b) : av === null ? 1 : -1;
      const comparison = typeof av === "string" && typeof bv === "string" ? av.localeCompare(bv, "ko") : Number(av) - Number(bv);
      return comparison === 0 ? defaultCompare(a, b) : sort.direction === "asc" ? comparison : -comparison;
    });
  }, [members, sort]);

  function cycleSort(key: Key) {
    setSort((current) => current?.key !== key ? { key, direction: "asc" } : current.direction === "asc" ? { key, direction: "desc" } : null);
  }
  function indicator(key: Key) { return sort?.key !== key ? "\u2195" : sort.direction === "asc" ? "\u2191" : "\u2193"; }

  return <div className="table-block industry-members-scroll">
    <div className="table-row header industry-members-row">
      {columns.map(({ key, label }) => <span key={key}><button className="industry-sort-button" type="button" onClick={() => cycleSort(key)} aria-label={label + " \uC815\uB82C"} title={sort?.key === key && sort.direction === "desc" ? "\uD074\uB9AD\uD558\uBA74 \uAE30\uBCF8 \uC815\uB82C" : "\uC624\uB984\uCC28\uC21C / \uB0B4\uB9BC\uCC28\uC21C / \uAE30\uBCF8 \uC815\uB82C"}>{label}<i aria-hidden="true">{indicator(key)}</i></button></span>)}
    </div>
    {rows.map((row) => <div className="table-row industry-members-row" key={row.ticker}>
      <span className="industry-member-name"><span><Link className="stock-name-link" href={"/stocks/" + row.ticker}><strong>{row.name}</strong></Link>{row.selected && <i className="selected-model-icon" title="selected model stock" aria-label="selected model stock">{"\u2713"}</i>}</span><small>{row.ticker} · {"\uC2DC\uC138 "}{row.priceDate ?? "-"}</small></span>
      <span>{row.currentPrice === null ? "-" : row.currentPrice.toLocaleString()}</span>
      <span className={row.changeRate === null ? "" : row.changeRate >= 0 ? "up" : "down"}>{row.changeRate === null ? "-" : (row.changeRate >= 0 ? "+" : "") + (row.changeRate * 100).toFixed(2) + "%"}</span>
      <span>{row.volume === null ? "-" : row.volume.toLocaleString()}</span><span>{amount(row.tradingValue)}</span><span>{amount(row.marketCap)}</span>
      <span title={"\uC7AC\uBB34 \uAE30\uC900 " + (row.sourceReportDate ?? row.financialAsOfDate ?? "-")}>{pct(row.operatingMargin)}</span>
      <span title={"\uC7AC\uBB34 \uAE30\uC900 " + (row.sourceReportDate ?? row.financialAsOfDate ?? "-")}>{pct(row.netMargin)}</span>
      <span title={"\uC7AC\uBB34 \uAE30\uC900 " + (row.sourceReportDate ?? row.financialAsOfDate ?? "-")}>{pct(row.roe)}</span>
      <span title={"\uC7AC\uBB34 \uAE30\uC900 " + (row.sourceReportDate ?? row.financialAsOfDate ?? "-")}>{pct(row.debtToEquityRatio)}</span>
    </div>)}
  </div>;
}
