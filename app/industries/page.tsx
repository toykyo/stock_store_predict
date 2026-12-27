import Link from "next/link";
import { getHomeIndustryTrends } from "../monitoring/data";
import { TrendLine } from "../monitoring/trend-line";
import { RankingSearch } from "../ranking-search";

export default async function HomePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = (await searchParams) ?? {};
  const queryParam = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (queryParam ?? "").trim().slice(0, 80);
  const normalizedQuery = query.toLocaleLowerCase("ko");
  const pageQuery = query ? `&q=${encodeURIComponent(query)}` : "";
  const page = Math.max(1, Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1);
  const { industries: trendRows } = await getHomeIndustryTrends("industries");
  const trends = new Map<string, typeof trendRows>();
  for (const point of trendRows) trends.set(point.industryName, [...(trends.get(point.industryName) ?? []), point]);
  const rankedIndustries = [...trends.entries()].map(([industry, points]) => ({
    industry, points, latest: points.at(-1) ?? null,
  })).sort((a, b) => {
    const av = a.latest?.changePct ?? null, bv = b.latest?.changePct ?? null;
    if (av === null && bv !== null) return 1;
    if (av !== null && bv === null) return -1;
    return (bv ?? 0) - (av ?? 0) || a.industry.localeCompare(b.industry, "ko");
  }).map((item, index) => ({ ...item, rank: index + 1 }));
  const filteredIndustries = normalizedQuery ? rankedIndustries.filter((item) => item.industry.toLocaleLowerCase("ko").includes(normalizedQuery)) : rankedIndustries;
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(filteredIndustries.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filteredIndustries.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const latestDate = trendRows.map((row) => row.date).filter(Boolean).sort().at(-1) ?? "-";
  return <main className="monitor-shell">
    <section className="hero-panel industry-ranking-hero">
      <div><p className="eyebrow">{"\uC5C5\uC885 \uC2E4\uC81C \uCD94\uC138"}</p><h1>{"\uC0B0\uC5C5\uAD70 \uC0C1\uC2B9 \uC21C\uC704"}</h1>
        <p className="hero-copy">{"\uCD5C\uADFC 120\uC77C \uC804\uCCB4 \uC885\uBAA9 \uB4F1\uAC00\uC911 \uC9C0\uC218\uC758 \uC2E4\uC81C \uBCC0\uD654\uB97C \uB192\uC740 \uC21C\uC11C\uB85C \uC815\uB82C\uD588\uC2B5\uB2C8\uB2E4. \uC608\uCE21\uC774 \uC544\uB2CC \uC2DC\uC7A5 \uCD94\uC138\uC785\uB2C8\uB2E4."}</p></div>
      <div className="hero-meta"><span>{"\uCD5C\uC2E0 \uC2DC\uC138 \uAE30\uC900\uC77C"}</span><strong>{latestDate}</strong><small>{rankedIndustries.length}{"\uAC1C \uC5C5\uC885 \uC911 \uC21C\uC704"}</small></div>
    </section>
    <RankingSearch key={query} kind="industry" basePath="/industries" initialQuery={query} resultCount={filteredIndustries.length}
      options={rankedIndustries.map((item) => ({ id: item.industry, label: item.industry, value: item.industry, meta: `실제 추세 ${item.latest?.changePct === null || item.latest?.changePct === undefined ? "-" : `${item.latest.changePct >= 0 ? "+" : ""}${item.latest.changePct.toFixed(2)}%`}`, terms: [item.industry], rank: item.rank }))} />
    <section className="panel industry-ranking-list" aria-label="Industry trend ranking">
      <div className="panel-header"><div><p className="eyebrow">INDUSTRY RANKING</p><h2>{"\uC0B0\uC5C5\uAD70 \uC0C1\uC2B9 \uC21C\uC704"}</h2><small>{"\uCD5C\uADFC 120\uC77C · \uAC70\uB798\uB7C9 \uC788\uB294 \uC885\uBAA9\uC758 \uC77C\uBCC4 \uB4F1\uAC00\uC911 \uC218\uC775\uB960 · \uCCAB \uC9C0\uC218 100 · \uD655\uC778\uB41C \uBD84\uD560/\uBCD1\uD569 \uBC18\uC601"}</small></div></div>
      <div className="industry-ranking-columns"><span>{"\uC0B0\uC5C5\uAD70"}</span><span>{"\uC0C1\uC2B9 \uCD94\uC138"}</span></div>
      {visible.map(({ industry, points, latest, rank }) => {
        const change = latest?.changePct ?? null;
        return <Link className="industry-ranking-row" href={`/industry/${encodeURIComponent(industry)}`} key={industry}>
          <span className="industry-ranking-industry-cell"><span className="industry-rank-badge">#{rank}</span><strong className="industry-ranking-name">{industry}</strong></span>
          <span className="industry-ranking-industry-trend"><span className={change === null ? "industry-ranking-change muted" : change >= 0 ? "industry-ranking-change trend-up" : "industry-ranking-change trend-down"}>{change === null ? "-" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}</span><TrendLine values={points.map((point) => point.indexValue)} /><small>{latest?.date ?? "-"} · {"\uAE30\uC900\uC120 100"}</small></span>
        </Link>;
      })}
      {filteredIndustries.length === 0 ? <div className="table-empty">{query ? "일치하는 산업군이 없습니다." : "업종 추세 자료가 아직 없습니다."}</div> : null}
    </section>
    {filteredIndustries.length > pageSize ? <nav className="detail-actions industry-ranking-pagination">
      <Link className={`detail-link ${currentPage === 1 ? "disabled" : ""}`} href={`/industries?page=${Math.max(1, currentPage - 1)}${pageQuery}`}>{"\uC774\uC804"}</Link>
      <span>{currentPage} / {pageCount}</span>
      <Link className={`detail-link ${currentPage === pageCount ? "disabled" : ""}`} href={`/industries?page=${Math.min(pageCount, currentPage + 1)}${pageQuery}`}>{"\uB2E4\uC74C"}</Link>
    </nav> : null}
  </main>;
}

