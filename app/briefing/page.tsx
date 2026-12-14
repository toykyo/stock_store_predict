import Link from "next/link";
import { getMonitoringOverview, getNewsIntelligenceBriefing } from "../monitoring/data";
import { formatDate, formatPercent, formatRatio } from "../monitoring/shared";

export const dynamic = "force-dynamic";

function Strength({ direction, value }: { direction: string; value: number | null }) {
  if (value === null) return null;
  if (direction === "neutral") return <strong className="news-strength neutral">중립 {formatPercent(value)}</strong>;
  return <strong className={`news-strength ${direction}`}>{direction === "positive" ? "+" : "-"}{formatPercent(Math.abs(value))}</strong>;
}

function TopicSources({ links }: { links: Array<{ sourceName: string; sourceUrl: string }> }) {
  if (links.length === 0) return null;
  return <div className="news-source-links">{links.map((link) => <a href={link.sourceUrl} key={link.sourceUrl} target="_blank" rel="noreferrer">원문: {link.sourceName}</a>)}</div>;
}

type BriefingPageProps = { searchParams: Promise<{ date?: string }> };

export default async function BriefingPage({ searchParams }: BriefingPageProps) {
  const params = await searchParams;
  const [overview, intelligence] = await Promise.all([getMonitoringOverview(), getNewsIntelligenceBriefing(params.date)]);

  const renderStocks = (rows: typeof intelligence.predictedStocks, title: string) => {
    const grouped = new Map<string, { stock: (typeof rows)[number]; news: typeof rows }>();
    for (const row of rows) {
      const entry = grouped.get(row.ticker);
      if (entry) entry.news.push(row);
      else grouped.set(row.ticker, { stock: row, news: [row] });
    }
    return <section className="panel"><div className="panel-header"><div><p className="eyebrow">News impact</p><h2>{title}</h2><small>선택한 날짜의 뉴스 영향만 표시합니다.</small></div></div><div className="news-stock-list">{[...grouped.values()].map(({ stock, news }) => <article className="news-stock-card" key={stock.ticker}><div className="news-stock-card-header"><div><Link href={`/stocks/${stock.ticker}`}><strong>{stock.name}</strong></Link><small>{stock.ticker} · model rank {stock.predictionRank ?? "-"} · {formatRatio(stock.predictionProbability)}</small></div><small>연결 뉴스 {news.length}건</small></div><ul className="news-stock-impact-list">{news.map((row) => <li key={`${row.topicId}-${row.attentionType}`}><span>{row.topicTitle}</span><Strength direction={row.impactDirection} value={row.impactStrength} /></li>)}</ul></article>)}{grouped.size === 0 ? <div className="table-empty">선택한 날짜에 종목 영향으로 연결된 뉴스가 없습니다.</div> : null}</div></section>;
  };

  return <main className="monitor-shell"><section className="hero-panel"><div><p className="eyebrow">Market briefing</p><h1>시장 브리핑과 뉴스 영향</h1><p className="hero-copy">날짜를 선택하면 DB에 저장된 해당 발행일의 시장 뉴스와 종목별 영향을 확인합니다.</p></div><div className="hero-meta"><span>Macro date</span><strong>{formatDate(overview.macroStatus.latestTradeDate)}</strong></div></section><section className="panel briefing-topic-panel"><div className="panel-header"><div><p className="eyebrow">Economic news</p><h2>{intelligence.selectedDate ? `${formatDate(intelligence.selectedDate)} 시장 뉴스` : "시장 뉴스"}</h2></div><form className="briefing-date-form" action="/briefing"><label htmlFor="briefing-date">발행일</label><select id="briefing-date" name="date" defaultValue={intelligence.selectedDate ?? ""}>{intelligence.availableDates.map((date) => <option value={date} key={date}>{formatDate(date)}</option>)}</select><button type="submit">조회</button></form></div><div className="news-topic-list">{intelligence.topics.map((topic) => <article className="news-topic-card" key={topic.topicId}><div className="news-topic-header"><div><span>{topic.eventStage}</span><h3>{topic.title}</h3>{topic.titleKo && topic.titleKo !== topic.title ? <small className="news-translation">{topic.titleKo}</small> : null}</div><small>{topic.sourceCount} sources · confidence {formatRatio(topic.confidence)}</small></div><TopicSources links={topic.sourceLinks} /><p>{topic.summary}</p>{topic.summaryKo && topic.summaryKo !== topic.summary ? <p className="news-translation">{topic.summaryKo}</p> : null}</article>)}{intelligence.topics.length === 0 ? <div className="table-empty">선택한 날짜에 저장된 시장 뉴스가 없습니다.</div> : null}</div></section><section className="dashboard-grid secondary briefing-stock-grid">{renderStocks(intelligence.predictedStocks, "모델 추천 종목과 뉴스 영향")}{renderStocks(intelligence.watchlistStocks, "뉴스 기반 관심 종목")}</section></main>;
}
