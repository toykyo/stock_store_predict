import { Suspense } from "react";
import VariableCatalog from "./variable-catalog";
import { getVariableCatalog } from "../../monitoring/data";
import { getOperationsStatus } from "../../monitoring/data";
import { formatDate, formatDateTime } from "../../monitoring/shared";

export default async function DataOperationsPage() {
  const status = await getOperationsStatus();
  return <main className="monitor-shell">
    <section className="hero-panel"><div><p className="eyebrow">Data status</p><h1>데이터 상태</h1><p className="hero-copy">주요 원천 데이터의 최신 적재일과 누적 행 수, 최근 배치 실행 결과를 한 곳에서 확인합니다. 결측률과 변수별 backfill 범위는 다음 단계에서 추가합니다.</p></div><div className="hero-meta"><span>Sources monitored</span><strong>{status.sources.length}</strong><small>Latest database snapshots</small></div></section>
    <section className="panel"><div className="panel-header"><div><p className="eyebrow">Source freshness</p><h2>원천 데이터 최신성</h2></div></div><div className="source-status-grid">{status.sources.map((source) => <article className="source-status-card" key={source.label}><span>{source.label}</span><strong>{formatDate(source.latestDate)}</strong><small>{source.rowCount.toLocaleString("en-US")} rows stored</small></article>)}</div></section>
    <Suspense fallback={<section className="panel" role="status">변수별 수집·모델 사용 현황을 조회하고 있습니다…</section>}><LiveVariableCatalog /></Suspense>
    <section className="panel"><div className="panel-header"><div><p className="eyebrow">Batch log</p><h2>최근 적재 작업</h2></div></div><div className="table-block"><div className="table-row header data-run-row"><span>Started</span><span>Mode</span><span>Status</span><span>Details</span></div>{status.runs.map((run) => <div className="table-row data-run-row" key={run.runId}><span>{formatDateTime(run.startedAt)}</span><span><strong>{run.mode}</strong><small>{run.runId}</small></span><span><strong className={`run-status ${run.status}`}>{run.status}</strong></span><span>{run.notes ?? "-"}</span></div>)}{status.runs.length === 0 ? <div className="table-empty">배치 실행 기록이 없습니다.</div> : null}</div></section>
  </main>;
}

async function LiveVariableCatalog() {
  return <VariableCatalog rows={await getVariableCatalog()} />;
}
