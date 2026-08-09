import Link from "next/link";

import { getMonitoringOverview } from "./monitoring/data";
import { CredentialReminderPopup } from "./monitoring/credential-reminder-popup";
import { PredictionPanels } from "./monitoring/prediction-panels";
import {
  formatDate,
  formatDateTime,
  formatFinancialReasonSummary,
  formatFinancialRiskScore,
  formatPercent,
  formatRankChange,
  formatRatio,
  getFinancialJudgementLabel,
  getFinancialJudgementTone,
} from "./monitoring/shared";

function MetricCard({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "up" | "down" }) {
  return (
    <div className="metric-card">
      <span>{label}</span>
      <strong className={tone}>{value}</strong>
    </div>
  );
}

function averageProbability(rows: Array<{ probability: number }>) {
  if (rows.length === 0) {
    return null;
  }

  return rows.reduce((sum, row) => sum + row.probability, 0) / rows.length;
}

function formatHitFlag(hitFlag: number | null, evaluated: boolean) {
  if (!evaluated) {
    return "Pending";
  }

  return hitFlag === 1 ? "Hit" : "Miss";
}

function getStrategyLabel(value: string | null | undefined) {
  switch (value) {
    case "trend":
      return "Trend";
    case "rebound":
      return "Rebound";
    default:
      return "Neutral";
  }
}

function getMacroTone(value: string | null | undefined) {
  switch (value) {
    case "risk_on":
    case "easing":
      return "up" as const;
    case "risk_off":
    case "tight":
      return "down" as const;
    default:
      return "neutral" as const;
  }
}

function formatPlainNumber(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function formatElapsedSeconds(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  const totalSeconds = Math.max(0, Math.floor(value));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }

  return `${seconds}s`;
}

function StockBadges({ badges }: { badges: string[] }) {
  if (badges.length === 0) {
    return null;
  }

  return (
    <span className="stock-badge-list">
      {badges.map((badge) => (
        <small className="stock-badge-chip" key={badge}>
          {badge}
        </small>
      ))}
    </span>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await searchParams;
  const overview = await getMonitoringOverview(null);
  const latestPerformance = overview.performance.slice(0, 6);
  const financePassCount = overview.topStocks.filter((row) => row.financialJudgement === "pass").length;
  const financeReviewCount = overview.topStocks.filter((row) => row.financialJudgement === "review").length;
  const financeRejectCount = overview.topStocks.filter((row) => row.financialJudgement === "reject").length;
  const financeUnavailableCount = overview.topStocks.filter((row) => !row.financialJudgement || row.financialJudgement === "unavailable").length;
  const financePassRows = overview.topStocks.filter((row) => row.financialJudgement === "pass").slice(0, 6);
  const trendRows = overview.trendStocks;
  const reboundRows = overview.reboundStocks;
  const neutralRows = overview.neutralStocks;
  const avgTopProbability = averageProbability(overview.topStocks);
  const latestStockPerformance = overview.performance.find((row) => row.entityType === "stock") ?? null;
  const backfillStatus = overview.evaluationBackfillStatus;
  const credentialReminder = overview.credentialReminder;

  return (
    <main className="monitor-shell">
      <CredentialReminderPopup reminder={credentialReminder} />
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Stock First Console</p>
          <h1>Stock predictions come first</h1>
          <p className="hero-copy">
            The live board now starts from all financially filtered stocks. Ranking is driven by stock-model probability,
            split same-day program signals, post-prediction financial judgement, and a strategy layer that separates trend from rebound.
          </p>
        </div>
        <div className="hero-meta">
          <span>Latest stock prediction date</span>
          <strong>{formatDate(overview.latestPredictionDate)}</strong>
          <small>Last prediction run {formatDateTime(overview.dataStatus.latestPredictionRunAt)}</small>
        </div>
      </section>

      <section className="metrics-grid">
        <MetricCard label="top 20 candidates" value={String(overview.topStocks.length)} />
        <MetricCard label="trend candidates" value={String(overview.stockStrategyCounts.trend)} tone={overview.stockStrategyCounts.trend > 0 ? "up" : "neutral"} />
        <MetricCard label="rebound candidates" value={String(overview.stockStrategyCounts.rebound)} />
        <MetricCard label="finance pass" value={String(financePassCount)} tone={financePassCount > 0 ? "up" : "neutral"} />
        <MetricCard label="finance review" value={String(financeReviewCount)} />
        <MetricCard
          label="finance reject"
          value={String(financeRejectCount)}
          tone={financeRejectCount > 0 ? "down" : "neutral"}
        />
        <MetricCard label="avg top probability" value={formatRatio(avgTopProbability)} />
        <MetricCard label="kiwoom key expiry" value={formatDate(credentialReminder?.expiresAt ?? null)} />
        <MetricCard
          label="latest stock hit ratio"
          value={latestStockPerformance ? formatRatio(latestStockPerformance.hitRatio) : "-"}
          tone={latestStockPerformance && latestStockPerformance.hitRatio >= 0.5 ? "up" : "neutral"}
        />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Evaluation backfill</p>
            <h2>Historical evaluation load status</h2>
            <small>Shows whether prediction evaluation rows are still being loaded for the active models.</small>
          </div>
        </div>
        <div className="metrics-grid">
          <MetricCard
            label="backfill state"
            value={backfillStatus.isRunning ? "Running" : "Idle"}
            tone={backfillStatus.isRunning ? "up" : "neutral"}
          />
          <MetricCard label="running queries" value={String(backfillStatus.runningQueryCount)} />
          <MetricCard label="started" value={formatDateTime(backfillStatus.startedAt)} />
          <MetricCard label="elapsed" value={formatElapsedSeconds(backfillStatus.elapsedSeconds)} />
        </div>
        <div className="table-block">
          <div className="table-row header policy-row">
            <span>Model</span>
            <span>Loaded range</span>
            <span>Latest target</span>
            <span>Status</span>
          </div>
          {backfillStatus.items.map((row) => (
            <div className="table-row policy-row" key={`${row.modelType}-${row.modelVersion}`}>
              <span>
                <strong>{row.modelType}</strong>
                <small>{row.modelVersion}</small>
              </span>
              <span>
                <strong>{formatDate(row.evalMin)} ~ {formatDate(row.evalMax)}</strong>
                <small>{row.evalCount.toLocaleString("en-US")} rows</small>
              </span>
              <span>
                <strong>{formatDate(row.maxPredictionDate)}</strong>
                <small>
                  {row.progressDays === null || row.totalDays === null
                    ? "-"
                    : `${row.progressDays}/${row.totalDays} days`}
                </small>
              </span>
              <span>
                <strong>{row.isComplete ? "Complete" : "Loading"}</strong>
                <small>{row.isComplete ? "evaluation fully loaded" : "historical rows still missing"}</small>
              </span>
            </div>
          ))}
          {backfillStatus.items.length === 0 ? (
            <div className="table-empty">No active model backfill status is available.</div>
          ) : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Macro layer</p>
            <h2>Current macro regime</h2>
            <small>Common market context shared across the full Korea stock universe. This is the live status of the new macro layer.</small>
          </div>
          <Link className="detail-link" href="/macro/oil-fx">
            Oil / FX detail
          </Link>
        </div>
        <div className="metrics-grid">
          <MetricCard label="macro date" value={formatDate(overview.macroStatus.latestTradeDate)} />
          <MetricCard
            label="risk regime"
            value={overview.macroStatus.riskRegime ?? "-"}
            tone={getMacroTone(overview.macroStatus.riskRegime)}
          />
          <MetricCard
            label="liquidity regime"
            value={overview.macroStatus.liquidityRegime ?? "-"}
            tone={getMacroTone(overview.macroStatus.liquidityRegime)}
          />
          <MetricCard label="indicators" value={String(overview.macroStatus.distinctIndicators)} />
          <MetricCard label="indicator rows" value={String(overview.macroStatus.indicatorRows)} />
          <MetricCard label="event rows" value={String(overview.macroStatus.eventRows)} />
          <MetricCard label="USD/KRW 1D" value={formatPercent(overview.macroStatus.usdkrwReturn1d)} />
          <MetricCard label="DXY 5D" value={formatPercent(overview.macroStatus.dxyReturn5d)} />
          <MetricCard label="KR term spread" value={overview.macroStatus.krTermSpread === null ? "-" : overview.macroStatus.krTermSpread.toFixed(2)} />
          <MetricCard label="US term spread" value={overview.macroStatus.usTermSpread === null ? "-" : overview.macroStatus.usTermSpread.toFixed(2)} />
          <MetricCard label="WTI 5D" value={formatPercent(overview.macroStatus.wtiReturn5d)} />
          <MetricCard label="Gold 5D" value={formatPercent(overview.macroStatus.goldReturn5d)} />
          <MetricCard label="Copper 5D" value={formatPercent(overview.macroStatus.copperReturn5d)} />
          <MetricCard label="China proxy 1D" value={formatPercent(overview.macroStatus.chinaProxyReturn1d)} />
          <MetricCard label="China proxy 5D" value={formatPercent(overview.macroStatus.chinaProxyReturn5d)} />
          <MetricCard label="SCFI close" value={overview.macroStatus.scfiClose === null ? "-" : overview.macroStatus.scfiClose.toFixed(2)} />
          <MetricCard label="SCFI 5D" value={formatPercent(overview.macroStatus.scfiReturn5d)} />
          <MetricCard label="SCFI obs" value={formatDate(overview.macroStatus.scfiObservedDate)} />
          <MetricCard label="SCFI lag days" value={overview.macroStatus.scfiLagDays === null ? "-" : String(overview.macroStatus.scfiLagDays)} />
          <MetricCard label="SOX 1D" value={formatPercent(overview.macroStatus.soxReturn1d)} />
          <MetricCard label="VIX close" value={overview.macroStatus.vixClose === null ? "-" : overview.macroStatus.vixClose.toFixed(2)} />
          <MetricCard label="VIX 1D" value={formatPercent(overview.macroStatus.vixReturn1d)} />
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Semiconductor external layer</p>
            <h2>Semiconductor driver status</h2>
            <small>Raw external semiconductor factors are now stored separately, then reflected into market and macro layers.</small>
          </div>
        </div>
        <div className="metrics-grid">
          <MetricCard label="raw latest date" value={formatDate(overview.semiconductorExternalStatus.latestTradeDate)} />
          <MetricCard label="raw factor rows" value={String(overview.semiconductorExternalStatus.factorRowCount)} />
          <MetricCard label="AI CAPEX value" value={formatPlainNumber(overview.semiconductorExternalStatus.aiCapexValue)} />
          <MetricCard label="AI CAPEX YoY" value={formatPercent(overview.semiconductorExternalStatus.aiCapexYoy)} />
          <MetricCard label="AI CAPEX QoQ" value={formatPercent(overview.semiconductorExternalStatus.aiCapexQoq)} />
          <MetricCard label="AI CAPEX regime" value={formatPlainNumber(overview.semiconductorExternalStatus.aiCapexRegimeScore)} tone={(overview.semiconductorExternalStatus.aiCapexRegimeScore ?? 0) >= 0.7 ? "up" : "neutral"} />
          <MetricCard label="TSMC revenue" value={formatPlainNumber(overview.semiconductorExternalStatus.tsmcRevenueValue)} />
          <MetricCard label="TSMC MoM" value={formatPercent(overview.semiconductorExternalStatus.tsmcRevenueMom)} />
          <MetricCard label="TSMC YoY" value={formatPercent(overview.semiconductorExternalStatus.tsmcRevenueYoy)} />
          <MetricCard label="foundry cycle" value={formatPlainNumber(overview.semiconductorExternalStatus.foundryCycleScore)} tone={(overview.semiconductorExternalStatus.foundryCycleScore ?? 0) >= 0.7 ? "up" : "neutral"} />
        </div>
        <div className="table-block">
          <div className="table-row header policy-row">
            <span>Factor</span>
            <span>Latest date</span>
            <span>Value</span>
            <span>Source</span>
          </div>
          {overview.semiconductorExternalStatus.latestFactors.map((row) => (
            <div className="table-row policy-row" key={row.factorKey}>
              <span>
                <strong>{row.factorKey}</strong>
                <small>{row.factorUnit ?? "-"}</small>
              </span>
              <span>{formatDate(row.latestTradeDate)}</span>
              <span>{formatPlainNumber(row.latestValue, 6)}</span>
              <span>
                <strong>{row.sourceMode ?? "-"}</strong>
                <small>{row.sourceName ?? "-"}</small>
              </span>
            </div>
          ))}
          {overview.semiconductorExternalStatus.latestFactors.length === 0 ? (
            <div className="table-empty">No semiconductor external factors have been stored yet.</div>
          ) : null}
        </div>
      </section>

      <section className="detail-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">1. Trend Rise Recommendations</p>
              <h2>추세 상승 후보</h2>
              <small>가격 구조와 모멘텀이 유지되는 종목만 별도로 보여줍니다. 종목명을 누르면 상세 페이지로 이동합니다.</small>
            </div>
          </div>
          <div className="table-block">
            <div className="table-row header top-stock-row">
              <span>S.Rank</span>
              <span>Stock</span>
              <span>Prob.</span>
              <span>Finance</span>
              <span>R.Chg</span>
            </div>
            {trendRows.map((row) => {
              const riskScore = formatFinancialRiskScore(row.financialRiskScore);

              return (
                <div className="table-row top-stock-row" key={`${row.ticker}-${row.modelVersion}`}>
                  <span>{row.strategyRank ?? row.rank}</span>
                  <span>
                    <Link className="stock-name-link" href={`/stocks/${row.ticker}`}>
                      <strong>{row.name}</strong>
                    </Link>
                    <small>{row.ticker}</small>
                    <small>{row.industryName ?? row.sectorName ?? "-"}</small>
                    <small>{getStrategyLabel(row.strategyType)} / overall {row.rank}</small>
                    <StockBadges badges={row.badges} />
                  </span>
                  <span>
                    <strong>{formatRatio(row.probability)}</strong>
                    <small>{formatDate(row.predictionDate)}</small>
                  </span>
                  <span>
                    <strong className={`judgement-badge ${getFinancialJudgementTone(row.financialJudgement)}`}>
                      {getFinancialJudgementLabel(row.financialJudgement)}
                    </strong>
                    <small>
                      Pre {row.preFilterStatus ?? "-"}
                      {riskScore === null ? "" : ` | Risk ${riskScore}`}
                    </small>
                    {row.strategyReason ? <small>{row.strategyReason}</small> : null}
                    {row.financialReasonSummary ? <small>{formatFinancialReasonSummary(row.financialReasonSummary)}</small> : null}
                  </span>
                  <span>{formatRankChange(row.rank, row.previousRank)}</span>
                </div>
              );
            })}
            {trendRows.length === 0 ? (
              <div className="table-empty">No trend candidates are available in the current prediction set.</div>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">2. Rebound Rise Recommendations</p>
              <h2>반등 상승 후보</h2>
              <small>최근 약세였지만 수급, 거래대금, 되돌림 신호가 보이는 종목을 별도로 보여줍니다.</small>
            </div>
          </div>
          <div className="table-block">
            <div className="table-row header top-stock-row">
              <span>S.Rank</span>
              <span>Stock</span>
              <span>Prob.</span>
              <span>Finance</span>
              <span>R.Chg</span>
            </div>
            {reboundRows.map((row) => {
              const riskScore = formatFinancialRiskScore(row.financialRiskScore);

              return (
                <div className="table-row top-stock-row" key={`rebound-${row.ticker}-${row.modelVersion}`}>
                  <span>{row.strategyRank ?? row.rank}</span>
                  <span>
                    <Link className="stock-name-link" href={`/stocks/${row.ticker}`}>
                      <strong>{row.name}</strong>
                    </Link>
                    <small>{row.ticker}</small>
                    <small>{row.industryName ?? row.sectorName ?? "-"}</small>
                    <small>{getStrategyLabel(row.strategyType)} / overall {row.rank}</small>
                    <StockBadges badges={row.badges} />
                  </span>
                  <span>
                    <strong>{formatRatio(row.probability)}</strong>
                    <small>{formatDate(row.predictionDate)}</small>
                  </span>
                  <span>
                    <strong className={`judgement-badge ${getFinancialJudgementTone(row.financialJudgement)}`}>
                      {getFinancialJudgementLabel(row.financialJudgement)}
                    </strong>
                    <small>
                      Pre {row.preFilterStatus ?? "-"}
                      {riskScore === null ? "" : ` | Risk ${riskScore}`}
                    </small>
                    {row.strategyReason ? <small>{row.strategyReason}</small> : null}
                    {row.financialReasonSummary ? <small>{formatFinancialReasonSummary(row.financialReasonSummary)}</small> : null}
                  </span>
                  <span>{formatRankChange(row.rank, row.previousRank)}</span>
                </div>
              );
            })}
            {reboundRows.length === 0 ? (
              <div className="table-empty">No rebound candidates are available in the current prediction set.</div>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">3. Finance Overlay Summary</p>
              <h2>재무 필터 통과 현황</h2>
              <small>현재 추천 후보 중 재무적으로 얼마나 통과했는지와, 통과 종목 중 어떤 종목이 강한지 빠르게 확인하는 요약 보드입니다.</small>
            </div>
          </div>
          <div className="stock-summary-stack">
            <div className="stock-summary-card">
              <span>Finance pass</span>
              <strong>{financePassCount}</strong>
              <small>현재 상위 추천군 중 재무 위험이 낮아 비교적 바로 검토 가능한 종목 수입니다.</small>
            </div>
            <div className="stock-summary-card">
              <span>Finance review</span>
              <strong>{financeReviewCount}</strong>
              <small>모델 신호는 있으나 부채, 유동성, 수익성 측면의 추가 확인이 필요한 종목 수입니다.</small>
            </div>
            <div className="stock-summary-card">
              <span>Finance unavailable</span>
              <strong>{financeUnavailableCount}</strong>
              <small>재무 커버리지가 비어 있어 상세 페이지에서 원문 항목을 별도로 확인해야 하는 종목 수입니다.</small>
            </div>
            <div className="stock-summary-card">
              <span>Neutral strategy</span>
              <strong>{overview.stockStrategyCounts.neutral}</strong>
              <small>추세도 반등도 아닌 중립 전략군에 속한 종목 수입니다.</small>
            </div>
          </div>
          <div className="table-block compact-table-block">
            <div className="table-row header stock-pass-row">
              <span>Rank</span>
              <span>Pass candidate</span>
              <span>Prob.</span>
              <span>Reason</span>
            </div>
            {financePassRows.map((row) => (
              <div className="table-row stock-pass-row" key={`pass-${row.ticker}-${row.rank}`}>
                <span>{row.rank}</span>
                <span>
                  <Link className="stock-name-link" href={`/stocks/${row.ticker}`}>
                    <strong>{row.name}</strong>
                  </Link>
                  <small>{row.ticker}</small>
                  <small>{row.industryName ?? row.sectorName ?? "-"}</small>
                  <small>{getStrategyLabel(row.strategyType)}</small>
                  <StockBadges badges={row.badges} />
                </span>
                <span>{formatRatio(row.probability)}</span>
                <span>{formatFinancialReasonSummary(row.financialReasonSummary) ?? "주요 재무 경고 없음"}</span>
              </div>
            ))}
            {financePassRows.length === 0 ? (
              <div className="table-empty">No finance-pass candidates are visible in the current top 20.</div>
            ) : null}
          </div>
        </section>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Sector context</p>
            <h2>Sector boards for reference</h2>
            <small>Sector predictions are now secondary context. Use them to read market structure, not to gate stock selection.</small>
          </div>
        </div>
        <PredictionPanels
          currentSectors={overview.currentSectors}
          latestCurrentSectorTradeDate={overview.latestCurrentSectorTradeDate}
        />
      </section>

      <section className="dashboard-grid secondary">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Models</p>
              <h2>Active model registry</h2>
            </div>
          </div>
          <div className="model-grid">
            {overview.activeModels.map((model) => (
              <article className="model-card" key={model.modelVersion}>
                <div className="model-card-header">
                  <strong>{model.modelType}</strong>
                  <span>{model.algorithm}</span>
                </div>
                <dl>
                  <div>
                    <dt>Version</dt>
                    <dd>{model.modelVersion}</dd>
                  </div>
                  <div>
                    <dt>Train window</dt>
                    <dd>{formatDate(model.trainedFrom)} to {formatDate(model.trainedTo)}</dd>
                  </div>
                  <div>
                    <dt>Features</dt>
                    <dd>{model.featureCount}</dd>
                  </div>
                  <div>
                    <dt>Accuracy</dt>
                    <dd>{formatRatio(model.accuracy)}</dd>
                  </div>
                  <div>
                    <dt>AUC</dt>
                    <dd>{model.auc === null ? "-" : model.auc.toFixed(3)}</dd>
                  </div>
                  <div>
                    <dt>Top bucket hit</dt>
                    <dd>{formatRatio(model.topBucketHitRatio)}</dd>
                  </div>
                  <div>
                    <dt>Top bucket avg return</dt>
                    <dd>{formatPercent(model.topBucketAvgExcess)}</dd>
                  </div>
                  <div>
                    <dt>Created</dt>
                    <dd>{formatDateTime(model.createdAt)}</dd>
                  </div>
                </dl>
                <Link className="detail-link" href={`/feature-influence/${model.modelVersion}`}>
                  View feature influence
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Performance</p>
              <h2>Recent evaluation</h2>
            </div>
          </div>
          <div className="table-block">
            <div className="table-row header">
              <span>Date</span>
              <span>Type</span>
              <span>Hit ratio</span>
              <span>Avg return</span>
            </div>
            {latestPerformance.map((row) => (
              <div className="table-row" key={`${row.predictionDate}-${row.entityType}-${row.modelVersion}`}>
                <span>{formatDate(row.predictionDate)}</span>
                <span>
                  <strong>{row.entityType}</strong>
                  <small>{row.modelVersion}</small>
                </span>
                <span>{formatRatio(row.hitRatio)}</span>
                <span>{formatPercent(row.avgExcessReturn)}</span>
              </div>
            ))}
          </div>
        </section>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Policy</p>
            <h2>Current policy and latest adjustments</h2>
            <small>Operational thresholds and recent manual tuning history should stay explicit as the model is adjusted over time.</small>
          </div>
        </div>
        <section className="dashboard-grid secondary">
          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Current policy</p>
                <h2>Active policy set</h2>
              </div>
            </div>
            <div className="table-block">
              <div className="table-row header policy-row">
                <span>Scope</span>
                <span>Policy</span>
                <span>Value</span>
                <span>Note</span>
              </div>
              {overview.currentPolicies.map((row) => (
                <div className="table-row policy-row" key={`${row.scope}-${row.policyKey}`}>
                  <span>{row.scope}</span>
                  <span>
                    <strong>{row.label}</strong>
                    <small>{row.policyKey}</small>
                  </span>
                  <span>{row.value}</span>
                  <span>{row.note ?? "-"}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Adjustments</p>
                <h2>Latest adjustment log</h2>
              </div>
            </div>
            <div className="table-block">
              <div className="table-row header adjustment-row">
                <span>Date</span>
                <span>Scope</span>
                <span>Change</span>
                <span>Reason</span>
              </div>
              {overview.latestAdjustments.map((row) => (
                <div className="table-row adjustment-row" key={row.adjustmentId}>
                  <span>{formatDateTime(row.appliedAt)}</span>
                  <span>{row.adjustmentScope}</span>
                  <span>
                    <strong>{row.policyKey}</strong>
                    <small>{`${row.previousValue ?? "-"} -> ${row.newValue ?? "-"}`}</small>
                  </span>
                  <span>
                    <strong>{row.reason}</strong>
                    <small>{row.appliedBy}</small>
                  </span>
                </div>
              ))}
              {overview.latestAdjustments.length === 0 ? (
                <div className="table-empty">No adjustment log rows are recorded yet.</div>
              ) : null}
            </div>
          </section>
        </section>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">History</p>
            <h2>Prediction history</h2>
            <small>Recent sector and stock predictions joined with realized 5-day outcome when evaluation is available.</small>
          </div>
          <Link className="detail-link" href="/prediction-history">
            Detail
          </Link>
        </div>
        <div className="table-block">
          <div className="table-row header prediction-history-row">
            <span>Date</span>
            <span>Type</span>
            <span>Name</span>
            <span>Prob.</span>
            <span>Excess</span>
            <span>Status</span>
          </div>
          {overview.predictionHistory.map((row) => (
            <div className="table-row prediction-history-row" key={`${row.predictionDate}-${row.entityType}-${row.entityKey}-${row.modelVersion}`}>
              <span>{formatDate(row.predictionDate)}</span>
              <span>
                <strong>{row.entityType}</strong>
                <small>P.Rank {row.predictedRank}</small>
              </span>
              <span>
                <strong>{row.displayName}</strong>
                <small>{row.entityType === "stock" ? row.sectorName ?? "-" : row.entityKey}</small>
              </span>
              <span>{formatRatio(row.predictedProbability)}</span>
              <span>{row.evaluated ? formatPercent(row.actualExcessReturn5d) : "-"}</span>
              <span>
                <strong>{formatHitFlag(row.hitFlag, row.evaluated)}</strong>
                <small>{row.modelVersion}</small>
              </span>
            </div>
          ))}
          {overview.predictionHistory.length === 0 ? (
            <div className="table-empty">No prediction history rows are available.</div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
