import type { VariableRow } from '../operations/data/variable-catalog';
import names from './variable-names.json';

export function mapVariableCatalog(r: Record<string, any>): VariableRow {
  const key=String(r.key);
  const event=key.startsWith('event_');
  const derived=key.endsWith('_lag1')||key.endsWith('_avg5');
  const sourceKey=derived?key.replace(/_(lag1|avg5)$/,''):key;
  const semiconductor=/^(sox_|semiconductor_|semiconductor_peer_)/.test(key);
  const common=/^(kospi_|kosdaq_|usdkrw_|nasdaq_|us_2y_yield$)/.test(key);
  const scope=semiconductor?'반도체 전용':event?'경제 이벤트':common?'공통':r.sectors?.length?'업종 지정':r.macro_snapshot_date?'공통 후보':'종목·파생';
  const hasInput=(r.stock_available??0)>0||r.macro_available===true||!!r.event_snapshot_date||derived&&Number(r.models)>0;
  const hasCollected=!!r.observation_date||!!r.external_date;
  const models=Number(r.models);
  const dates=[r.observation_date&&`업종 관측 ${r.observation_date}`,r.external_date&&`전용 수집 ${r.external_date}`,
    r.stock_snapshot_date&&`종목 입력 ${r.stock_snapshot_date}`,r.macro_snapshot_date&&`시장 입력 ${r.macro_snapshot_date}`,
    r.event_snapshot_date&&`이벤트 신호 ${r.event_snapshot_date}`].filter(Boolean).join(' / ');
  let reason=models?'활성 모델 입력으로 확인됨. 최신 값 유무는 수집 현황에서 별도 확인하세요.':
    hasInput?'현재 활성 모델에서 선택되지 않음 · 구체적인 제외 사유는 미기록':
    hasCollected?'수집 기록 있음 · 학습 입력 연결 또는 충분한 이력 확보 여부 확인 필요':
    '조회한 관측·최신 입력 테이블에서 유효값 미확인 · 과거 이력이나 다른 원천의 미수집을 의미하지 않음';
  if(key.startsWith('event_japan_')) reason='일본 경제 이벤트는 사용자 설정에 따라 학습에서 제외';
  const dict=names as Record<string,string>;
  return { key,name:r.name??dict[key]??(derived?`${dict[sourceKey]??sourceKey} · ${key.endsWith('_lag1')?'직전 거래일':'최근 5거래일 평균'}`:null)??`${key} (의미 설명 미등록)`,scope,
    source:r.external_provider??r.provider??(derived?'업종 전체 실측 집계에서 계산':event?'Forex Factory → macro_release_signal_daily':r.macro_snapshot_date?'macro_feature_daily (가공 입력)':r.stock_snapshot_date?'stock_feature_daily (종목 가공 입력)':'출처 매핑 미등록'),
    cadence:r.cadence??(derived?'거래일':event?'발표 이벤트 → 일별 신호':r.stock_snapshot_date||r.macro_snapshot_date?'거래일':'주기 미등록'),
    collection:derived&&models>0?'활성 모델에서 계산·사용':hasInput?'최신 입력에 값 있음':hasCollected?'수집 기록 있음 / 최신 입력 미확인':'최신 입력 유효값 미확인',
    date:dates||'확인된 날짜 없음',
    availability:derived?'원본의 해당 거래일 값이 모두 있을 때만 계산':r.stock_total?`최신 종목 행 ${r.stock_available}/${r.stock_total} 유효 (0 포함)`:
      r.released_at?`최근 발표 ${String(r.released_at).slice(0,10)} · 신호 값과 발표 원본은 구분`:'',
    reason,models,sectors:r.sectors??[],users:r.users??[] };
}
