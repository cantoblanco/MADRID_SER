import { describe, it, expect } from "vitest";
import { optimizeOpenPaths } from "../src/utils/optimizer";
function brute(matrix: number[][], count: number) {
  let best = Infinity;
  const walk = (current: number, visited: number[], cost: number) => {
    if (visited.length === count) { best = Math.min(best, cost); return; }
    for (let next = 1; next < matrix.length; next++) if (!visited.includes(next)) walk(next, [...visited, next], cost + matrix[current][next]);
  };
  walk(0, [], 0); return best;
}
describe("Fixed-start, open asymmetric path DP", () => {
  it("matches brute force for selecting and ordering five of seven nodes", () => {
    const n = 7, matrix = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === j ? 0 : (i * 17 + j * 31 + i * j * 5) % 97 + 1));
    const r = optimizeOpenPaths(matrix, Array(n).fill(0), Array(n).fill(0), 5);
    expect(r[0].seconds).toBe(brute(matrix, 5)); expect(new Set(r[0].order).size).toBe(5);
  });
  it("avoids the known nearest-neighbor trap on a directed matrix", () => {
    const matrix = [[0,1,2,50,50,50],[50,0,100,100,100,100],[50,1,0,2,50,50],[50,50,50,0,2,50],[50,50,50,50,0,2],[50,50,50,50,50,0]];
    const r = optimizeOpenPaths(matrix, Array(5).fill(0), Array(5).fill(0), 5);
    expect(r[0].seconds).toBe(brute(matrix,5)); expect(r[0].order[0]).not.toBe(0);
  });
  it("does not force a return to destination or current location", () => {
    const r = optimizeOpenPaths([[0,10,20],[999,0,10],[999,10,0]], [0,0],[0,0],2);
    expect(r[0].seconds).toBe(20); expect(r[0].order).toEqual([0,1]);
  });
  it("returns no fabricated five-point route when only four are reachable", () => {
    const matrix = Array.from({length:6}, () => Array(6).fill(null)); matrix[0][1]=10 as never;
    expect(optimizeOpenPaths(matrix,Array(5).fill(0),Array(5).fill(0),5)).toEqual([]);
  });
  it("respects time budget including slow search allowance", () => {
    const m=Array.from({length:7},(_,i)=>Array.from({length:7},(_,j)=>i===j?0:20));
    expect(optimizeOpenPaths(m,Array(6).fill(0),Array(6).fill(0),6,100)).toEqual([]);
    expect(optimizeOpenPaths(m,Array(6).fill(0),Array(6).fill(0),6,300)[0].order).toHaveLength(6);
  });
  it("handles fourteen candidates/eight stops without unbounded factorial work", () => {
    const m=Array.from({length:15},(_,i)=>Array.from({length:15},(_,j)=>i===j?0:Math.abs(i-j)*10+2));
    const r=optimizeOpenPaths(m,Array(14).fill(0),Array(14).fill(0),8); expect(r[0].order).toHaveLength(8);
  });
});
