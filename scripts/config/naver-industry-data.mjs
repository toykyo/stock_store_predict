import {KOSIS_PROXY_SERIES,SECTOR_KOSIS_PROXY_CODES,kosisProxyFactorKey} from "./industry-kosis-proxy-registry.mjs";
import {CUSTOMS_EXPORT_CODES,SECTOR_CUSTOMS_EXPORT_CODES,customsExportFactorKey} from "./industry-customs-export-registry.mjs";

const source = (provider, url) => ({ provider, url });

export const FACTORS = {
  sox_return_1d: { name: "필라델피아 반도체 지수 1일 수익률", unit: "ratio", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "sox_return_1d", ...source("FRED", "https://fred.stlouisfed.org/series/SOXNS") },
  nasdaq_return_1d: { name: "NASDAQ 1일 수익률", unit: "ratio", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "nasdaq_return_1d", ...source("FRED", "https://fred.stlouisfed.org/series/NASDAQCOM") },
  semiconductor_ai_capex_yoy: { name: "글로벌 AI 설비투자 증가율", unit: "ratio", cadence: "quarterly", status: "collected", table: "market_daily_factors", field: "semiconductor_ai_capex_yoy", ...source("SEC Company Facts", "https://www.sec.gov/edgar/sec-api-documentation") },
  semiconductor_tsmc_revenue_yoy: { name: "TSMC 월매출 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", table: "market_daily_factors", field: "semiconductor_tsmc_revenue_yoy", ...source("TSMC IR", "https://investor.tsmc.com/english/monthly-revenue") },
  semiconductor_dram_price_spot: { name: "DRAM 현물가격", unit: "USD", cadence: "daily", status: "awaiting_data", table: "market_daily_factors", field: "semiconductor_dram_price_spot", ...source("반도체 외부지표 피드", "") },
  semiconductor_nand_price_spot: { name: "NAND 현물가격", unit: "USD", cadence: "daily", status: "awaiting_data", table: "market_daily_factors", field: "semiconductor_nand_price_spot", ...source("반도체 외부지표 피드", "") },
  wti_return_5d: { name: "WTI 5일 수익률", unit: "ratio", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "wti_return_5d", ...source("FRED", "https://fred.stlouisfed.org/series/DCOILWTICO") },
  brent_return_5d: { name: "브렌트유 5일 수익률", unit: "ratio", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "brent_return_5d", ...source("FRED", "https://fred.stlouisfed.org/series/DCOILBRENTEU") },
  copper_return_5d: { name: "구리 5일 수익률", unit: "ratio", cadence: "daily", status: "partial", table: "macro_feature_daily", field: "copper_return_5d", ...source("Yahoo Finance/FRED", "https://fred.stlouisfed.org/series/PCOPPUSDM") },
  china_proxy_return_5d: { name: "중국 주식시장 프록시 5일 수익률", unit: "ratio", cadence: "daily", status: "partial", table: "macro_feature_daily", field: "china_proxy_return_5d", ...source("Alpha Vantage", "https://www.alphavantage.co/documentation/") },
  china_pmi_manufacturing: { name: "중국 제조업 PMI", unit: "index", cadence: "monthly", status: "partial", table: "macro_feature_daily", field: "china_pmi_manufacturing", ...source("중국 국가통계국", "https://www.stats.gov.cn/english/") },
  china_ppi_yoy: { name: "중국 생산자물가 상승률", unit: "ratio", cadence: "monthly", status: "partial", table: "macro_feature_daily", field: "china_ppi_yoy", ...source("중국 국가통계국", "https://www.stats.gov.cn/english/") },
  usdkrw_return_1d: { name: "원/달러 환율 1일 수익률", unit: "ratio", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "usdkrw_return_1d", ...source("한국은행 ECOS", "https://ecos.bok.or.kr/api/") },
  us_2y_yield: { name: "미국 국채 2년 금리", unit: "percent", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "us_2y_yield", ...source("FRED", "https://fred.stlouisfed.org/series/DGS2") },
  kr_export_yoy: { name: "한국 수출 증가율", unit: "ratio", cadence: "monthly", status: "collected", table: "macro_feature_daily", field: "kr_export_yoy", ...source("한국은행 ECOS", "https://ecos.bok.or.kr/api/") },
  kr_consumer_sentiment: { name: "한국 소비자심리지수", unit: "index", cadence: "monthly", status: "collected", table: "macro_feature_daily", field: "kr_consumer_sentiment", ...source("한국은행 ECOS", "https://ecos.bok.go.kr/api/") },
  kr_3y_yield: { name: "국고채 3년 금리", unit: "percent", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "kr_3y_yield", ...source("한국은행 ECOS", "https://ecos.bok.go.kr/api/") },
  kr_term_spread_10y_3y: { name: "국고채 10년-3년 금리차", unit: "percent_point", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "kr_term_spread_10y_3y", ...source("한국은행 ECOS", "https://ecos.bok.go.kr/api/") },
  kr_credit_spread_aa_minus_3y: { name: "회사채 AA-와 국고채 3년 금리차", unit: "percent_point", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "kr_credit_spread_aa_minus_3y", ...source("한국은행 ECOS", "https://ecos.bok.go.kr/api/") },
  kosdaq_excess_return_vs_kospi: { name: "코스닥-코스피 초과수익률", unit: "ratio", cadence: "daily", status: "collected", table: "macro_feature_daily", field: "kosdaq_excess_return_vs_kospi", ...source("KRX", "https://data.krx.co.kr/") },
  scfi_return_5d: { name: "상하이 컨테이너 운임지수 5일 변화율", unit: "ratio", cadence: "weekly", status: "partial", table: "macro_feature_daily", field: "scfi_return_5d", observedDateField: "scfi_observed_date", ...source("NLIC 공개 페이지", "https://www.nlic.go.kr/") },
  bdi_return_5d: { name: "Baltic Dry Index 5일 변화율", unit: "ratio", cadence: "daily", status: "awaiting_data", table: "macro_feature_daily", field: "bdi_return_5d", observedDateField: "bdi_observed_date", ...source("Baltic Exchange", "https://www.balticexchange.com/") },
  wti_naphtha_spread: { name: "나프타-WTI 가격 차이", unit: "USD_per_bbl", cadence: "daily", status: "collected", ...source("KNOC Opinet", "https://www.opinet.co.kr/glopopdSelect.do"), rationale: "Daily observations are collected and available to chemical-only model comparison; production promotion follows validation." },
  naphtha_dubai_spread: { name: "나프타-Dubai 가격 차이", unit: "USD_per_bbl", cadence: "daily", status: "collected", ...source("KNOC Opinet", "https://www.opinet.co.kr/glopopdSelect.do"), rationale: "Point-in-time daily observations are required in chemical industry and selected-stock models." },
  petrochemical_product_spread: { name: "에틸렌·프로필렌·PX 등 제품-원료 스프레드", unit: "USD", cadence: "weekly", status: "planned", ...source("가격 데이터 공급원 미확정", "") },
  lithium_nickel_prices: { name: "리튬·니켈 원자재 가격", unit: "USD", cadence: "daily", status: "planned", ...source("공공/라이선스 공급원 검토 필요", "") },
  auto_exports: { name: "자동차 수출 금액·대수", unit: "KRW_or_units", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  semiconductor_exports: { name: "반도체 수출액·물량", unit: "KRW_or_weight", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  electronics_exports: { name: "전자·디스플레이 수출액·물량", unit: "KRW_or_weight", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  chemical_exports: { name: "화학제품 수출액·물량", unit: "USD_and_kg", cadence: "monthly", status: "partial", catalogTable: "industry_factor_observation", catalogField: "chemical_exports_usd_hs* / chemical_exports_kg_hs*", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15101609/openapi.do"), rationale: "HS 28/29/31/32/38/39 and selected 4-digit lines are collected by refresh_chemical_customs_exports.mjs. Historical publication timestamps and revision vintages need validation before model use." },
  steel_exports: { name: "철강·비철금속 수출액·물량", unit: "KRW_or_weight", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  shipbuilding_exports: { name: "선박·해양 구조물 수출액", unit: "KRW_or_weight", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  machinery_exports: { name: "기계·장비 수출액·물량", unit: "KRW_or_weight", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  pharma_exports: { name: "의약품·바이오 제품 수출액", unit: "KRW_or_weight", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15102109/openapi.do") },
  ev_sales: { name: "국가별 전기차 판매·등록", unit: "units", cadence: "monthly", status: "planned", ...source("KOSIS/국토교통부 자료표 확인 필요", "https://kosis.kr/") },
  ship_orders: { name: "신규 선박 수주·수주잔고", unit: "CGT", cadence: "monthly", status: "planned", ...source("KOSIS/공공데이터포털 자료표 확인 필요", "https://www.data.go.kr/") },
  defense_exports: { name: "방산 수출·수주 공시", unit: "KRW", cadence: "event_or_quarterly", status: "planned", ...source("방위사업청·DART", "https://www.data.go.kr/") },
  industrial_production: { name: "제조업 생산지수", unit: "index", cadence: "monthly", status: "planned", ...source("KOSIS", "https://kosis.kr/openapi/") },
  telecom_production_yoy: { name: "통신·방송장비 생산지수 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "telecom_production_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 T10 C264; 관측월의 두 달 뒤부터 사용 가능." },
  telecom_shipments_yoy: { name: "통신·방송장비 출하지수 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "telecom_shipments_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 T11 C264; 관측월의 두 달 뒤부터 사용 가능." },
  telecom_inventory_yoy: { name: "통신·방송장비 재고지수 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "telecom_inventory_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 T12 C264; 관측월의 두 달 뒤부터 사용 가능." },
  telecom_inventory_to_shipments: { name: "통신·방송장비 재고/출하지수", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "telecom_inventory_to_shipments", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 C264 T12/T11; 관측월의 두 달 뒤부터 사용 가능." },
  telecom_hs8517_exports_usd_yoy: { name: "HS 8517 수출액 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "telecom_hs8517_exports_usd_yoy", ...source("Korea Customs Service", "https://www.data.go.kr/data/15101609/openapi.do"), rationale: "전화기·통신망 송수신 기기. 관측월의 두 달 뒤부터 사용 가능; 과거 수정 시점은 확인할 수 없음." },
  telecom_hs8517_exports_kg_yoy: { name: "HS 8517 수출중량 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "telecom_hs8517_exports_kg_yoy", ...source("Korea Customs Service", "https://www.data.go.kr/data/15101609/openapi.do"), rationale: "전화기·통신망 송수신 기기. 관측월의 두 달 뒤부터 사용 가능; 과거 수정 시점은 확인할 수 없음." },
  electrical_production_yoy: { name: "전기장비 제조업 생산지수 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_electrical_indicators_monthly", catalogField: "electrical_production_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 / T10 / 전국 00 / 전기장비 C28. 원지수의 전년 동월 대비 변화율이며 관측월에서 두 달 뒤부터 모델에 사용 가능." },
  electrical_exports_yoy: { name: "전기기계 수출액 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_electrical_indicators_monthly", catalogField: "electrical_exports_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_373001_B001 / T001 / 전기기계 30000 / USD. 전기장비 업종의 광범위한 수출 프록시이며 관측월에서 두 달 뒤부터 모델에 사용 가능." },
  electrical_shipments_yoy: { name: "전기장비 제조업 출하지수 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_electrical_indicators_monthly", catalogField: "electrical_shipments_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 / T11 / C28. 생산지수와 중복 가능성이 있으므로 독립 증분효과를 검증한다. 관측월의 두 달 뒤부터 사용 가능." },
  electrical_inventory_yoy: { name: "전기장비 제조업 재고지수 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_electrical_indicators_monthly", catalogField: "electrical_inventory_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 / T12 / C28. 관측월의 두 달 뒤부터 사용 가능." },
  electrical_inventory_to_shipments: { name: "전기장비 재고지수/출하지수", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "electrical_inventory_to_shipments", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "C28 재고 T12 / 출하 T11. 재고 부담을 나타내는 후보이며 관측월 두 달 뒤부터 사용 가능." },
  electrical_hs8504_exports_yoy: { name: "HS 8504 변압기·정지형 변환기 수출액 증가율", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "customs_electrical_exports_monthly", catalogField: "8504/export_usd", ...source("관세청 품목별 수출입실적", "https://www.data.go.kr/data/15101609/openapi.do"), rationale: "HS 8504 전체는 변압기 외 변환기·유도자를 포함한다. 관측월 두 달 뒤부터 사용 가능; 제품별 매출과 동일하지 않다." },
  electrical_hs8535_8536_exports_yoy: { name: "HS 8535·8536 개폐·접속기기 수출액 증가율", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "customs_electrical_exports_monthly", catalogField: "8535+8536/export_usd", ...source("관세청 품목별 수출입실적", "https://www.data.go.kr/data/15101609/openapi.do"), rationale: "서로 겹치지 않는 두 HS 호의 수출액 합계 전년 동월 대비. 관측월 두 달 뒤부터 사용 가능." },
  electrical_hs8544_exports_yoy: { name: "HS 8544 절연전선·케이블 수출액 증가율", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "customs_electrical_exports_monthly", catalogField: "8544/export_usd", ...source("관세청 품목별 수출입실적", "https://www.data.go.kr/data/15101609/openapi.do"), rationale: "HS 8544는 다양한 절연전선·케이블을 포함한다. 관측월 두 달 뒤부터 사용 가능." },
  software_development_yoy: { name: "시스템·응용 소프트웨어 개발·공급업 실질 생산 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_software_indicators_monthly", catalogField: "software_development_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1KC2020 / T2 불변지수 / J5822. 게임 소프트웨어를 제외한 시스템·응용 소프트웨어 생산 지표; 관측월에서 두 달 뒤부터 사용 가능." },
  software_it_services_yoy: { name: "컴퓨터 프로그래밍·시스템 통합·관리업 실질 생산 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_software_indicators_monthly", catalogField: "software_it_services_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1KC2020 / T2 불변지수 / J62. 소프트웨어 종목의 구축·운영 수요 프록시; 관측월에서 두 달 뒤부터 사용 가능." },
  software_information_services_yoy: { name: "정보서비스업 실질 생산 전년 동월 대비", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_software_indicators_monthly", catalogField: "software_information_services_yoy", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1KC2020 / T2 불변지수 / J63. 데이터·정보서비스 수요의 광범위한 프록시; 관측월에서 두 달 뒤부터 사용 가능." },
  software_development_yoy_momentum_3m: { name: "시스템·응용 소프트웨어 실질 생산 증가율의 3개월 변화", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "industry_factor_observation", catalogField: "software_development_yoy_momentum_3m", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1KC2020 / T2 / J5822. 당월 전년 동월 대비 증가율에서 3개월 전의 전년 동월 대비 증가율을 차감한다. 계절조정 전월비가 아니며 관측월에서 두 달 뒤부터 사용 가능." },
  machinery_production_yoy: { name: "기타 기계 및 장비 제조업 생산지수 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_machinery_production_monthly", catalogField: "index_value", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 / T10 / 전국 00 / 기계 C29; model availability begins two calendar months after the observation month." },
  machinery_exports_yoy: { name: "일반기계 수출액 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_machinery_exports_monthly", catalogField: "export_usd", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_373001_B001 / T001 / 일반기계 20000 / USD; model availability begins two calendar months after the observation month." },
  machinery_domestic_orders_yoy: { name: "국내 기계수주(선박 제외) 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_machinery_demand_monthly", catalogField: "machinery_domestic_orders", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F48005 / T4 / 국내수요 1 / 계 0; two calendar month availability lag." },
  machinery_equipment_investment_yoy: { name: "일반기계류 설비투자지수 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_machinery_demand_monthly", catalogField: "machinery_equipment_investment", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F70011 / T3 / 일반기계류 C11; two calendar month availability lag." },
  machinery_shipments_yoy: { name: "기계 제조업 출하지수 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_machinery_demand_monthly", catalogField: "machinery_shipments", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 / T11 / 전국 00 / 기계 C29; two calendar month availability lag." },
  machinery_inventory_to_shipments: { name: "기계 제조업 재고지수 대비 출하지수 비율", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_machinery_demand_monthly", catalogField: "machinery_inventory + machinery_shipments", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1F02001 / T12 inventory index divided by T11 shipment index, nationwide C29; two calendar month availability lag." },
  machinery_inventory_cycle: { name: "기계 제조업 재고순환지표", unit: "ratio", cadence: "monthly", status: "research", catalogTable: "kosis_machinery_demand_monthly", catalogField: "machinery_shipments + machinery_inventory", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "C29 T11 shipment YoY minus T12 inventory YoY; derived from collected data and compared with the active inventory-to-shipments ratio." },
  us_machinery_orders_yoy: { name: "미국 기계 신규수주 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "research", catalogTable: "fred_machinery_orders_monthly", catalogField: "value", ...source("FRED", "https://fred.stlouisfed.org/series/A33SNO"), rationale: "A33SNO seasonally adjusted monthly US machinery orders; first model availability is the second following calendar month; collected for matched-date evaluation." },
  power_smp: { name: "전력시장 SMP", unit: "KRW_per_kWh", cadence: "daily", status: "planned", ...source("한국전력거래소 공공데이터", "https://www.data.go.kr/data/15131225/openapi.do") },
  panel_price: { name: "디스플레이 패널 가격", unit: "USD", cadence: "monthly", status: "planned", ...source("공개/라이선스 공급원 검토 필요", "") },
  drug_usage: { name: "약효군별 의약품 사용금액·수량", unit: "KRW_or_units", cadence: "monthly_or_quarterly", status: "planned", ...source("건강보험심사평가원", "https://www.data.go.kr/data/15065890/fileData.do") },
  medical_device_procedures: { name: "의료기기 연관 시술·검사·의료이용량", unit: "cases", cadence: "monthly_or_quarterly", status: "planned", ...source("건강보험심사평가원·KOSIS 자료표 확인 필요", "https://www.data.go.kr/") },
  clinical_events: { name: "임상·허가 주요 이벤트", unit: "event", cadence: "event_driven", status: "planned", ...source("DART·식약처·ClinicalTrials.gov", "https://www.data.go.kr/") },
  telecom_subscribers: { name: "통신 가입자·ARPU", unit: "users_or_KRW", cadence: "monthly_or_quarterly", status: "planned", ...source("과학기술정보통신부·KOSIS", "https://kosis.kr/") },
  retail_sales: { name: "소매판매액·온라인 거래액", unit: "KRW", cadence: "monthly", status: "planned", ...source("KOSIS", "https://kosis.kr/openapi/") },
  furniture_retail_sales_yoy: { name: "가구 소매판매액 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_furniture_retail_sales_monthly", catalogField: "sales_million_krw", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1K41002 / T1 / G14; model availability begins two calendar months after the observation month; historical revisions are monitored from first collection." },
  furniture_online_sales_yoy: { name: "온라인 가구 거래액 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_furniture_context_monthly", catalogField: "furniture_online_sales", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_1KE10041 / T20 / 016 / 00; first model availability is the second following calendar month." },
  housing_completions_yoy: { name: "전국 주택 준공 실적 전년 동월 대비 증감률", unit: "ratio", cadence: "monthly", status: "collected", catalogTable: "kosis_furniture_context_monthly", catalogField: "housing_completions", ...source("KOSIS", "https://kosis.kr/openapi/Param/statisticsParameterData.do"), rationale: "DT_MLTM_5372 / 전국·총계 / 월계; first model availability is the second following calendar month." },
  cosmetics_exports: { name: "화장품 수출액·국가별", unit: "KRW", cadence: "monthly", status: "planned", ...source("관세청 수출입무역통계", "https://www.data.go.kr/data/15101609/openapi.do") },
  box_office: { name: "영화 관객·매출", unit: "people_or_KRW", cadence: "daily", status: "planned", ...source("영화진흥위원회 KOBIS", "https://www.kobis.or.kr/kobisopenapi/homepg/main/main.do") },
  game_engagement: { name: "게임 이용·매출 프록시", unit: "index", cadence: "weekly", status: "planned", ...source("공공자료·플랫폼 공개지표 검토 필요", "https://www.data.go.kr/") },
  bank_credit: { name: "은행 대출·예금·연체 지표", unit: "KRW_or_ratio", cadence: "monthly", status: "planned", ...source("한국은행 ECOS·금융감독원", "https://ecos.bok.or.kr/api/") },
  housing_activity: { name: "주택 거래·착공·인허가", unit: "units_or_index", cadence: "monthly", status: "planned", ...source("국토교통부·KOSIS", "https://kosis.kr/") },
  refining_margin: { name: "정유·석유화학 원료 및 제품 마진", unit: "USD", cadence: "weekly", status: "planned", ...source("가격 데이터 공급원 미확정", "") },
  education_enrollment: { name: "교육 수요·학생 수·응시자 지표", unit: "people", cadence: "monthly_or_quarterly", status: "planned", ...source("교육부·KOSIS", "https://kosis.kr/") },
  tourism_activity: { name: "관광객·여행 지출·숙박 이용 지표", unit: "people_or_KRW", cadence: "monthly", status: "planned", ...source("한국관광공사·KOSIS", "https://kosis.kr/") },
  air_passengers: { name: "항공 여객·화물 수송량", unit: "people_or_tons", cadence: "monthly", status: "planned", ...source("국토교통부·공항공사", "https://www.data.go.kr/") },
  insurance_premiums: { name: "보험료·보험손익·손해율", unit: "KRW_or_ratio", cadence: "monthly_or_quarterly", status: "planned", ...source("금융감독원 금융통계정보시스템", "https://fisis.fss.or.kr/") },
  securities_turnover: { name: "주식·채권 거래대금 및 위탁매매 지표", unit: "KRW", cadence: "daily_or_monthly", status: "planned", ...source("KRX·금융감독원", "https://data.krx.co.kr/") },
  venture_investment: { name: "벤처투자 집행액·회수·펀드 결성", unit: "KRW", cadence: "monthly_or_quarterly", status: "planned", ...source("중소벤처기업부·한국벤처캐피탈협회", "https://www.data.go.kr/") },
  building_permits: { name: "건설수주·건축허가·착공", unit: "KRW_or_units", cadence: "monthly", status: "planned", ...source("국토교통부·KOSIS", "https://kosis.kr/") },
  trading_activity: { name: "국내 증시 거래대금·시장 회전율", unit: "KRW_or_ratio", cadence: "daily", status: "collected", table: "market_daily_factors", field: "market_total_trading_value", ...source("KRX", "https://data.krx.co.kr/") },
  freight_volume: { name: "항공·해운 물동량", unit: "tons_or_teu", cadence: "monthly", status: "planned", ...source("국토교통부·해양수산부·공항공사", "https://www.data.go.kr/") },
  steel_prices: { name: "철강 주요 제품 가격", unit: "KRW_or_USD", cadence: "weekly", status: "planned", ...source("공개/라이선스 공급원 검토 필요", "") },
  food_prices: { name: "주요 농축산 원재료 가격", unit: "KRW", cadence: "daily_or_weekly", status: "planned", ...source("농산물유통정보·aT 공공데이터", "https://www.data.go.kr/") },
  ad_spend: { name: "광고시장·디지털 광고 지출", unit: "KRW_or_index", cadence: "monthly", status: "planned", ...source("KOSIS 및 업계 공개통계 검토 필요", "https://kosis.kr/") },
};

FACTORS.semiconductor_dram_price_spot.catalogTable = "semiconductor_external_factor_daily";
FACTORS.semiconductor_dram_price_spot.catalogField = "factor_value";
FACTORS.semiconductor_nand_price_spot.catalogTable = "semiconductor_external_factor_daily";
FACTORS.semiconductor_nand_price_spot.catalogField = "factor_value";

for(const [code,[family,name]] of Object.entries(KOSIS_PROXY_SERIES)){
  const factorKey=kosisProxyFactorKey(code);
  FACTORS[factorKey]={name:`${name} 생산지수 전년 동월 대비`,unit:'ratio',
    cadence:'monthly',status:'collected',catalogTable:'industry_factor_observation',
    catalogField:factorKey,...source('KOSIS','https://kosis.kr/openapi/Param/statisticsParameterData.do'),
    rationale:`${family==='manufacturing'?'DT_1F02001/T10':'DT_1KC2020/T2'} ${code}. 네이버 업종과 동일 분류가 아닌 KSIC 활동 프록시. 관측월 두 달 뒤부터 사용하며 과거 순차 검증 통과 전에는 모델에 적용하지 않음.`};
}

for(const [code,name] of Object.entries(CUSTOMS_EXPORT_CODES)){
  const factorKey=customsExportFactorKey(code);
  FACTORS[factorKey]={name:`HS ${code} ${name} 수출액 전년 동월 대비`,unit:'ratio',
    cadence:'monthly',status:'collected',catalogTable:'industry_factor_observation',
    catalogField:factorKey,...source('Korea Customs Service','https://www.data.go.kr/data/15101609/openapi.do'),
    rationale:'관세청 품목별 전체 국가 수출 프록시. 관측월 두 달 뒤부터 사용하며 순차 검증 통과 전에는 모델에 적용하지 않음.'};
}

const profile = (key, sectors, factors) => ({ key, sectors, factors });
export const PROFILES = [
  profile("semiconductor", ["반도체와반도체장비"], ["sox_return_1d", "nasdaq_return_1d", "semiconductor_ai_capex_yoy", "semiconductor_tsmc_revenue_yoy", "semiconductor_dram_price_spot", "semiconductor_nand_price_spot", "semiconductor_exports"]),
  profile("display", ["디스플레이장비및부품", "디스플레이패널"], ["nasdaq_return_1d", "usdkrw_return_1d", "panel_price", "electronics_exports"]),
  profile("electronics", ["전자장비와기기", "전자제품", "전기제품", "컴퓨터와주변기기", "사무용전자제품"], ["nasdaq_return_1d", "usdkrw_return_1d", "copper_return_5d", "electronics_exports"]),
  profile("communications_equipment", ["통신장비"], ["nasdaq_return_1d", "usdkrw_return_1d", "telecom_production_yoy", "telecom_shipments_yoy", "telecom_inventory_yoy", "telecom_inventory_to_shipments", "telecom_hs8517_exports_usd_yoy", "telecom_hs8517_exports_kg_yoy"]),
  profile("handsets", ["핸드셋"], ["nasdaq_return_1d", "usdkrw_return_1d", "electronics_exports"]),
  profile("telecom_services", ["다각화된통신서비스", "무선통신서비스"], ["us_2y_yield", "telecom_subscribers"]),
  profile("automotive", ["자동차", "자동차부품"], ["usdkrw_return_1d", "china_proxy_return_5d", "copper_return_5d", "auto_exports", "ev_sales"]),
  profile("shipbuilding", ["조선"], ["usdkrw_return_1d", "ship_orders", "shipbuilding_exports"]),
  profile("defense_aerospace", ["우주항공과국방"], ["usdkrw_return_1d", "defense_exports"]),
  profile("machinery", ["기계"], ["copper_return_5d", "china_pmi_manufacturing", "machinery_production_yoy", "machinery_exports_yoy", "machinery_domestic_orders_yoy", "machinery_equipment_investment_yoy", "machinery_shipments_yoy", "machinery_inventory_to_shipments", "machinery_inventory_cycle", "us_machinery_orders_yoy"]),
  profile("electrical_equipment", ["전기장비"], ["copper_return_5d", "china_pmi_manufacturing", "electrical_production_yoy", "electrical_exports_yoy", "electrical_shipments_yoy", "electrical_inventory_yoy", "electrical_inventory_to_shipments", "electrical_hs8504_exports_yoy", "electrical_hs8535_8536_exports_yoy", "electrical_hs8544_exports_yoy"]),
  profile("energy_utilities", ["가스유틸리티", "전기유틸리티", "복합유틸리티"], ["brent_return_5d", "power_smp", "industrial_production"]),
  profile("energy_oil_gas", ["석유와가스"], ["wti_return_5d", "brent_return_5d", "refining_margin"]),
  profile("energy_equipment", ["에너지장비및서비스"], ["copper_return_5d", "wti_return_5d"]),
  profile("materials_chemical", ["화학"], ["wti_return_5d", "brent_return_5d", "china_ppi_yoy", "china_pmi_manufacturing", "wti_naphtha_spread", "naphtha_dubai_spread", "petrochemical_product_spread", "chemical_exports"]),
  profile("materials_steel", ["철강"], ["copper_return_5d", "china_ppi_yoy", "china_pmi_manufacturing", "industrial_production", "steel_prices", "steel_exports"]),
  profile("materials_nonferrous", ["비철금속"], ["copper_return_5d", "china_pmi_manufacturing", "industrial_production"]),
  profile("materials_building", ["건축자재", "건축제품"], ["wti_return_5d", "industrial_production", "steel_prices"]),
  profile("materials_paper_packaging", ["종이와목재", "포장재"], ["wti_return_5d", "industrial_production"]),
  profile("medical", ["건강관리기술", "건강관리업체및서비스", "건강관리장비와용품", "생명과학도구및서비스"], ["nasdaq_return_1d", "kr_export_yoy", "medical_device_procedures"]),
  profile("pharma_biotech", ["제약", "생물공학"], ["nasdaq_return_1d", "us_2y_yield", "drug_usage", "clinical_events", "pharma_exports"]),
  profile("software_it", ["IT서비스"], ["nasdaq_return_1d", "us_2y_yield", "usdkrw_return_1d", "software_it_services_yoy", "software_information_services_yoy"]),
  profile("software", ["소프트웨어"], ["nasdaq_return_1d", "us_2y_yield", "usdkrw_return_1d", "software_development_yoy", "software_it_services_yoy", "software_information_services_yoy", "software_development_yoy_momentum_3m"]),
  profile("interactive_media", ["양방향미디어와서비스"], ["nasdaq_return_1d", "us_2y_yield", "kosdaq_excess_return_vs_kospi", "ad_spend"]),
  profile("consumer_furniture", ["가구"], ["kr_consumer_sentiment", "furniture_retail_sales_yoy", "furniture_online_sales_yoy", "housing_completions_yoy"]),
  profile("consumer_durables", ["가정용기기와용품", "가정용품", "담배", "섬유,의류,신발,호화품", "문구류"], ["kr_consumer_sentiment", "retail_sales"]),
  profile("consumer_food", ["식품", "식품과기본식료품소매", "음료"], ["kr_consumer_sentiment", "retail_sales", "food_prices"]),
  profile("consumer_beauty", ["화장품"], ["kr_consumer_sentiment", "retail_sales", "cosmetics_exports", "china_proxy_return_5d"]),
  profile("consumer_retail", ["백화점과일반상점", "인터넷과카탈로그소매", "전문소매", "판매업체"], ["kr_consumer_sentiment", "retail_sales"]),
  profile("trade_distributors", ["무역회사와판매업체"], ["usdkrw_return_1d", "kr_export_yoy", "china_proxy_return_5d"]),
  profile("media_games", ["게임엔터테인먼트"], ["kosdaq_excess_return_vs_kospi", "game_engagement"]),
  profile("media_broadcast", ["방송과엔터테인먼트"], ["kosdaq_excess_return_vs_kospi", "box_office"]),
  profile("media_publishing", ["출판"], ["kosdaq_excess_return_vs_kospi", "kr_consumer_sentiment"]),
  profile("media_advertising", ["광고"], ["kr_consumer_sentiment", "ad_spend"]),
  profile("leisure_services", ["호텔,레스토랑,레저", "레저용장비와제품", "다각화된소비자서비스"], ["kr_consumer_sentiment", "tourism_activity"]),
  profile("education", ["교육서비스"], ["kr_consumer_sentiment", "education_enrollment"]),
  profile("financial_banks", ["은행"], ["kr_3y_yield", "kr_term_spread_10y_3y", "kr_credit_spread_aa_minus_3y", "bank_credit"]),
  profile("financial_insurance", ["생명보험", "손해보험"], ["kr_3y_yield", "kr_term_spread_10y_3y", "insurance_premiums"]),
  profile("financial_markets", ["증권"], ["kr_3y_yield", "kr_term_spread_10y_3y", "trading_activity", "securities_turnover"]),
  profile("financial_other", ["기타금융", "카드", "창업투자"], ["kr_3y_yield", "kr_credit_spread_aa_minus_3y", "venture_investment"]),
  profile("construction", ["건설"], ["kr_3y_yield", "kr_credit_spread_aa_minus_3y", "housing_activity", "building_permits"]),
  profile("real_estate", ["부동산"], ["kr_3y_yield", "kr_credit_spread_aa_minus_3y", "housing_activity"]),
  profile("transport_rail_roads", ["도로와철도운송", "운송인프라"], ["wti_return_5d", "scfi_return_5d", "freight_volume"]),
  profile("transport_air", ["항공사", "항공화물운송과물류"], ["brent_return_5d", "usdkrw_return_1d", "air_passengers", "freight_volume"]),
  profile("transport_shipping", ["해운사"], ["brent_return_5d", "scfi_return_5d", "bdi_return_5d", "freight_volume"]),
  profile("general_business", ["복합기업", "상업서비스와공급품"], ["kr_export_yoy", "kr_consumer_sentiment", "industrial_production"]),
];

export const BASE_FACTORS = ["kosdaq_excess_return_vs_kospi"];

const factorProfileBySector = new Map();
for (const item of PROFILES) {
  for (const sector of item.sectors) {
    const prior = factorProfileBySector.get(sector);
    if (!prior) factorProfileBySector.set(sector, item);
    else {
      factorProfileBySector.set(sector, { ...prior, factors: [...new Set([...prior.factors, ...item.factors])] });
    }
  }
}

export function getNaverIndustryDataProfile(naverSector) {
  const sector=String(naverSector ?? "").trim();
  const base=factorProfileBySector.get(sector) ?? {
    key: "needs_review",sectors:[sector],factors:BASE_FACTORS,needsReview:true,
  };
  return {...base,factors:[...new Set([...base.factors,
    ...(SECTOR_KOSIS_PROXY_CODES[sector]??[]).map(kosisProxyFactorKey),
    ...(SECTOR_CUSTOMS_EXPORT_CODES[sector]??[]).map(customsExportFactorKey),
    ...(["건설","부동산"].includes(sector)?["housing_completions_yoy"]:[])])]};
}
