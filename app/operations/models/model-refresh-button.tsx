"use client";

import { useState } from "react";

export function ModelRefreshButton({ enabled }: { enabled: boolean }) {
  const [message, setMessage] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function startRefresh() {
    setRunning(true);
    setMessage(null);
    try {
      const response = await fetch("/api/operations/model-refresh", { method: "POST" });
      const payload = await response.json() as { runId?: string; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Model refresh could not start.");
      setMessage(`실행 시작: ${payload.runId}. 아래 실행 기록을 새로고침해 상태를 확인하세요.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Model refresh could not start.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="model-run-action">
      <button className="model-run-button" disabled={!enabled || running} onClick={startRefresh} type="button">
        {running ? "시작 중..." : "모델 재학습 및 예측 생성"}
      </button>
      <small>{enabled ? "학습 완료 후 최신 종목 예측을 연속 생성합니다." : "실행하려면 .env에 MODEL_OPERATION_EXECUTION_ENABLED=true를 설정하세요."}</small>
      {message ? <p>{message}</p> : null}
    </div>
  );
}
