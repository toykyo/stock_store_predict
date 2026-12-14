export const TAXONOMY_VERSION = 'business-v1';
const definitions = [
 ['semiconductor','반도체','memory:메모리·종합반도체|logic:비메모리 설계·제조|equipment:제조장비|materials:소재·부품|test:패키징·검사·계측'],
 ['electronics','전자·디스플레이','display:디스플레이 패널·장비·소재|components:전자부품·기판|optics:카메라·광학|devices:가전·전자기기'],
 ['battery','배터리','cells:배터리 셀|active_materials:양극재·음극재·원료|components:분리막·전해액·부품|equipment_recycling:제조장비·재활용'],
 ['automotive','자동차·모빌리티','oem:완성차|powertrain:구동·전동화 부품|parts:차체·열관리·기타 부품|tires:타이어'],
 ['ship_defense','조선·항공·방산','shipbuilding:조선|marine_parts:선박 기자재·엔진|defense:방산|aerospace:항공우주'],
 ['machinery','기계·자동화','automation:산업용 로봇·자동화|production:공작기계·생산설비|heavy:건설·농업기계|instrumentation:산업용 계측·제어'],
 ['energy','에너지·전력','oil_gas:정유·가스|utilities:전력·가스 유틸리티|grid:전력기기·전선|nuclear:원전|renewables:재생에너지'],
 ['materials','소재·화학','petrochemicals:석유화학|specialty:정밀·기능성 화학|steel:철강|nonferrous:비철금속|other:비금속·제지·기타 소재'],
 ['medical','의료기기','aesthetic:미용의료기기|dental:치과기기·임플란트|diagnostics:진단·분석기기|monitoring:생체측정·모니터링|surgical:치료·수술기기'],
 ['pharma','제약·바이오','commercial:상용 의약품|discovery:신약개발|cdmo:바이오 위탁개발·생산|research:연구장비·소재·서비스'],
 ['it','소프트웨어·통신','software:기업 소프트웨어·보안|services:IT 구축·운영|platform:인터넷 플랫폼|telecom:통신서비스·장비'],
 ['consumer','소비재·유통','beauty:화장품·미용소비재|food:음식료|goods:의류·생활소비재|retail:유통·전자상거래'],
 ['media','미디어·여가','games:게임|content:콘텐츠·엔터테인먼트·광고|leisure:여행·호텔·레저'],
 ['finance','금융','banks:은행·은행지주|securities:증권·투자금융|insurance:보험|other:기타 금융'],
 ['infrastructure','건설·부동산·운송','construction:건설·건자재|real_estate:부동산·리츠|transport:해운·항공운송·물류'],
];
export const INDUSTRIES = definitions.map(([key,label])=>({key,label}));
export const GROUPS = definitions.flatMap(([industryKey,industryLabel,groups])=>groups.split('|').map(s=>{
 const [key,label]=s.split(':'); return {key:`${industryKey}_${key}`,label,industryKey,industryLabel};
}));
export const GROUP_BY_KEY = new Map(GROUPS.map(g=>[g.key,g]));
// Reviewed product sources; these are business classifications, not measured price sensitivities.
export const SEEDS = [
 ['005930','semiconductor_memory','https://semiconductor.samsung.com/about-us/business-area/','종합반도체; 모델 연구용 주력 배정, 전체 회사 매출 1위 사업을 의미하지 않음'],
 ['000660','semiconductor_memory','https://www.skhynix.com/','DRAM·NAND 메모리'],
 ['281820','semiconductor_equipment','https://www.kctech.com/page/product1.php','CMP·세정 장비'],
 ['145720','medical_dental','https://www.dentium.com/en/why/intro.php','치과 임플란트'],
 ['043150','medical_dental','https://www.vatechglobal.com/io','치과 영상기기'],
 ['003160','semiconductor_test','https://file.alphasquare.co.kr/media/pdfs/company-ir/20211126디아이-디아이-KB증권-Corporate-Day-참가.pdf','회사 IR: 반도체 검사장비'],
 ['336570','medical_aesthetic','https://wtlaser.com/','레이저·고주파 미용의료기기'],
 ['214150','medical_aesthetic','https://classys.com/product/ultraformer-mpt/','미용의료기기'],
 ['041830','medical_monitoring','https://www.inbody.co.kr/technology/contents/technology','체성분 분석'],
 ['140860','semiconductor_test','https://www.parksystems.com/en/products','원자현미경 및 반도체 계측'],
 ['131290','semiconductor_test','https://expo.semi.org/taiwan2026/Public/eBooth.aspx?BoothID=651422','반도체 검사 인터페이스'],
 ['105840','energy_nuclear','https://k-next.kr/corporation-promotion/66','원전 계측기'],
].map(([ticker,groupKey,source,note])=>({ticker,groupKey,source,note,tags:ticker==='005930'?['memory','foundry','system_lsi','diversified']:ticker==='281820'?['display_equipment','cmp_materials']:[]}));
export const INDUSTRY_FEATURE_NAMES = ['naver_industry_known','model_industry_known', ...INDUSTRIES.map(g=>`model_industry_${g.key}`), ...GROUPS.map(g=>`model_business_${g.key}`)];
export const OFFICIAL_INDUSTRY_SOURCE = 'NAVER';

const KRX_CROSSWALK = {
 '컴퓨터 프로그래밍, 시스템 통합 및 관리업':'it_services',
 '통신 및 방송 장비 제조업':'it_telecom','전기 통신업':'it_telecom',
 '1차 철강 제조업':'materials_steel','1차 비철금속 제조업':'materials_nonferrous',
 '합성고무 및 플라스틱 물질 제조업':'materials_petrochemicals',
 '비료, 농약 및 살균, 살충제 제조업':'materials_specialty','화학섬유 제조업':'materials_specialty',
 '펄프, 종이 및 판지 제조업':'materials_other','골판지, 종이 상자 및 종이용기 제조업':'materials_other',
 '기타 비금속 광물제품 제조업':'materials_other','기타 종이 및 판지 제품 제조업':'materials_other',
 '내화, 비내화 요업제품 제조업':'materials_other','유리 및 유리제품 제조업':'materials_other',
 '제재 및 목재 가공업':'materials_other','나무제품 제조업':'materials_other',
 '영화, 비디오물, 방송프로그램 제작 및 배급업':'media_content','광고업':'media_content',
 '텔레비전 방송업':'media_content','오디오물 출판 및 원판 녹음업':'media_content',
 '영상·오디오물 제공 서비스업':'media_content','창작 및 예술관련 서비스업':'media_content',
 '서적, 잡지 및 기타 인쇄물 출판업':'media_content',
 '여행사 및 기타 여행보조 서비스업':'media_leisure','유원지 및 기타 오락관련 서비스업':'media_leisure',
 '일반 및 생활 숙박시설 운영업':'media_leisure','스포츠 서비스업':'media_leisure',
 '선박 및 보트 건조업':'ship_defense_shipbuilding','항공기,우주선 및 부품 제조업':'ship_defense_aerospace',
 '무기 및 총포탄 제조업':'ship_defense_defense',
 '사진장비 및 광학기기 제조업':'electronics_optics','영상 및 음향기기 제조업':'electronics_devices',
 '컴퓨터 및 주변장치 제조업':'electronics_devices','가정용 기기 제조업':'electronics_devices',
 '절연선 및 케이블 제조업':'energy_grid','석유 정제품 제조업':'energy_oil_gas',
 '전기업':'energy_utilities','연료용 가스 제조 및 배관공급업':'energy_utilities',
 '은행 및 저축기관':'finance_banks','보험업':'finance_insurance','재 보험업':'finance_insurance',
 '부동산 임대 및 공급업':'infrastructure_real_estate','부동산 관련 서비스업':'infrastructure_real_estate',
 '건물 건설업':'infrastructure_construction','토목 건설업':'infrastructure_construction',
 '시멘트, 석회, 플라스터 및 그 제품 제조업':'infrastructure_construction',
 '실내건축 및 건축마무리 공사업':'infrastructure_construction',
 '기반조성 및 시설물 축조관련 전문공사업':'infrastructure_construction','건물설비 설치 공사업':'infrastructure_construction',
 '도로 화물 운송업':'infrastructure_transport','기타 운송관련 서비스업':'infrastructure_transport',
 '해상 운송업':'infrastructure_transport','항공 여객 운송업':'infrastructure_transport',
 '종합 소매업':'consumer_retail','무점포 소매업':'consumer_retail',
 '생활용품 도매업':'consumer_retail','섬유, 의복, 신발 및 가죽제품 소매업':'consumer_retail',
 '기타 상품 전문 소매업':'consumer_retail','기타 생활용품 소매업':'consumer_retail',
 '가전제품 및 정보통신장비 소매업':'consumer_retail',
 '봉제의복 제조업':'consumer_goods','가구 제조업':'consumer_goods','가죽, 가방 및 유사제품 제조업':'consumer_goods',
 '신발 및 신발 부분품 제조업':'consumer_goods','의복 액세서리 제조업':'consumer_goods',
 '편조의복 제조업':'consumer_goods','운동 및 경기용구 제조업':'consumer_goods',
 '기타 식품 제조업':'consumer_food','알코올음료 제조업':'consumer_food','도축, 육류 가공 및 저장 처리업':'consumer_food',
 '곡물가공품, 전분 및 전분제품 제조업':'consumer_food','수산물 가공 및 저장 처리업':'consumer_food',
 '동·식물성 유지 및 낙농제품 제조업':'consumer_food','과실, 채소 가공 및 저장 처리업':'consumer_food',
 '비알코올음료 및 얼음 제조업':'consumer_food','떡, 빵 및 과자류 제조업':'consumer_food',
};

export function classifyStock(stock) {
 const seed=SEEDS.find(s=>s.ticker===stock.ticker);
 if(seed) return {industryKey:GROUP_BY_KEY.get(seed.groupKey).industryKey,groupKey:seed.groupKey,status:'classified',tags:seed.tags,evidence:{source:seed.source,note:seed.note}};
 // Exact, narrow source categories only. Broad categories are NOT guessed from ticker/name/themes.
 const exact={'증권':'finance_securities','보험':'finance_insurance','부동산':'infrastructure_real_estate','음식료/담배':'consumer_food','섬유/의류':'consumer_goods','종이/목재':'materials_other'};
 const groupKey=exact[stock.sector_name];
 if(groupKey) return {industryKey:GROUP_BY_KEY.get(groupKey).industryKey,groupKey,status:'classified',tags:[],evidence:{source:'KIWOOM_EXACT_CATEGORY',sector:stock.sector_name,note:'Narrow category crosswalk; business changes require review.'}};
 const krxGroup=KRX_CROSSWALK[stock.krx_sector];
 // The archival source must still describe the same named issuer. Renames/mergers require review.
 const normalize=s=>(s??'').replace(/보통주|주식회사|\(주\)|㈜|\s/g,'');
 if(krxGroup&&normalize(stock.name_kr)===normalize(stock.krx_name)) return {
  industryKey:GROUP_BY_KEY.get(krxGroup).industryKey,groupKey:krxGroup,status:'classified',tags:[],
  evidence:{source:'KRX_MDC_MANUAL_CROSSWALK',sector:stock.krx_sector,sourceDate:stock.krx_date,note:'Latest stored KRX detail; same issuer name. Archival category mapping, not a new filing review.'}};
 return {industryKey:null,groupKey:null,status:'needs_review',tags:[],evidence:{source:'UNRESOLVED',originalSector:stock.sector_name??null,note:'Business evidence required; no name/theme inference.'}};
}
