const TRAIT_RULES = [
  {
    key: "semiconductor",
    label: "Semiconductor / electronics exporter",
    sectorKeywords: ["반도체", "전자부품", "전자집적회로", "통신 및 방송 장비", "컴퓨터 및 주변장치", "전동기, 발전기 및 전기 변환", "절연선 및 케이블"],
    themeKeywords: ["AI", "반도체", "HBM"],
    recommendedDriverKeys: ["sox_return_1d", "nasdaq_return_1d", "usdkrw_return_1d", "foreign_ownership_rate_change_1d", "program_net_buy_ratio_1d"],
    recommendedCollectionKeys: ["dram_price", "nand_price", "hbm_supply_signal", "ai_capex", "peer_tsmc_nvidia"],
  },
  {
    key: "chemical_material",
    label: "Chemical / material",
    sectorKeywords: ["화학", "고무제품", "유리 및 유리제품", "시멘트", "도료", "비료", "농약", "플라스틱"],
    themeKeywords: ["원자재", "석유화학"],
    recommendedDriverKeys: ["wti_return_5d", "brent_return_5d", "copper_return_5d", "china_proxy_return_5d"],
    recommendedCollectionKeys: ["naphtha_price", "refining_margin", "feedstock_spread"],
  },
  {
    key: "financial",
    label: "Financial / rate sensitive",
    sectorKeywords: ["금융", "보험", "은행", "증권", "연금"],
    themeKeywords: ["밸류업", "은행"],
    recommendedDriverKeys: ["kr_3y_yield", "kr_term_spread_10y_3y", "us_term_spread_10y_2y", "program_net_buy_ratio_1d"],
    recommendedCollectionKeys: ["bank_nim_proxy", "credit_spread", "policy_rate_path"],
  },
  {
    key: "biotech",
    label: "Biotech / healthcare growth",
    sectorKeywords: ["의약품", "의료용", "연구개발업", "제약"],
    themeKeywords: ["바이오", "헬스케어"],
    recommendedDriverKeys: ["nasdaq_return_1d", "us_2y_yield", "is_earnings_disclosure_day"],
    recommendedCollectionKeys: ["clinical_event", "approval_event", "licensing_event"],
  },
  {
    key: "construction_real_estate",
    label: "Construction / real estate",
    sectorKeywords: ["건설업", "공사업", "부동산"],
    themeKeywords: ["재건축", "부동산"],
    recommendedDriverKeys: ["kr_3y_yield", "usdkrw_return_1d", "program_trade_ratio_1d"],
    recommendedCollectionKeys: ["housing_policy", "housing_transactions", "mortgage_rate"],
  },
  {
    key: "content_platform",
    label: "Content / software platform",
    sectorKeywords: ["소프트웨어", "영화", "방송프로그램", "정보서비스업", "출판업"],
    themeKeywords: ["게임", "콘텐츠", "플랫폼"],
    recommendedDriverKeys: ["kosdaq_excess_return_vs_kospi", "theme_count_10d", "top_theme_profit_rate_10d"],
    recommendedCollectionKeys: ["game_ranking", "box_office", "ad_spend_proxy"],
  },
  {
    key: "defensive",
    label: "Defensive",
    sectorKeywords: ["통신", "전기", "가스", "음식료", "식품", "제약", "의약"],
    themeKeywords: ["배당", "방어주"],
    recommendedDriverKeys: ["gold_return_5d", "vix_return_1d", "foreign_ownership_rate"],
    recommendedCollectionKeys: ["consumer_confidence", "utility_policy"],
  },
  {
    key: "industrial",
    label: "Industrial / cyclicals",
    sectorKeywords: ["기계", "금속", "철강", "건설", "전기장비", "운송장비"],
    themeKeywords: ["조선", "기계"],
    recommendedDriverKeys: ["copper_return_5d", "wti_return_5d", "china_proxy_return_5d"],
    recommendedCollectionKeys: ["steel_price", "scfi", "bdi"],
  },
  {
    key: "china_sensitive",
    label: "China sensitive",
    sectorKeywords: ["반도체", "전자부품", "화학", "기계", "철강", "운송", "자동차", "화장품"],
    themeKeywords: ["중국소비", "화장품"],
    recommendedDriverKeys: ["china_proxy_return_5d", "usdkrw_return_1d", "investor_net_buy_foreign_ratio_5d"],
    recommendedCollectionKeys: ["china_pmi", "china_consumption_proxy", "dutyfree_sales"],
  },
  {
    key: "auto_transport",
    label: "Auto / transport equipment",
    sectorKeywords: ["자동차", "운송장비"],
    themeKeywords: ["자동차", "전기차"],
    recommendedDriverKeys: ["usdkrw_return_1d", "china_proxy_return_5d", "copper_return_5d"],
    recommendedCollectionKeys: ["ev_sales", "auto_export", "battery_material_price"],
  },
  {
    key: "theme_ai",
    label: "AI theme",
    sectorKeywords: [],
    themeKeywords: ["AI", "인공지능", "로봇"],
    recommendedDriverKeys: ["nasdaq_return_1d", "sox_return_1d", "theme_count_10d"],
    recommendedCollectionKeys: ["ai_capex", "gpu_supply", "peer_ai_return"],
  },
  {
    key: "theme_secondary_battery",
    label: "Secondary battery theme",
    sectorKeywords: [],
    themeKeywords: ["2차전지", "배터리", "리튬"],
    recommendedDriverKeys: ["copper_return_5d", "wti_return_5d", "china_proxy_return_5d"],
    recommendedCollectionKeys: ["lithium_price", "nickel_price", "ev_sales"],
  },
  {
    key: "theme_defense",
    label: "Defense theme",
    sectorKeywords: [],
    themeKeywords: ["방산", "우주항공", "드론"],
    recommendedDriverKeys: ["theme_count_10d", "program_net_buy_ratio_1d", "foreign_ownership_rate_change_1d"],
    recommendedCollectionKeys: ["defense_export_news", "government_budget_event"],
  },
];

function includesAny(text, keywords) {
  if (!text) {
    return false;
  }

  return keywords.some((keyword) => text.includes(keyword));
}

export function buildStockTraitProfile({ sectorName, themeNames = [] }) {
  const normalizedSector = String(sectorName ?? "").trim();
  const normalizedThemes = themeNames.map((name) => String(name ?? "").trim()).filter(Boolean);
  const themeJoined = normalizedThemes.join(" | ");

  const traitFlags = {};
  const driverKeys = new Set();
  const collectionKeys = new Set();
  const matchedTraits = [];

  for (const rule of TRAIT_RULES) {
    const sectorMatched = rule.sectorKeywords.length > 0 && includesAny(normalizedSector, rule.sectorKeywords);
    const themeMatched = rule.themeKeywords.length > 0 && includesAny(themeJoined, rule.themeKeywords);
    const matched = sectorMatched || themeMatched;
    traitFlags[rule.key] = matched ? 1 : 0;

    if (!matched) {
      continue;
    }

    matchedTraits.push(rule.key);
    for (const key of rule.recommendedDriverKeys) {
      driverKeys.add(key);
    }
    for (const key of rule.recommendedCollectionKeys) {
      collectionKeys.add(key);
    }
  }

  return {
    traitFlags,
    recommendedDriverKeys: [...driverKeys],
    recommendedCollectionKeys: [...collectionKeys],
    sourceSummary: matchedTraits.length > 0 ? `traits=${matchedTraits.join(",")}` : "traits=generic",
  };
}

export function getStockTraitRuleDefinitions() {
  return TRAIT_RULES.map((rule) => ({
    key: rule.key,
    label: rule.label,
    sectorKeywords: [...rule.sectorKeywords],
    themeKeywords: [...rule.themeKeywords],
    recommendedDriverKeys: [...rule.recommendedDriverKeys],
    recommendedCollectionKeys: [...rule.recommendedCollectionKeys],
  }));
}

const SUBGROUP_RULES = {
  semiconductor_memory: {
    key: "semiconductor_memory",
    label: "Semiconductor / Memory",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "nasdaq_return_1d",
      "usdkrw_return_1d",
      "foreign_ownership_rate_change_1d",
      "program_net_buy_ratio_1d",
    ],
    recommendedCollectionKeys: [
      "dram_price",
      "nand_price",
      "hbm_supply_signal",
      "ai_capex",
      "peer_tsmc_nvidia",
    ],
  },
  semiconductor_foundry_logic: {
    key: "semiconductor_foundry_logic",
    label: "Semiconductor / Foundry Logic",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "nasdaq_return_1d",
      "usdkrw_return_1d",
    ],
    recommendedCollectionKeys: [
      "tsmc_return_5d",
      "smartphone_demand_proxy",
      "pc_demand_proxy",
      "peer_tsmc_nvidia",
    ],
  },
  semiconductor_equipment_frontend: {
    key: "semiconductor_equipment_frontend",
    label: "Semiconductor / Frontend Equipment",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "nasdaq_return_1d",
      "program_net_buy_ratio_1d",
    ],
    recommendedCollectionKeys: [
      "fab_capex_signal",
      "foundry_utilization_signal",
      "memory_capex_signal",
      "ai_capex",
    ],
  },
  semiconductor_equipment_backend: {
    key: "semiconductor_equipment_backend",
    label: "Semiconductor / Backend Equipment",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "nasdaq_return_1d",
      "program_net_buy_ratio_1d",
    ],
    recommendedCollectionKeys: [
      "advanced_packaging_demand_proxy",
      "hbm_capex_signal",
      "ai_server_demand_proxy",
    ],
  },
  semiconductor_material: {
    key: "semiconductor_material",
    label: "Semiconductor / Material",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "usdkrw_return_1d",
      "foreign_ownership_rate_change_1d",
    ],
    recommendedCollectionKeys: [
      "wafer_input_signal",
      "specialty_gas_signal",
      "chemical_material_spread",
      "memory_utilization_proxy",
    ],
  },
  semiconductor_osat_package: {
    key: "semiconductor_osat_package",
    label: "Semiconductor / OSAT Packaging",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "nasdaq_return_1d",
      "program_net_buy_ratio_1d",
    ],
    recommendedCollectionKeys: [
      "packaging_volume_proxy",
      "backend_utilization_proxy",
      "smartphone_export_proxy",
    ],
  },
  semiconductor_test_component: {
    key: "semiconductor_test_component",
    label: "Semiconductor / Test Component",
    traitKey: "semiconductor",
    recommendedDriverKeys: [
      "sox_return_1d",
      "nasdaq_return_1d",
      "foreign_ownership_rate_change_1d",
    ],
    recommendedCollectionKeys: [
      "test_socket_demand_proxy",
      "osat_utilization_proxy",
      "server_cpu_gpu_launch",
    ],
  },
};

export function getSubgroupRuleDefinition(subgroupKey) {
  if (!subgroupKey) {
    return null;
  }

  const rule = SUBGROUP_RULES[subgroupKey];
  if (!rule) {
    return null;
  }

  return {
    key: rule.key,
    label: rule.label,
    traitKey: rule.traitKey,
    recommendedDriverKeys: [...rule.recommendedDriverKeys],
    recommendedCollectionKeys: [...rule.recommendedCollectionKeys],
  };
}
