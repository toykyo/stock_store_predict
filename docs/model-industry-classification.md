# 모델용 산업 분류 business-v1

키움 `stock_industry_classification` 및 `stock_master.sector_*`는 수정하지 않는다.
15개 산업군, **62개** 사업 세부군을 별도 관리한다. 제안 당시 60개 표기는 합산 오류였다.

## 저장 구조

- `model_business_group`: 버전별 62개 분류 사전.
- `stock_model_industry_history`: 종목별 산업군/세부군, 보조 태그, 근거, 기록 시각과 적용 시작일의 추가형 이력.
- `stock_model_industry_current`: 종목별 최신 결정. `classified` 또는 `needs_review`.
- 키움 원분류와 새 분류는 별개다. 기존 반도체 override도 덮어쓰지 않는다.

초기 2,962종목 모두에 상태를 저장했다. 762종목 배정(개별 근거 12, 좁은 키움 업종 대응 240,
2026-04-21 KRX 세부 업종 대응 510), 나머지 2,200은 검토 대상이다.
KRX 대응은 회사명이 일치하고 의미가 좁은 업종만 사용했다. 전체 종목의 최신 사업보고서 검토를 완료한 것은 아니다.
특수목적 기계, 의료기기, 화학, 소프트웨어 등의 넓은 원분류나 테마만으로 세부군을 추측하지 않는다.
삼성전자의 메모리·종합반도체 배정은 연구용 주력 배정이며 전체 매출에서 메모리가 항상 1위라는 뜻은 아니다.

## 학습/예측 연결

`getTrainingDataset`, `getLatestPredictionFeatureRows`, `getHistoricalPredictionFeatureRows`가
동일한 `attachModelIndustries`를 사용한다. 원래 `sector_*` 필드는 유지하고 다음 필드를 추가한다.

- `model_industry_key/label`, `model_business_group/label`
- `model_taxonomy_version`, `model_classification_mode/status/id`
- `model_industry_known`, 산업군 15개 및 세부군 62개 one-hot 수치 특징

신규 stock/stock_1d baseline 학습의 후보 특징에도 새 분류를 추가했다. 기존 학습된 모델 파일은 변경하지 않았다.
기존 키움 업종별 모델과 업종 수익률·순위 특징은 비교용으로 유지된다. 새 세부군의 수익률/순위를 재계산한 것은 아니다.
새 분류 기반 종목별 연구는 아래 선택 옵션을 사용한다. ticker 또는 businessGroup을 지정하면 기존 3% 표본 제한을 적용하지 않는다.
이 변경은 개별 모델을 일괄 생성하거나 정확도 개선을 보장하는 작업이 아니다.

```js
// 당시 알고 있던 분류만 사용: 기본값
await getTrainingDataset(client, 'stock_1d', {
  ticker: '336570', businessGroup: 'medical_aesthetic', mode: 'asof'
});
// 현재 분류로 과거 데이터를 묶는 연구. 당시 시점의 분류를 재현한 백테스트가 아님.
await getTrainingDataset(client, 'stock_1d', {
  ticker: '336570', businessGroup: 'medical_aesthetic', mode: 'current_snapshot'
});
```

기본 `asof`는 기록한 UTC 날짜 다음 날부터 분류를 사용할 수 있다. 최초 적용일은 2026-09-21이다.
이전 가격 행의 새 분류는 unknown/0이다. 현재 분류를 과거로 소급 적용하지 않는다.
`current_snapshot`을 쓰는 연구 결과에는 해당 모드를 반드시 기록해야 한다. 신규 그룹 필터에서 unknown 종목을 키움 업종으로 대체하지 않는다.

## 운영 및 검토

프로젝트 루트에서:

```powershell
node --env-file=.env scripts/refresh-model-industries.mjs
node --test scripts/tests/model-industries.test.mjs
node --env-file=.env scripts/import-model-industries.mjs reviewed.json
```

nightly에서 학습 직전에 refresh를 실행한다. 신규 종목은 동일 규칙을 적용하며 근거가 부족하면 검토 상태로 등록한다.
자동 분류의 근거/결정이 바뀌면 새 이력을 추가한다. 수동 검토 결정은 nightly가 덮어쓰지 않는다.
전체 nightly는 검증 목적으로 실행하지 않았다(메일·학습·예측 부수 효과 방지).

`reviewed.json` 예시:

```json
[
  {
    "ticker": "336570",
    "groupKey": "medical_aesthetic",
    "tags": ["laser", "radiofrequency"],
    "sourceUrl": "https://wtlaser.com/",
    "note": "검토한 제품/사업보고서와 해당 사업 근거를 기록"
  }
]
```

검토 명령은 입력 검증 후 한 트랜잭션으로 새 이력을 추가한다. 수동 적용일을 과거로 지정하는 기능은 없다.
원본 데이터 변경 없이 새 분류 근거를 축적한다. 이름 변경·사업 재편, 복합 사업, 지주회사는 별도 검토가 필요하다.
5종목 선정은 `classified` 세부군 내에서 데이터 품질·유동성 등 추가 기준으로 진행해야 한다.

검증 결과/전체 분류/검토 큐:
`D:/Project/forex-factory-collector/artifacts/model-industries/`
