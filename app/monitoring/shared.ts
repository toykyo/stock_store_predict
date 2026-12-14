export type ActiveModel = {
  modelVersion: string;
  modelType: string;
  trainedFrom: string | null;
  trainedTo: string | null;
  latestPredictionDate: string | null;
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
  oneDayProbability: number | null;
  oneDayRank: number | null;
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
  cumulativeHitRatio: number;
  cumulativeStrategyReturn: number | null;
  evaluatedDays: number;
};

export type PredictionHistoryRow = {
  predictionDate: string | null;
  entityType: "sector" | "stock" | "stock_1d";
  horizonDays: 1 | 5;
  entityKey: string;
  displayName: string;
  sectorName: string | null;
  modelVersion: string;
  predictedRank: number;
  predictedProbability: number;
  expectedReturn: number | null;
  actualReturn: number | null;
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
  activeStockOneDayModelVersion: string | null;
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

export type MarketFactorPoint = {
  tradeDate: string;
  kospiClose: number | null;
  kosdaqClose: number | null;
  usdkrwClose: number | null;
  dxyClose: number | null;
  kr3yYield: number | null;
  kr10yYield: number | null;
  krBaseRate: number | null;
  us2yYield: number | null;
  us10yYield: number | null;
  wtiClose: number | null;
  brentClose: number | null;
  goldClose: number | null;
  copperClose: number | null;
  chinaProxyClose: number | null;
  chinaUsdcnyClose: number | null;
  scfiClose: number | null;
  vixClose: number | null;
  usHighYieldSpread: number | null;
  usBreakevenInflation: number | null;
  usRealYield: number | null;
  krCreditSpread: number | null;
  krCp91dRate: number | null;
  krExportYoy: number | null;
  krConsumerSentiment: number | null;
  krLeadingIndex: number | null;
  krUnemploymentRate: number | null;
  krManufacturingBsi: number | null;
  usFedFundsRate: number | null;
  usCpiYoy: number | null;
  usUnemploymentRate: number | null;
  usConsumerSentiment: number | null;
};

export type MarketFactorExplorer = {
  latestTradeDate: string | null;
  history: MarketFactorPoint[];
};

export type BatchRunStatus = {
  runId: string;
  mode: string;
  tradeDate: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  status: string;
  stepCount: number;
  notes: string | null;
  steps: Array<{ name: string; status: string; startedAt: string | null; finishedAt: string | null; notes: string | null }>;
};

export type DataSourceStatus = {
  label: string;
  latestDate: string | null;
  rowCount: number;
};

export type OperationsStatus = {
  models: ActiveModel[];
  runs: BatchRunStatus[];
  sources: DataSourceStatus[];

  modelExecutionEnabled: boolean;
};

export type NewsImpact = {
  factorKey: string;
  direction: string;
  expectedStartDays: number;
  expectedPeakDays: number | null;
  expectedDurationDays: number | null;
  triggerCondition: string | null;
  rationale: string;
  confidence: number | null;
};

export type NewsTopic = {
  topicId: number;
  topicDate: string | null;
  title: string;
  summary: string;
  titleKo: string | null;
  summaryKo: string | null;
  eventStage: string;
  sourceCount: number;
  confidence: number | null;
  sourceLinks: Array<{ sourceName: string; sourceUrl: string }>;
  impacts: NewsImpact[];
};

export type NewsStockRelation = {
  topicId: number;
  topicTitle: string;
  ticker: string;
  name: string;
  attentionType: string;
  relevanceScore: number | null;
  impactDirection: string;
  impactStrength: number | null;
  rationale: string;
  predictionRank: number | null;
  predictionProbability: number | null;
};

export type NewsIntelligenceBriefing = {
  enabled: boolean;
  selectedDate: string | null;
  availableDates: string[];
  topics: NewsTopic[];
  predictedStocks: NewsStockRelation[];
  watchlistStocks: NewsStockRelation[];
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
  return value || null;
}
