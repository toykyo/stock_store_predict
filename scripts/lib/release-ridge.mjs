export function splitIndices(length, horizon) {
  const trainEnd = Math.floor(length * 0.6), testStart = Math.floor(length * 0.8);
  return {trainEnd, testStart, train: Array.from({length: Math.max(0, trainEnd - horizon)}, (_, i) => i),
    validation: Array.from({length: Math.max(0, testStart - trainEnd - horizon)}, (_, i) => trainEnd + i),
    test: Array.from({length: Math.max(0, length - testStart - horizon)}, (_, i) => testStart + i)};
}

export function standardize(rows, trainingIndices) {
  const p = rows[0].length;
  const mean = Array(p).fill(0), scale = Array(p).fill(0);
  for (const i of trainingIndices) for (let j = 0; j < p; j++) mean[j] += rows[i][j] / trainingIndices.length;
  for (const i of trainingIndices) for (let j = 0; j < p; j++) scale[j] += (rows[i][j] - mean[j]) ** 2 / trainingIndices.length;
  const active = scale.map(v => v > 1e-20);
  for (let j = 0; j < p; j++) scale[j] = Math.sqrt(scale[j]) || 1;
  return {mean, scale, active, rows: rows.map(row => [1, ...row.map((v, j) => active[j] ? (v - mean[j]) / scale[j] : 0)])};
}

export function factorize(rows, indices, penalty) {
  const p = rows[0].length, a = Array.from({length: p}, () => new Float64Array(p));
  for (const i of indices) {
    const x = rows[i];
    for (let j = 0; j < p; j++) for (let k = 0; k <= j; k++) a[j][k] += x[j] * x[k];
  }
  for (let j = 1; j < p; j++) a[j][j] += penalty * indices.length;
  for (let j = 0; j < p; j++) for (let k = 0; k <= j; k++) {
    let v = a[j][k];
    for (let m = 0; m < k; m++) v -= a[j][m] * a[k][m];
    a[j][k] = j === k ? Math.sqrt(Math.max(v, 1e-12)) : v / a[k][k];
  }
  return a;
}

export function fit(rows, indices, targets, l) {
  const p = l.length, b = Array(p).fill(0);
  for (const i of indices) for (let j = 0; j < p; j++) b[j] += rows[i][j] * targets[i];
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) b[j] -= l[j][k] * b[k];
    b[j] /= l[j][j];
  }
  for (let j = p - 1; j >= 0; j--) {
    for (let k = j + 1; k < p; k++) b[j] -= l[k][j] * b[k];
    b[j] /= l[j][j];
  }
  return b;
}
export const predict = (x, b) => x.reduce((sum, value, j) => sum + value * b[j], 0);
export const emptyMetrics = () => ({n: 0, squaredError: 0, hits: 0});
export function addMetric(m, actual, predicted) {
  m.n++; m.squaredError += (actual - predicted) ** 2;
  m.hits += Number((actual > 0) === (predicted > 0));
}
export const metrics = m => ({samples: m.n, rmse: m.n ? Math.sqrt(m.squaredError / m.n) : null,
  accuracy: m.n ? m.hits / m.n : null});
