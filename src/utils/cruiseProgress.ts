import { haversineMeters } from "./geo";
import type { CruiseInstruction } from "./cruise";
export type RouteIndex = { coords: number[][]; cumulative: number[]; total: number; steps: { instruction: CruiseInstruction; progress: number }[] };
function project(point: [number, number], a: number[], b: number[]) {
  const cos = Math.cos(point[1] * Math.PI / 180), scale = 111320;
  const ax = (a[0] - point[0]) * cos * scale, ay = (a[1] - point[1]) * scale;
  const bx = (b[0] - point[0]) * cos * scale, by = (b[1] - point[1]) * scale;
  const dx = bx - ax, dy = by - ay;
  const fraction = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return { fraction, distance: Math.hypot(ax + fraction * dx, ay + fraction * dy) };
}
export function routeIndex(coords: number[][], instructions: CruiseInstruction[]): RouteIndex {
  const cumulative = [0];
  for (let i = 1; i < coords.length; i++) cumulative.push(cumulative[i - 1] + haversineMeters(coords[i - 1] as [number, number], coords[i] as [number, number]));
  const index: RouteIndex = { coords, cumulative, total: cumulative.at(-1) || 0, steps: [] };
  let previous = 0;
  index.steps = instructions.map((instruction) => { const match = locateOnRoute(index, instruction.location, previous, Infinity); previous = match.progress; return { instruction, progress: previous }; });
  return index;
}
export function locateOnRoute(index: RouteIndex, point: [number, number], previous = 0, forwardWindow = 350) {
  let best = { distance: Infinity, progress: previous };
  for (let i = 1; i < index.coords.length; i++) {
    if (index.cumulative[i] < previous - 25 || index.cumulative[i - 1] > previous + forwardWindow) continue;
    const p = project(point, index.coords[i - 1], index.coords[i]);
    const progress = index.cumulative[i - 1] + p.fraction * (index.cumulative[i] - index.cumulative[i - 1]);
    // At crossings prefer nearby chronological segments, never jump a whole loop.
    const cost = p.distance + Math.max(0, progress - previous - 60) * 0.06;
    const bestCost = best.distance + Math.max(0, best.progress - previous - 60) * 0.06;
    if (cost < bestCost) best = { distance: p.distance, progress: Math.max(previous, progress) };
  }
  return best;
}
