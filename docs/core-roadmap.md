# Core Roadmap

## 목적

이 문서는 앞으로 중간에 다른 UI 작업, 실험, 데이터 보강 작업이 들어오더라도
반드시 계속 추적해야 할 기본업무를 고정하는 기준 문서다.

핵심 원칙은 다음과 같다.

1. 데이터 수집은 일회성 구현이 아니라 nightly + backfill + 품질점검까지 포함해야 한다.
2. 새로운 변수는 `수집 가능`, `적재 안정화`, `feature 반영`, `모델 검증` 순서로만 승격한다.
3. 임시 실험은 가능하지만, 기본업무 우선순위를 밀어내면 안 된다.
4. `full_parameter_checklist.txt`의 상태 갱신은 이 문서를 기준으로 한다.

## 상시 기본업무

### 1. 데이터 레이어 안정화

반드시 계속 진행해야 하는 항목:

- Kiwoom raw 데이터 수집 안정화
- DART 재무 데이터 적재 안정화
- 공통 매크로 데이터 적재 안정화
- nightly 누락/실패 감시
- backfill 진행률 관리

완료 기준:

- 주요 raw table이 nightly에서 자동 갱신된다.
- backfill 시작일 기준으로 가능한 범위까지 적재된다.
- 소스 한계로 비어 있는 구간은 `정상 empty`로 구분해 기록된다.
- 모델 학습 전 필수 테이블 누락 여부를 자동 점검한다.

### 2. 피처 레이어 확장

반드시 계속 진행해야 하는 항목:

- Kiwoom 신규 변수의 feature join
- 재무비율/재무판단 로직의 feature화
- 매크로 공통 변수 및 interaction feature 확장
- 종목별/섹터별 추가 driver 정의

완료 기준:

- raw만 있는 상태가 아니라 `stock_feature_daily`, `sector_feature_daily`까지 연결된다.
- 각 feature는 설명, source, 갱신주기, 결측 처리 기준이 정리된다.
- feature 추가 후 모델 재학습과 평가 이력이 남는다.

### 3. 모델 운영 고도화

반드시 계속 진행해야 하는 항목:

- stock 모델 중심 운영
- 선필터 -> 모델 -> 후검증 흐름 유지
- weight simulation / ablation 정례화
- trend / rebound / neutral 분리 검증

완료 기준:

- 새 feature 반영 때마다 `train -> evaluate -> predict`가 재실행된다.
- 어떤 변수를 넣고 뺐는지 ablation 이력이 남는다.
- 추천 결과에 대해 재무판단, reject 사유, 전략 타입이 함께 노출된다.

### 4. 모니터링/설명력 강화

반드시 계속 진행해야 하는 항목:

- 추천 결과 설명력 강화
- 종목 상세 페이지 보강
- 현재 시장 상태 보드 개선
- batch / nightly 상태 시각화

완료 기준:

- 사용 중인 핵심 feature를 화면에서 확인할 수 있다.
- 추천 사유와 경고 사유가 같이 보인다.
- sector는 예측이 아니라 현재 상태 요약 기준으로 유지된다.

## 우선순위

### P0. 항상 먼저 유지할 것

- nightly가 최신 데이터를 정상 반영하는지 확인
- Kiwoom / DART / macro 핵심 소스 실패 여부 확인
- 모델 재학습에 필요한 feature table 무결성 확인

### P1. 현재 가장 중요한 진행축

1. Kiwoom 신규 변수의 full feature 반영
2. 재무판단 로직을 실제 선필터/후검증에 안정적으로 반영
3. 매크로 공통 변수의 추가 확보와 interaction 검증
4. stock 추천 화면의 설명력 강화

### P2. 바로 다음 확장축

1. 종목별/섹터별 driver 확장
2. 글로벌 peer / 원자재 / 중국 proxy 보강
3. 이벤트성 변수(전쟁, 정책, 규제, 선거) 구조화
4. 뉴스/텍스트 계층 추가

## 현재 기준 실행 순서

### 단계 1. 수집 안정화

- Kiwoom endpoint별 적재 범위 확인
- backfill 가능 범위 확인
- nightly 누락 점검

산출물:

- raw table 상태표
- 최근 적재일
- 비어 있는 구간/지원 불가 구간 기록

### 단계 2. feature 완성도 올리기

- raw -> feature join 미완료 항목 우선 연결
- 재무판단식 계열을 `stock_financial_asof_daily` 기반으로 고정
- 공통 매크로 변수와 sector/stock interaction 확대

산출물:

- feature dictionary
- 추가된 컬럼 목록
- 결측 처리 규칙

### 단계 3. 모델 검증 체계화

- 신규 feature 추가 후 재학습
- evaluate 결과 저장
- ablation / weight simulation 자동 반복

산출물:

- keep / drop 후보
- 변수별 weight 실험 결과
- trend / rebound / neutral 품질 비교

### 단계 4. UI/설명력 반영

- stock prediction 중심 화면 유지
- 종목 상세 설명 확장
- 추천/보류/제외 사유 표기

산출물:

- monitoring 반영
- detail page 반영
- finance review / reject 사유 노출

## 이번에 추가로 반영해야 할 공통 외생 변수 범주

다음 범주는 별도 하위 계획으로 계속 채워 넣는다.

1. 금리/유동성: 한국금리, 미국금리, 스프레드, 신용스프레드
2. 환율/달러: USD/KRW, DXY
3. 위험선호: VIX, VKOSPI, KOSDAQ-KOSPI
4. 원자재: WTI, Brent, Gold, Copper, 산업별 원재료
5. 중국/교역: 중국 proxy, 물동량, 수출 사이클
6. 정책/정치: 전쟁, 제재, 선거, 규제
7. 경기심리: 미국 소비자심리, PMI, surprise index
8. 산업별 driver: 반도체, 화학, 금융, 운송, 바이오 등

## 운영 규칙

1. 새 데이터 소스가 생기면 먼저 이 문서의 어느 범주에 들어가는지 정한다.
2. 범주에 넣지 못한 변수는 ad hoc으로 모델에 바로 넣지 않는다.
3. 구현 상태는 `TODO`, `PARTIAL`, `DONE`으로만 관리한다.
4. `PARTIAL`은 raw 적재만 되었거나 feature 반영만 된 상태를 의미한다.
5. `DONE`은 nightly 반영 + feature 반영 + 모델 검증까지 끝난 상태다.

## 다음 우선 실행 항목

1. Kiwoom raw 중 `PARTIAL` 항목의 feature join 마무리
2. 재무판단식별 점수/배지 기준 확정
3. macro interaction ablation 정례화
4. 공통 외생 변수 후보를 `full_parameter_checklist.txt`에 계속 추가
