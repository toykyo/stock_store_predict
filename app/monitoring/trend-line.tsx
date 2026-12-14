export function TrendLine({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="muted">-</span>;
  const min = Math.min(...values, 100), max = Math.max(...values, 100), span = max - min || 1;
  const y = (value: number) => 30 - ((value - min) / span) * 24;
  const points = values.map((value, index) => `${index / (values.length - 1) * 100},${y(value)}`).join(" ");
  const baseline = y(100);
  const rising = values.at(-1)! >= 100;
  return <svg className={`industry-rank-sparkline ${rising ? "trend-up" : "trend-down"}`} viewBox="0 0 100 34" role="img" aria-label={"\uC5C5\uC885 \uC2E4\uC81C \uC8FC\uAC00 \uCD94\uC138, \uAE30\uC900\uC120 100"}>
    <line x1="0" x2="100" y1={baseline} y2={baseline} stroke="#89968e" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </svg>;
}
