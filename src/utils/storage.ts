import type { SearchResult } from "./search";
export function readStored<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
export function writeStored(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing / storage full: still usable. */ }
}
export function validDestination(value: unknown): value is SearchResult {
  const r = value as SearchResult | null;
  return !!r && typeof r.label === "string" && typeof r.id === "string" && Array.isArray(r.center) && r.center.length === 2 && r.center.every(Number.isFinite) && r.center[0] > -3.95 && r.center[0] < -3.45 && r.center[1] > 40.2 && r.center[1] < 40.75;
}
export const savedPlaces = (key: string) => {
  const list = readStored<unknown>(key, []);
  return Array.isArray(list) ? list.filter(validDestination).slice(0, 6) : [];
};
