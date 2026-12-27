import Link from "next/link";
import type { InvestmentOpportunities, InvestmentOpportunity } from "./home-investment-opportunities";

const horizons = [1, 5, 20, 60] as const;
const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const signedPercent = (value: number) => `${value >= 0 ? "+" : ""}${percent(value)}`;

function StockCandidate({ item }: { item: InvestmentOpportunity }) {
  return <article className="home-opportunity-card">
    <Link href={`/stocks/${encodeURIComponent(item.ticker)}`} className="home-opportunity-stock">
      <span><strong>{item.name}</strong><small>{item.ticker} · {item.industry}</small></span>
      <span aria-hidden="true">↗</span>
    </Link>
    <div className="home-opportunity-probability">
      <span>목표일 상승 확률 <small>모델 추정</small></span>
      <strong>{percent(item.probability)}</strong>
    </div>
    <div className="home-opportunity-meter" aria-hidden="true"><span style={{ width: percent(item.probability) }} /></div>
    <dl className="home-opportunity-facts">
      <div><dt>기준일 종가</dt><dd>{item.predictionDate} · {item.referenceClose.toLocaleString("ko-KR")}원</dd></div>
      <div><dt>보유 비교 기간</dt><dd>{item.horizonDays}거래일 · 목표 {item.targetDate}</dd></div>
      <div><dt>과거 방향 적중</dt><dd>{item.evaluatedCount}건 중 {percent(item.directionAccuracy, 0)} · Brier {item.brier.toFixed(3)}</dd></div>
    </dl>
    <details className="home-opportunity-details">
      <summary>기준 데이터 보기</summary>
      <p>최근 5거래일 수익률 {item.fiveDayReturn === null ? "자료 없음" : signedPercent(item.fiveDayReturn)} · 20일 이동평균 대비 {item.priceVsMa20 === null ? "자료 없음" : signedPercent(item.priceVsMa20)} · 20일 평균 대비 거래량 {item.relativeVolume20d === null ? "자료 없음" : `${item.relativeVolume20d.toFixed(2)}배`}</p>
      <small title={item.modelVersion}>예측 모델 {item.modelVersion}</small>
    </details>
  </article>;
}

export function HomeOpportunities({ data }: { data: InvestmentOpportunities }) {
  const current = data.asOf !== null && data.asOf === data.predictionDate;
  return <section className="home-opportunities" aria-label="모델 기반 종목 검토 후보">
    <div className="home-section-heading"><div><span>MODEL OPPORTUNITIES</span><h2>보유 기간별 종목 검토 후보</h2>
      <p>선정 종목의 활성 모델 예측과 실제 누적 평가를 함께 확인합니다.</p></div>
      <small>예측 기준일 {data.predictionDate ?? "-"}</small>
    </div>
    <p className="home-opportunity-note">표시한 확률은 <strong>주식분할 등을 반영해 조정한 주가의 목표일 수익률이 0%보다 높을 모델 추정치</strong>입니다. 과거 적중률과는 다르며, 수익률 크기나 도중에 이익을 실현할 확률은 예측하지 않습니다. 실제 매수가·수수료·세금도 반영하지 않습니다.</p>
    {!current ? <p className="home-opportunity-empty">최신 시세 기준일과 활성 모델 예측 기준일이 일치하지 않아 후보 표시를 보류합니다. 시세 {data.asOf ?? "없음"} · 예측 {data.predictionDate ?? "없음"}</p>
      : <div className="home-opportunity-grid">
        {horizons.map(horizon => {
          const items = data.opportunities.filter(item => item.horizonDays === horizon);
          return <div className="home-opportunity-horizon" key={horizon}>
            <div className="home-opportunity-horizon-heading"><strong>{horizon}거래일</strong><small>{items.length ? `상위 ${items.length}종목` : "검증 대기"}</small></div>
            {items.length ? <div className="home-opportunity-list">{items.map(item => <StockCandidate key={item.ticker} item={item} />)}</div>
              : <p className="home-opportunity-empty">{horizon === 60 ? "아직 평가가 완료된 60일 예측이 없어 추천 후보를 선정하지 않았습니다." : horizon === 1 ? "목표일 장 시작 전 발행한 예측의 누적 평가가 부족해 후보를 선정하지 않았습니다." : "현재 기준을 통과한 종목이 없습니다."}</p>}
          </div>;
        })}
      </div>}
    <p className="home-opportunity-policy">선정 기준: 목표일이 아직 시작되지 않은 예측 · 모델 상승 확률 55% 이상 · 해당 종목·기간의 과거 평가 20건 이상 · 방향 적중률 50% 이상 · Brier 점수 0.25 이하. 과거 성능에는 목표일 장 시작 전 발행한 첫 예측만 사용합니다.</p>
  </section>;
}
