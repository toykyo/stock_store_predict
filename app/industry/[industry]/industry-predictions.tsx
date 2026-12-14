import { getIndustryModelPredictions } from '../../monitoring/data';

export default async function IndustryPredictions({ industry }: { industry: string }) {
  const rows = await getIndustryModelPredictions(industry);
  return <section className="panel" aria-label="산업군 모델 예측">
    <div className="panel-header"><div><p className="eyebrow">INDUSTRY FORECAST</p>
      <h2>산업군 전체 모집단 예측</h2>
      <p>재무기준을 통과한 전체 구성 종목의 동일가중 수익률이 기준일 대비 상승할 확률입니다. 기간은 거래일 기준입니다.</p>
    </div></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
      {rows.map(row => <article key={row.horizon} style={{ border: '1px solid #d4d9cc', borderRadius: 14, padding: 16 }}>
        <h3>{row.horizon}D · {row.horizon}거래일 후</h3>
        <p style={{ fontSize: 26, fontWeight: 700, margin: '12px 0' }}>{row.probability === null ? (row.modelVersion ? '예측 대기' : '모델 없음') : `${(row.probability * 100).toFixed(1)}%`}</p>
        <p>{row.probability === null ? '저장된 예측이 없습니다.' : '상승 확률'}</p>
        <p>예측 기준일: {row.predictionDate ?? '—'}</p>
        <p>예측 목표일: {row.targetDate ?? '—'}</p>
        <p>예측 모집단: {row.populationCount === null ? '—' : `${row.populationCount}종목`}</p>
        <p>모델 상태: {row.modelVersion ? '활성' : '미생성'}</p>
        <p>모델 생성: {row.modelCreated ?? '—'}{row.modelCreated ? ' (한국시간)' : ''}</p>
        <hr />
        <p>누적 방향 적중률: {row.accuracy === null ? '평가 대기' : `${(row.accuracy * 100).toFixed(1)}%`}</p>
        <p>평가 완료: {row.evaluatedCount}건</p>
        {row.modelVersion && <details><summary>모델 버전</summary><small style={{ overflowWrap: 'anywhere' }}>{row.modelVersion}</small></details>}
      </article>)}
    </div>
    <p style={{ marginTop: 12 }}>누적 평가는 이 업종의 이전 모델을 포함하며, 목표일이 지난 예측 중 기준일별 최초 발행 예측을 한 번만 집계합니다. 상승 확률은 예상 수익률이나 적중률이 아닙니다.</p>
  </section>;
}
