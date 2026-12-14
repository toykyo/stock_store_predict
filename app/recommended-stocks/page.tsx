import Link from "next/link";
import { getHomeIndustryTrends } from "../monitoring/data";
import { TrendLine } from "../monitoring/trend-line";
import { RankingSearch } from "../ranking-search";

export default async function RecommendedStocksPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = (await searchParams) ?? {};
  const queryParam = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (queryParam ?? "").trim().slice(0, 80);
  const normalizedQuery = query.toLocaleLowerCase("ko");
  const pageQuery = query ? `&q=${encodeURIComponent(query)}` : "";
  const requestedPage = Math.max(1, Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1);
  const { selectedStockTrends } = await getHomeIndustryTrends("stocks");
  const rankedStocks = selectedStockTrends.filter((stock) => stock.points.length > 1).map((stock, index) => ({ ...stock, rank: index + 1 }));
  const filteredStocks = normalizedQuery ? rankedStocks.filter((stock) => [stock.name, stock.ticker, stock.industry].some((term) => term.toLocaleLowerCase("ko").includes(normalizedQuery))) : rankedStocks;
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(filteredStocks.length / pageSize));
  const currentPage = Math.min(requestedPage, pageCount);
  const visibleStocks = filteredStocks.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const latestDate = rankedStocks.map((stock) => stock.latest?.date).filter(Boolean).sort().at(-1) ?? "-";

  return <main className="monitor-shell">
    <section className="hero-panel industry-ranking-hero">
      <div><p className="eyebrow">선정 종목 실제 추세</p><h1>선정 종목 상승 순위</h1>
        <p className="hero-copy">선정 종목의 최근 120거래일 실제 종가 변화를 높은 순서로 정렬했습니다. 예측이 아닌 시장 추세입니다.</p></div>
      <div className="hero-meta"><span>최신 시세 기준일</span><strong>{latestDate}</strong><small>{rankedStocks.length}개 선정 종목 중 순위</small></div>
    </section>
    <RankingSearch key={query} kind="stock" basePath="/recommended-stocks" initialQuery={query} resultCount={filteredStocks.length}
      options={rankedStocks.map((stock) => ({ id: stock.ticker, label: stock.name, value: stock.ticker, meta: `${stock.ticker} · ${stock.industry}`, terms: [stock.name, stock.ticker, stock.industry], rank: stock.rank }))} />
    <section className="panel industry-ranking-list stock-trend-ranking" aria-label="Selected stock trend ranking">
      <div className="panel-header"><div><p className="eyebrow">SELECTED STOCK RANKING</p><h2>선정 종목 상승 순위</h2><small>선정 종목의 최근 120거래일 · 분할/병합 반영 종가 · 첫 종가=100 기준 실제 변화 · 예측 아님</small></div></div>
      <div className="industry-ranking-columns stock-ranking-columns"><span>종목</span><span>산업군</span><span>실제 추세</span></div>
      {visibleStocks.map((stock) => <Link className="stock-trend-ranking-row" href={`/stocks/${encodeURIComponent(stock.ticker)}`} key={stock.ticker}>
        <span className="stock-trend-name"><span className="industry-rank-badge">#{stock.rank}</span><strong>{stock.name}</strong><small>{stock.ticker}</small></span>
        <span className="stock-trend-industry">{stock.industry}</span>
        <span className="stock-trend-performance"><strong className={stock.changePct !== null && stock.changePct >= 0 ? "trend-up" : "trend-down"}>{stock.changePct === null ? "-" : `${stock.changePct >= 0 ? "+" : ""}${stock.changePct.toFixed(2)}%`}</strong><TrendLine values={stock.points.map((point) => point.indexValue)} /><small>{stock.latest?.date ?? "-"} · 시작 종가=100</small></span>
      </Link>)}
      {!visibleStocks.length ? <div className="table-empty">{query ? "일치하는 선정 종목이 없습니다." : "종목별 추세를 계산할 시세 이력이 없습니다."}</div> : null}
    </section>
    {filteredStocks.length > pageSize ? <nav className="detail-actions industry-ranking-pagination"><Link className={`detail-link ${currentPage===1?"disabled":""}`} href={`/recommended-stocks?page=${Math.max(1,currentPage-1)}${pageQuery}`}>이전</Link><span>{currentPage} / {pageCount}</span><Link className={`detail-link ${currentPage===pageCount?"disabled":""}`} href={`/recommended-stocks?page=${Math.min(pageCount,currentPage+1)}${pageQuery}`}>다음</Link></nav> : null}
  </main>;
}
