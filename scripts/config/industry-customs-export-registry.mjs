// HS four-digit export baskets are product proxies, not exact Naver sector totals.
export const CUSTOMS_EXPORT_CODES=Object.freeze({
  '8534':'인쇄회로', '8524':'평판디스플레이 모듈',
  '8504':'변압기·전력변환기', '8703':'승용자동차',
  '8708':'자동차 부분품', '8901':'여객·화물 선박',
  '3004':'완제 의약품', '3002':'면역물품·바이오 의약품',
  '3304':'화장품', '7208':'열간압연 강판',
  '8471':'자동자료처리기계', '9018':'의료용 기기',
  '8502':'발전 세트', '8802':'항공기',
  '4819':'종이 상자·포장용기', '8517':'전화기·통신기기',
});

export const SECTOR_CUSTOMS_EXPORT_CODES=Object.freeze({
  '전자장비와기기':['8534'],
  '전기제품':['8504'],
  '우주항공과국방':['8802'],
  '조선':['8901'],
  '생물공학':['3002'],
  '제약':['3004'],
  '화장품':['3304'],
  '핸드셋':['8517'],
  '에너지장비및서비스':['8502'],
  '자동차부품':['8708'],
  '전자제품':['8534'],
  '철강':['7208'],
  '건강관리장비와용품':['9018'],
  '자동차':['8703'],
  '가정용기기와용품':['8504'],
  '건강관리기술':['9018'],
  '디스플레이장비및부품':['8524'],
  '디스플레이패널':['8524'],
  '사무용전자제품':['8471'],
  '생명과학도구및서비스':['9018'],
  '종이와목재':['4819'],
  '컴퓨터와주변기기':['8471'],
  '포장재':['4819'],
});

export const customsExportFactorKey=code=>`hs_${code}_exports_usd_yoy`;
export const customsExportFactorsForSector=sector=>
  (SECTOR_CUSTOMS_EXPORT_CODES[sector]??[]).map(customsExportFactorKey);
for(const [sector,codes] of Object.entries(SECTOR_CUSTOMS_EXPORT_CODES))
 for(const code of codes)if(!CUSTOMS_EXPORT_CODES[code])
  throw Error(`Missing Customs HS definition for ${sector}: ${code}`);
