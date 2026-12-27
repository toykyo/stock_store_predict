import Link from "next/link";
import { getHomeDashboard } from "./home-data";
import { HomeSearch } from "./home-search";
import { getInvestmentOpportunities } from "./home-investment-opportunities";
import { HomeOpportunities } from "./home-opportunities";

export const dynamic = "force-dynamic";

type Mover = Awaited<ReturnType<typeof getHomeDashboard>>["industries"][number];
const percent = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
const signalValue = (value: number, unit: string) => `${value.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}${unit}`;

function commentary(item: Mover) {
  const first = item.kind === "industry"
    ? `당일 구성 종목의 평균 등락률 ${percent(item.changePct)} · ${item.covered}개 중 ${item.advancing}개 상승`
    : `당일 종가 등락률 ${percent(item.changePct)} · 최근 5거래일 ${item.fiveDayPct === null ? "자료 없음" : percent(item.fiveDayPct)}`;
  const second = item.kind === "industry"
    ? `최근 5거래일 구성 종목 평균 ${item.fiveDayPct === null ? "자료 없음" : percent(item.fiveDayPct)} · 거래대금 ${item.tradingValueRatio === null ? "비교 자료 없음" : `20일 평균 대비 ${item.tradingValueRatio.toFixed(1)}배`}`
    : `거래대금 ${item.tradingValueRatio === null ? "비교 자료 없음" : `20일 평균 대비 ${item.tradingValueRatio.toFixed(1)}배`} · 소속 업종 ${item.industry}`;
  const third = item.newsTitle
    ? `관련 뉴스 후보: ${item.newsTitle} · 상승 원인으로 확인된 것은 아닙니다.`
    : "저장된 최근 뉴스에서 직접 연결 근거를 찾지 못했습니다. 상승 원인은 확인되지 않았습니다.";
  return [first, second, third];
}

function MoverList({ title, label, items }: { title: string; label: string; items: Mover[] }) {
  return <section className="home-mover-panel" aria-label={title}>
    <div className="home-mover-panel-heading"><span>{label}</span><h2>{title}</h2><small>당일 종가 기준 상위 {items.length}개</small></div>
    <div className="home-mover-list">
      {items.map((item, index) => <article className="home-mover-card" key={`${item.kind}-${item.ticker ?? item.industry}`}>
        <Link className="home-mover-topline" href={item.href}>
          <span className="home-mover-rank">{String(index + 1).padStart(2, "0")}</span>
          <span className="home-mover-identity"><strong>{item.name}</strong><small>{item.ticker ? `${item.ticker} · ${item.industry}` : `${item.covered}개 종목`}</small></span>
          <strong className="home-mover-change">{percent(item.changePct)}</strong>
        </Link>
        <div className="home-analysis-label">{item.analysisStatus === "supported" ? "AI 분석 · 상승 배경 후보" : item.analysisStatus === "unconfirmed" ? "AI 분석 · 원인 미확인" : item.analysisStatus === "error" ? "분석 오류 · 확인된 시세" : "AI 분석 대기 · 확인된 시세"}</div>
        <ol className="home-mover-reasons">{(item.analysisLines?.length ? item.analysisLines : commentary(item)).slice(0, 5).map((line, lineIndex) => <li key={lineIndex}>{line}</li>)}</ol>
        {item.modelSignal ? <div className="home-model-signals">
          <strong>실제 1D 모델 입력 변화 <small>{item.modelSignal.modelType === "stock_1d" ? "개별 종목 모델" : item.modelSignal.modelType ? "소속 업종 모델" : "활성 모델 없음"}</small></strong>
          <span>{item.modelSignal.previousDate} → 기준일 · 다음 거래일 예측용 · {item.modelSignal.predictionRecorded ? "이 모델 버전 예측 저장됨" : "이 모델 버전 예측 기록 없음"} · 상승 원인 증거와 별개</span>
          {item.modelSignal.signals.map(signal => <div key={signal.name}>
            <span>{signal.label}{signal.category === "price" ? " (당일 가격 결과)" : ""}</span>
            <b>{signalValue(signal.previous, signal.unit)} → {signalValue(signal.current, signal.unit)}</b>
            <small>모델 점수 기여 {signal.logitChange >= 0 ? "+" : ""}{signal.logitChange.toFixed(3)}</small>
          </div>)}
          {!item.modelSignal.signals.length ? <span>비교 가능한 활성 모델 입력 변화가 없습니다.</span> : null}
          {item.modelSignal.modelVersion ? <small title={item.modelSignal.modelVersion}>모델 {item.modelSignal.modelVersion}</small> : null}
        </div> : null}
        {item.analysisSources?.length ? <div className="home-analysis-sources"><span>검토한 근거</span>{item.analysisSources.map((source, sourceIndex) => <a href={source.url} target="_blank" rel="noreferrer" key={`${source.url}-${sourceIndex}`} title={source.title}>{source.type === "disclosure" ? "공시" : "기사"} · {source.title}</a>)}</div> : null}
      </article>)}
      {!items.length ? <p className="home-empty">해당 날짜에 집계할 상승 종목이 없습니다.</p> : null}
    </div>
  </section>;
}

export default async function HomePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = (await searchParams) ?? {};
  const rawDate = Array.isArray(params.date) ? params.date[0] : params.date;
  const rawQuery = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (rawQuery ?? "").trim().slice(0, 80);
  const [data, opportunities] = await Promise.all([
    getHomeDashboard(rawDate ?? null), getInvestmentOpportunities(),
  ]);
  const normalizedQuery = query.toLocaleLowerCase("ko");
  const matches = normalizedQuery ? data.searchOptions.filter((option) =>
    option.terms.some((term) => term.toLocaleLowerCase("ko").includes(normalizedQuery))).slice(0, 40) : [];

  return <main className="monitor-shell home-shell">
    <section className="home-hero">
      <p className="home-kicker">SIGNAL DESK · MARKET DISCOVERY</p>
      <h1>시장의 움직임을 찾다<span>.</span></h1>
      <p>업종과 종목을 검색하고, 실제 가격과 거래 데이터로 오늘의 상승을 살펴보세요.</p>
      <HomeSearch key={query} options={data.searchOptions} initialQuery={query} selectedDate={data.selectedDate} />
      <div className="home-hero-links"><Link href="/industries">업종 순위 보기</Link><Link href="/recommended-stocks">선정 종목 순위 보기</Link><Link href="/briefing">시장 브리핑</Link></div>
    </section>

    {query ? <section className="home-results" aria-label="검색 결과">
      <div className="home-section-heading"><div><span>SEARCH RESULTS</span><h2>“{query}” 검색 결과</h2></div><small>최대 40개 표시 · {matches.length === 40 ? "이상" : ""}{matches.length}개</small></div>
      <div className="home-results-list">{matches.map((option) => <Link href={option.href} key={`${option.kind}-${option.href}`}>
        <span className="home-search-kind">{option.kind === "industry" ? "업종" : "종목"}</span><strong>{option.label}</strong><small>{option.subtitle}</small><span aria-hidden="true">↗</span>
      </Link>)}{!matches.length ? <p className="home-empty">일치하는 업종이나 종목이 없습니다.</p> : null}</div>
    </section> : null}

    <HomeOpportunities data={opportunities} />

    <section className="home-discovery" aria-label="조회일 급상승 순위">
      <div className="home-section-heading"><div><span>MARKET MOVERS</span><h2>조회일 급상승 20</h2><p>업종 10개와 종목 10개 · 하루 종가 등락률 순</p></div>
        <form action="/" method="get" className="home-date-form"><label htmlFor="home-date">조회일</label><input id="home-date" name="date" type="date" defaultValue={data.selectedDate ?? ""} max={data.latestDate ?? undefined} /><button type="submit">조회</button></form>
      </div>
      <p className="home-date-note">실제 데이터 기준일 {data.selectedDate ?? "-"}{rawDate && data.selectedDate && rawDate !== data.selectedDate ? ` · ${rawDate}에 시세가 없어 직전 거래일을 표시합니다.` : ""} · 분석은 최대 5줄이며 기사·공시 출처를 확인할 수 있습니다. 직접 근거가 없으면 원인 미확인으로 표시합니다.</p>
      <div className="home-mover-grid"><MoverList title="급상승 업종" label="INDUSTRIES" items={data.industries} /><MoverList title="급상승 종목" label="STOCKS" items={data.stocks} /></div>
    </section>
  </main>;
}
