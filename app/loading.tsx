export default function Loading() {
  return (
    <div className="dialog-backdrop" role="status" aria-live="polite" aria-busy="true">
      <div
        className="dialog-panel"
        style={{
          width: "min(420px, calc(100vw - 48px))",
          display: "flex",
          alignItems: "center",
          gap: 16,
          padding: 24,
        }}
      >
        <span className="loading-spinner" aria-hidden="true" />
        <div>
          <strong style={{ display: "block", fontSize: "1.05rem" }}>로딩 중</strong>
          <p style={{ margin: "5px 0 0", color: "var(--muted)" }}>
            화면에 필요한 데이터를 불러오고 있습니다.
          </p>
        </div>
      </div>
    </div>
  );
}
