import Link from "next/link";
import { notFound } from "next/navigation";
import { getIndividualStockDetail } from "../../monitoring/data";
import { getFinancialJudgementLabel, getFinancialJudgementTone } from "../../monitoring/shared";
import { StockChart } from "./stock-chart";

type Prediction = {
  predictionDate: string | null; targetDate: string | null; horizonDays: number; modelVersion: string;
  modelCreatedAt: string | null; probability: number | null; expectedReturn: number | null;
  actualReturn: number | null; hitFlag: number | null; evaluatedAt: string | null;
};
const HORIZONS = [1, 5, 20, 60];
const pct = (value: number | null) => value === null ? "-" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(2)}%`;
const money = (value: number | null) => value === null ? "-" : Math.round(value).toLocaleString("ko-KR");
const ratio = (value: number | null) => value === null ? "-" : `${(value * 100).toFixed(1)}%`;

export default async function StockDetailPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = await params;
  const detail = await getIndividualStockDetail(ticker);
  if (!detail) notFound();

  const f=detail.finance;
  const financialSignals = [
    {name:"ROE",value:f.roe,kind:"profit",formatted:ratio(f.roe),rule:"양수: 양호 / 음수: 주의 / 0: 중립"},
    {name:"영업이익률",value:f.operatingMargin,kind:"profit",formatted:ratio(f.operatingMargin),rule:"양수: 양호 / 음수: 주의 / 0: 중립"},
    {name:"순이익률",value:f.netMargin,kind:"profit",formatted:ratio(f.netMargin),rule:"양수: 양호 / 음수: 주의 / 0: 중립"},
    {name:"부채비율",value:f.debtToEquityRatio,kind:"debt",formatted:ratio(f.debtToEquityRatio),rule:"0~200%: 양호 / 200% 초과 또는 음수: 주의"},
    {name:"이자보상배율",value:f.interestCoverageRatio,kind:"coverage",formatted:f.interestCoverageRatio===null?"-":`${f.interestCoverageRatio.toFixed(2)}배`,rule:"1배 이상: 양호 / 1배 미만: 주의"},
    {name:"유동비율",value:f.currentRatio,kind:"coverage",formatted:ratio(f.currentRatio),rule:"100% 이상: 양호 / 100% 미만: 주의"},
    {name:"당좌비율",value:f.quickRatio,kind:"coverage",formatted:ratio(f.quickRatio),rule:"100% 이상: 양호 / 100% 미만: 주의"},
    {name:"이익수익률",value:f.earningsYield,kind:"profit",formatted:ratio(f.earningsYield),rule:"양수: 양호 / 음수: 주의 / 0: 중립"},
  ];
  const predictions = detail.predictions as Prediction[];
  const byDate = new Map<string, Map<number, Prediction>>();
  for (const item of predictions) {
    if (!item.predictionDate) continue;
    if (!byDate.has(item.predictionDate)) byDate.set(item.predictionDate, new Map());
    byDate.get(item.predictionDate)!.set(item.horizonDays, item);
  }
  const history = [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a));
  const summaries = HORIZONS.map((horizon) => {
    const rows = predictions.filter((item) => item.horizonDays === horizon);
    const total = detail.predictionSummary.find((item) => item.horizonDays === horizon);
    const evaluated = total?.evaluated ?? 0;
    return { horizon, latest: rows[0] ?? null, evaluated, hitRate: evaluated && total ? total.hits / evaluated : null };
  });

  return <main className="monitor-shell">
    <section className="hero-panel">
      <div><p className="eyebrow">{"\uC885\uBAA9 \uC0C1\uC138"}</p><h1>{detail.name} <small className="detail-inline-code">{detail.ticker}</small></h1>
        <p className="hero-copy">{[detail.market, detail.marketSegmentName, detail.sectorName].filter(Boolean).join(" / ") || "-"}</p></div>
      <div className="hero-meta"><span>{"\uC7AC\uBB34 \uD310\uC815"}</span><strong className={`judgement-badge ${getFinancialJudgementTone(detail.finance.judgement)}`}>{getFinancialJudgementLabel(detail.finance.judgement)}</strong><small>{detail.finance.reportDate ? `${"\uC7AC\uBB34 \uAE30\uC900 "}${detail.finance.reportDate}` : "\uC7AC\uBB34 \uC815\uBCF4 \uC5C6\uC74C"}</small></div>
    </section>
    <div className="detail-actions"><Link className="detail-link" href={detail.selectedIndustry ? `/industry/${encodeURIComponent(detail.selectedIndustry)}` : "/"}>{detail.selectedIndustry ? `${detail.selectedIndustry} ${"\uC5C5\uC885\uC73C\uB85C \uB3CC\uC544\uAC00\uAE30"}` : "\uBA54\uC778\uC73C\uB85C \uB3CC\uC544\uAC00\uAE30"}</Link></div>

    <section className="panel"><div className="panel-header"><div><p className="eyebrow">{"\uCD5C\uC2E0 \uC2DC\uC138"}</p><h2>{"\uC2DC\uC7A5 \uC694\uC57D"}</h2><small>{"\uAE30\uC900\uC77C "}{detail.current.tradeDate ?? "-"}</small></div></div>
      <div className="detail-kv-grid">
        {[ [detail.current.volume === 0 ? "\uCD5C\uC2E0 \uAE30\uC900\uAC00(\uBBF8\uCCB4\uACB0)" : "\uD604\uC7AC\uAC00", money(detail.current.closePrice)], ["\uB4F1\uB77D\uB960", pct(detail.current.changeRate)], ["\uAC70\uB798\uB7C9", money(detail.current.volume)], ["\uAC70\uB798\uB300\uAE08", money(detail.current.tradingValue)], ["\uC2DC\uAC00\uCD1D\uC561", money(detail.current.marketCap)], ["\uC0C1\uC7A5\uC8FC\uC2DD\uC218", money(detail.current.sharesOutstanding)], ["\uC678\uAD6D\uC778 \uBCF4\uC720", ratio(detail.current.foreignOwnershipRate)] ].map(([name, value]) => <div className="detail-kv-card" key={name}><span>{name}</span><strong>{value}</strong></div>)}
      </div>
      {detail.current.volume === 0 ? <p className="chart-caption">{"\uCD5C\uC2E0 DB \uAE30\uC900\uAC00\uB294 \uCCB4\uACB0 \uC5C6\uB294 \uAC00\uACA9\uC785\uB2C8\uB2E4."}{detail.lastTraded ? ` ${"\uCD5C\uADFC \uC2E4\uC81C \uCCB4\uACB0"} ${detail.lastTraded.tradeDate} · ${money(detail.lastTraded.closePrice)}${"\uC6D0"}` : ` ${"\uC2E4\uC81C \uCCB4\uACB0 \uC774\uB825 \uC5C6\uC74C"}`}</p> : null}
    </section>

    <section className="panel"><div className="panel-header"><div><p className="eyebrow">{"\uC7AC\uBB34 \uC9C0\uD45C"}</p><h2>{"\uCD5C\uC2E0 \uC800\uC7A5 \uC7AC\uBB34 \uC815\uBCF4"}</h2><small>{"\uACF5\uC2DC\uB41C \uC7AC\uBB34 \uC790\uB8CC \uAE30\uC900 "}{detail.finance.reportDate ?? "-"} · {"\uC218\uC2E0 "}{detail.finance.disclosedAt ?? "-"}</small></div></div>
      <div className="detail-kv-grid">{financialSignals.map(item => {
        const tone=item.value===null || !Number.isFinite(item.value) ? "missing" : item.kind==="debt" ? (item.value>=0 && item.value<=2 ? "good" : "bad") : item.kind==="coverage" ? (item.value>=1 ? "good" : "bad") : item.value>0 ? "good" : item.value<0 ? "bad" : "neutral";
        const colors=tone==="good" ? {backgroundColor:"#dcf3e5",borderColor:"#8ac9a3",color:"#14532d"} : tone==="bad" ? {backgroundColor:"#fde2e2",borderColor:"#e8a3a3",color:"#8f1d1d"} : {backgroundColor:"#f3f5f3",borderColor:"#d4d9cc",color:"#47534a"};
        const label=tone==="good" ? "양호" : tone==="bad" ? "주의" : tone==="missing" ? "자료 없음" : "중립";
        return <div className="detail-kv-card" key={item.name} style={colors} title={item.rule}>
          <span style={{color:"inherit"}}>{item.name}</span><strong style={{color:"inherit"}}>{item.formatted}</strong>
          <small style={{color:"inherit"}}>{label}</small>
        </div>;
      })}</div>
      <details style={{marginTop:12}}><summary>재무 신호 표시 기준</summary><p>수익성 지표는 양수이면 양호, 음수이면 주의, 0이면 중립으로 표시합니다. 부채비율은 0~200% 양호, 200% 초과 또는 음수는 주의입니다. 이자보상배율·유동비율·당좌비율은 1배 이상 양호, 미만은 주의입니다. 결측값은 자료 없음으로 표시합니다.</p><p>화면 표시용 기준이며 업종별 적정 수준이나 재무 통과 판정과는 다를 수 있습니다.</p></details>
      {detail.finance.reason ? <p className="hero-copy">{detail.finance.reason}</p> : null}
    </section>

    <StockChart history={detail.chartHistory ?? []} />

    <section className="panel"><div className="panel-header"><div><p className="eyebrow">{"\uAC1C\uBCC4 \uBAA8\uB378 \uC131\uB2A5"}</p><h2>{"\uB204\uC801 \uC608\uCE21 \uC131\uB2A5"}</h2><small>{"\uC608\uCE21 \uC774\uB825\uACFC \uD3C9\uAC00\uAC00 DB\uC5D0 \uC801\uC7AC\uB41C \uACB0\uACFC\uB9CC \uD45C\uC2DC\uD569\uB2C8\uB2E4. \uD3C9\uAC00 \uC644\uB8CC \uAC74\uC218\uB97C \uD568\uAED8 \uD655\uC778\uD558\uC138\uC694."}</small></div></div>
      <div className="table-block stock-individual-history-scroll">
        <div className="table-row header stock-individual-history-row">
          <span>평가 구분</span>{HORIZONS.map(horizon => <span key={horizon}>{horizon}D</span>)}
        </div>
        <div className="table-row stock-individual-history-row">
          <span><strong>누적 예측 성능</strong></span>
          {summaries.map(({ horizon, latest, evaluated, hitRate }) => <span key={horizon}>
            <strong>{hitRate === null ? "평가 대기" : `적중률 ${ratio(hitRate)}`}</strong>
            <small>{evaluated}건 평가 완료</small>
            <small>최신 예측 {latest?.predictionDate ?? "—"}</small>
            {latest ? <small style={{ overflowWrap: "anywhere" }}>모델 {latest.modelVersion}</small> : <small>저장된 예측 없음</small>}
          </span>)}
        </div>
      </div>
    </section>

    <section className="panel"><div className="panel-header"><div><p className="eyebrow">PREDICTION HISTORY</p><h2>{"\uB0A0\uC9DC\uBCC4 \uC608\uCE21 \uBC0F \uC801\uC911 \uC5EC\uBD80"}</h2><small>{"\uD589\uC740 \uC608\uCE21 \uAE30\uC900\uC77C\uC785\uB2C8\uB2E4. \uAC01 \uAE30\uAC04 \uCE78\uC5D0 \uC608\uCE21\uAC12, \uC2E4\uC81C \uC218\uC775\uB960, \uD3C9\uAC00 \uC0C1\uD0DC\uC640 \uBAA9\uD45C\uC77C\uC744 \uD45C\uC2DC\uD569\uB2C8\uB2E4."}</small></div></div>
      <div className="table-block stock-individual-history-scroll"><div className="table-row header stock-individual-history-row"><span>{"\uC608\uCE21 \uAE30\uC900\uC77C"}</span>{HORIZONS.map((horizon) => <span key={horizon}>{horizon}D</span>)}</div>
        {history.map(([date, horizons]) => <div className="table-row stock-individual-history-row" key={date}><span><strong>{date}</strong></span>{HORIZONS.map((horizon) => { const item = horizons.get(horizon); return <span key={horizon}>{item ? <><strong>{"\uC0C1\uC2B9 \uD655\uB960 "}{ratio(item.probability)}</strong><small>{"\uC608\uC0C1 "}{pct(item.expectedReturn)}</small><small>{"\uC2E4\uC81C "}{pct(item.actualReturn)} · {item.hitFlag === null ? "\uD3C9\uAC00 \uB300\uAE30" : item.hitFlag === 1 ? "\uC801\uC911" : "\uBBF8\uC801\uC911"}</small><small>{"\uBAA9\uD45C "}{item.targetDate ?? "-"}</small></> : "-"}</span>; })}</div>)}
        {history.length === 0 ? <div className="table-empty">{"\uC800\uC7A5\uB41C \uAC1C\uBCC4 \uBAA8\uB378 \uC608\uCE21 \uC774\uB825\uC774 \uC544\uC9C1 \uC5C6\uC2B5\uB2C8\uB2E4."}</div> : null}
      </div>
    </section>


  </main>;
}
