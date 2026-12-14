import Link from "next/link";

import { getOperationsStatus } from "../../monitoring/data";
import { formatDate, formatDateTime, formatRatio } from "../../monitoring/shared";
import { ModelRefreshButton } from "./model-refresh-button";

export default async function ModelOperationsPage() {
  const status = await getOperationsStatus();
  return <main className="monitor-shell">
    <section className="hero-panel"><div><p className="eyebrow">Model operations</p><h1>모델 운영</h1><p className="hero-copy">활성 모델의 성능과 최근 실행을 확인하고, 필요 시 재학습과 최신 예측 생성을 하나의 작업으로 시작합니다.</p></div><div className="hero-meta"><span>Execution control</span><strong>{status.modelExecutionEnabled ? "Enabled" : "Disabled"}</strong><small>UI starts only the fixed train + predict workflow.</small></div></section>
    <section className="panel operation-action-panel"><div><p className="eyebrow">Manual run</p><h2>즉시 모델 생성</h2></div><ModelRefreshButton enabled={status.modelExecutionEnabled} /></section>
    <section className="dashboard-grid secondary operation-grid">
      <section className="panel"><div className="panel-header"><div><p className="eyebrow">Active models</p><h2>활성 모델</h2></div></div><div className="model-grid">{status.models.map((model) => <article className="model-card" key={model.modelVersion}><div className="model-card-header"><strong>{model.modelType}</strong><span>{model.algorithm}</span></div><dl><div><dt>Train window</dt><dd>{formatDate(model.trainedFrom)} ~ {formatDate(model.trainedTo)}</dd></div><div><dt>Features</dt><dd>{model.featureCount}</dd></div><div><dt>Accuracy</dt><dd>{formatRatio(model.accuracy)}</dd></div><div><dt>Top hit</dt><dd>{formatRatio(model.topBucketHitRatio)}</dd></div></dl><Link className="detail-link" href={`/feature-influence/${model.modelVersion}`}>변수 영향 보기</Link></article>)}</div></section>
      <section className="panel"><div className="panel-header"><div><p className="eyebrow">Execution history</p><h2>최근 실행 기록</h2></div></div><div className="operation-run-list">{status.runs.map((run) => <article className="operation-run-card" key={run.runId}><div><strong>{run.mode}</strong><span className={`run-status ${run.status}`}>{run.status}</span></div><small>{formatDateTime(run.startedAt)} {run.finishedAt ? `~ ${formatDateTime(run.finishedAt)}` : "~ running"}</small><small>{run.notes ?? "-"}</small>{run.steps.map((step) => <small key={step.name}>{step.name}: {step.status}</small>)}</article>)}{status.runs.length === 0 ? <p className="table-empty">실행 기록이 없습니다.</p> : null}</div></section>
    </section>
  </main>;
}
