export type ActiveModel = {
  modelVersion: string;
  modelType: string;
  trainedFrom: string | null;
  trainedTo: string | null;
  createdAt: string;
  algorithm: string;
  featureCount: number;
  accuracy: number | null;
  auc: number | null;
  topBucketHitRatio: number | null;
  topBucketAvgExcess: number | null;
  featureInfluences: ModelFeatureInfluence[];
};

export type ModelFeatureInfluence = {
  featureName: string;
  weight: number;
  normalizedMagnitude: number;
  direction: "positive" | "negative";
};

export type TopSectorPrediction = {
  predictionDate: string | null;
  sectorCode: string;
  sectorName: string;
  probability: number;
  rank: number;
  predictedStockCount: number;
  currentRank: number | null;
  currentRankTradeDate: string | null;
  previousRank: number | null;
  modelVersion: string;
  searchKeywords: string;
};

export type CurrentSectorStatusRow = {
  tradeDate: string | null;
  sectorCode: string;
  sectorName: string;
  market: string | null;
  currentRank: number;
  currentStockCount: number;
  sectorReturn1d: number | null;
  searchKeywords: string;
};

export type TopStockPrediction = {
  predictionDate: string | null;
  ticker: string;
  name: string;
  sectorName: string | null;
  industryName: string | null;
  probability: number;
  rank: number;
  strategyType: string | null;
  strategyRank: number | null;
  strategyReason: string | null;
  previousRank: number | null;
  modelVersion: string;
  preFilterStatus: string | null;
  financialJudgement: string | null;
  financialRiskScore: number | null;
  financialReasonSummary: string | null;
  badges: string[];
};

export type CurrentSectorStockRow = {
  tradeDate: string | null;
  ticker: string;
  name: string;
  market: string | null;
  closePrice: number | null;
  changeRate: number | null;
  tradingValue: number | null;
  marketCap: number | null;
};

export type PredictedSectorStockRow = {
  predictionDate: string | null;
  ticker: string;
  name: string;
  sectorName: string | null;
  rank: number;
  probability: number;
  preFilterStatus: string | null;
  financialJudgement: string | null;
  financialRiskScore: number | null;
  financialReasonSummary: string | null;
};

export type PerformanceRow = {
  predictionDate: string | null;
  entityType: string;
  modelVersion: string;
  hitCount: number;
  totalCount: number;
  hitRatio: number;
  avgExcessReturn: number | null;
  avgProbability: number | null;
};

export type PredictionHistoryRow = {
  predictionDate: string | null;
  entityType: "sector" | "stock";
  entityKey: string;
  displayName: string;
  sectorName: string | null;
  modelVersion: string;
  predictedRank: number;
  predictedProbability: number;
  actualExcessReturn5d: number | null;
  hitFlag: number | null;
  evaluated: boolean;
};

export type PredictionHistorySeriesPoint = {
  predictionDate: string;
  avgPredictedProbability: number | null;
  avgActualExcessReturn5d: number | null;
  hitRatio: number | null;
  totalCount: number;
  evaluatedCount: number;
};

export type PredictionProbabilityBucketRow = {
  entityType: "sector" | "stock";
  bucketLabel: string;
  rowCount: number;
  hitRatio: number | null;
  avgExcessReturn5d: number | null;
};

export type PredictionRankDiagnosticsRow = {
  entityType: "sector" | "stock";
  predictedRank: number;
  rowCount: number;
  hitRatio: number | null;
  avgExcessReturn5d: number | null;
};

export type PredictionSectorDiagnosticsRow = {
  sectorName: string;
  rowCount: number;
  hitRatio: number | null;
  avgExcessReturn5d: number | null;
};

export type PredictionHistoryDetail = {
  activeSectorModelVersion: string | null;
  activeStockModelVersion: string | null;
  sectorSeries: PredictionHistorySeriesPoint[];
  stockSeries: PredictionHistorySeriesPoint[];
  rows: PredictionHistoryRow[];
  availablePredictionDates: string[];
  selectedPredictionDate: string | null;
  probabilityBuckets: PredictionProbabilityBucketRow[];
  rankDiagnostics: PredictionRankDiagnosticsRow[];
  weakSectors: PredictionSectorDiagnosticsRow[];
};

export type CurrentPolicyItem = {
  scope: "sector" | "stock" | "service";
  policyKey: string;
  label: string;
  value: string;
  note: string | null;
};

export type ModelAdjustmentLogRow = {
  adjustmentId: string;
  adjustmentScope: string;
  policyKey: string;
  previousValue: string | null;
  newValue: string | null;
  reason: string;
  appliedBy: string;
  appliedAt: string;
};

export type MacroStatus = {
  latestTradeDate: string | null;
  indicatorRows: number;
  distinctIndicators: number;
  eventRows: number;
  riskRegime: string | null;
  liquidityRegime: string | null;
  usdkrwReturn1d: number | null;
  dxyReturn5d: number | null;
  krTermSpread: number | null;
  usTermSpread: number | null;
  wtiReturn5d: number | null;
  goldReturn5d: number | null;
  copperReturn5d: number | null;
  chinaProxyReturn1d: number | null;
  chinaProxyReturn5d: number | null;
  scfiClose: number | null;
  scfiReturn5d: number | null;
  scfiObservedDate: string | null;
  scfiLagDays: number | null;
  soxReturn1d: number | null;
  vixClose: number | null;
  vixReturn1d: number | null;
};

export type MacroTrendPoint = {
  tradeDate: string;
  kospiClose: number | null;
  kosdaqClose: number | null;
  usdkrwClose: number | null;
  usdkrwReturn1d: number | null;
  usdkrwReturn5d: number | null;
  wtiClose: number | null;
  wtiReturn5d: number | null;
  brentClose: number | null;
  brentReturn5d: number | null;
};

export type MacroTrendDetail = {
  latestTradeDate: string | null;
  latestKospiClose: number | null;
  latestKosdaqClose: number | null;
  latestUsdkrwClose: number | null;
  latestUsdkrwReturn1d: number | null;
  latestUsdkrwReturn5d: number | null;
  latestWtiClose: number | null;
  latestWtiReturn5d: number | null;
  latestBrentClose: number | null;
  latestBrentReturn5d: number | null;
  history: MacroTrendPoint[];
};

export type SemiconductorExternalFactorStatusRow = {
  factorKey: string;
  latestTradeDate: string | null;
  latestValue: number | null;
  factorUnit: string | null;
  sourceName: string | null;
  sourceMode: string | null;
};

export type SemiconductorExternalStatus = {
  latestTradeDate: string | null;
  factorRowCount: number;
  aiCapexValue: number | null;
  aiCapexYoy: number | null;
  aiCapexQoq: number | null;
  aiCapexRegimeScore: number | null;
  tsmcRevenueValue: number | null;
  tsmcRevenueMom: number | null;
  tsmcRevenueYoy: number | null;
  foundryCycleScore: number | null;
  latestFactors: SemiconductorExternalFactorStatusRow[];
};

export type CredentialReminderStatus = {
  service: string;
  issuedAt: string | null;
  expiresAt: string | null;
  validDays: number;
  reminderLeadDays: number;
  today: string;
  daysUntilExpiry: number | null;
  isReminderWindow: boolean;
  isExpired: boolean;
};

export type EvaluationBackfillItem = {
  modelType: "sector" | "stock";
  modelVersion: string;
  evalCount: number;
  evalMin: string | null;
  evalMax: string | null;
  maxPredictionDate: string | null;
  isComplete: boolean;
  progressDays: number | null;
  totalDays: number | null;
};

export type EvaluationBackfillStatus = {
  isRunning: boolean;
  runningQueryCount: number;
  startedAt: string | null;
  elapsedSeconds: number | null;
  isAutovacuumRunning: boolean;
  autovacuumCount: number;
  autovacuumStartedAt: string | null;
  autovacuumElapsedSeconds: number | null;
  items: EvaluationBackfillItem[];
};

export type MonitoringOverview = {
  dataStatus: {
    latestStockTradeDate: string | null;
    latestMarketTradeDate: string | null;
    stockMasterCount: number;
    classifiedCount: number;
    missingClassificationCount: number;
    latestPredictionRunAt: string | null;
  };
  activeModels: ActiveModel[];
  latestPredictionDate: string | null;
  latestCurrentSectorTradeDate: string | null;
  selectedSectorCode: string | null;
  selectedSectorName: string | null;
  currentSectors: CurrentSectorStatusRow[];
  topSectors: TopSectorPrediction[];
  topStocks: TopStockPrediction[];
  trendStocks: TopStockPrediction[];
  reboundStocks: TopStockPrediction[];
  neutralStocks: TopStockPrediction[];
  stockStrategyCounts: {
    trend: number;
    rebound: number;
    neutral: number;
  };
  performance: PerformanceRow[];
  predictionHistory: PredictionHistoryRow[];
  currentPolicies: CurrentPolicyItem[];
  latestAdjustments: ModelAdjustmentLogRow[];
  macroStatus: MacroStatus;
  semiconductorExternalStatus: SemiconductorExternalStatus;
  credentialReminder: CredentialReminderStatus | null;
  evaluationBackfillStatus: EvaluationBackfillStatus;
};

export type SectorTrendPoint = {
  tradeDate: string;
  cumulativeIndex: number;
  sectorReturn1d: number | null;
  predictionProbability: number | null;
};

export type SectorDetail = {
  sectorCode: string;
  sectorName: string;
  market: string | null;
  activeSectorModelVersion: string | null;
  latestPredictionDate: string | null;
  latestPredictionProbability: number | null;
  latestPredictionRank: number | null;
  latestEvaluatedPredictionDate: string | null;
  latestEvaluatedProbability: number | null;
  latestEvaluatedExcessReturn: number | null;
  history: SectorTrendPoint[];
  predictionWindowDates: string[];
};

export function formatPercent(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;
}

export function formatRatio(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return `${(value * 100).toFixed(1)}%`;
}

export function formatDate(value: string | null | undefined) {
  if (!value) {
    return "-";
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(parsed);
  }

  return value.slice(0, 10);
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return "-";
  }

  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatRankChange(currentRank: number, previousRank: number | null) {
  if (previousRank === null) {
    return "new";
  }

  const delta = previousRank - currentRank;
  if (delta === 0) {
    return "-";
  }

  return delta > 0 ? `up ${delta}` : `down ${Math.abs(delta)}`;
}

export function getFinancialJudgementLabel(value: string | null | undefined) {
  switch (value) {
    case "pass":
      return "Finance Pass";
    case "review":
      return "Finance Review";
    case "reject":
      return "Finance Reject";
    case "unavailable":
      return "Finance N/A";
    default:
      return "Finance N/A";
  }
}

export function getFinancialJudgementTone(value: string | null | undefined) {
  switch (value) {
    case "pass":
      return "pass";
    case "review":
      return "review";
    case "reject":
      return "reject";
    case "unavailable":
      return "unavailable";
    default:
      return "unavailable";
  }
}

export function formatFinancialRiskScore(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return null;
  }

  return Math.round(value);
}

export function formatFinancialReasonSummary(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return String(value)
    .replace("二쇱슂 ?щТ 寃쎄퀬 ?놁쓬", "주요 재무 경고 없음")
    .replace("?댁옄蹂댁긽諛곗쑉 遺議?", "이자보상배율 부족")
    .replace("遺梨꾨퉬???믪쓬", "부채비율 높음")
    .replace("?좊룞鍮꾩쑉 ??쓬", "유동비율 낮음")
    .replace("?뱀쥖鍮꾩쑉 ??쓬", "당좌비율 낮음")
    .replace("?꾩쟻 ?댁씡?щ젰 痍⑥빟", "누적 이익여력 취약")
    .replace("?곸뾽二쇨린 ?κ린", "영업주기 장기")
    .replace("?섏씡??異붽? ?뺤씤 ?꾩슂", "수익성 추가 확인 필요");
}
