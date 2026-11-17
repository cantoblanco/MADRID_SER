/** Fixed-start, free-end, fixed-cardinality asymmetric path DP.
 * Exact for the additive matrix objective over the supplied pool (not globally optimal road coverage).
 * Road-edge repetition is validated separately on actual route geometry.
 */
export type PathOption = { order: number[]; seconds: number; score: number };
export function optimizeOpenPaths(matrix: (number | null)[][], rewards: number[], endpointCosts: number[], count: number, budgetSeconds = Infinity, limit = 6): PathOption[] {
  const n = rewards.length;
  if (n > 14 || n === 0 || count < 1 || count > n) return [];
  const size = 1 << n, length = size * n;
  const costs = new Float64Array(length).fill(Infinity);
  const previous = new Int16Array(length).fill(-1);
  const cardinality = new Uint8Array(size), prizes = new Float64Array(size);
  for (let m = 1; m < size; m++) { const bit = m & -m, j = 31 - Math.clz32(bit); cardinality[m] = cardinality[m ^ bit] + 1; prizes[m] = prizes[m ^ bit] + rewards[j]; }
  for (let j = 0; j < n; j++) { const t = matrix[0]?.[j + 1]; if (t != null && Number.isFinite(t)) costs[(1 << j) * n + j] = t; }
  const finalists: { mask: number; end: number; seconds: number; score: number }[] = [];
  for (let mask = 1; mask < size; mask++) {
    const k = cardinality[mask]; if (k > count) continue;
    for (let end = 0; end < n; end++) {
      const c = costs[mask * n + end]; if (!Number.isFinite(c) || c + (k - 1) * 25 > budgetSeconds) continue;
      if (k === count) { finalists.push({ mask, end, seconds: c, score: c - prizes[mask] + endpointCosts[end] }); continue; }
      for (let next = 0; next < n; next++) {
        if (mask & (1 << next)) continue;
        const time = matrix[end + 1]?.[next + 1]; if (time == null || !Number.isFinite(time)) continue;
        const target = (mask | (1 << next)) * n + next, value = c + time;
        if (value < costs[target]) { costs[target] = value; previous[target] = end; }
      }
    }
  }
  finalists.sort((a, b) => a.score - b.score);
  const paths: PathOption[] = [];
  for (const f of finalists.slice(0, limit)) {
    const order: number[] = []; let mask = f.mask, end = f.end;
    while (end >= 0) { order.push(end); const p = previous[mask * n + end]; mask ^= 1 << end; end = p; }
    paths.push({ order: order.reverse(), seconds: f.seconds, score: f.score });
  }
  return paths;
}
