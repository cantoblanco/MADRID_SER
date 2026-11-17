import Fuse from "fuse.js";
import { loadData } from "./dataLoader";

export type SearchResult = {
  id: string; label: string; sublabel: string; type: "street" | "place";
  center: [number, number]; bbox?: [[number, number], [number, number]];
  streetRaw?: string; precision?: "address" | "street" | "place" | "coordinate";
};
export const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\bc\s*\//g, "calle ").replace(/\bav(?:da)?\.?\b/g, "avenida")
  .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const streetQuery = (s: string) => normalize(s).replace(/\b(madrid|espana|spain|calle|de|del|la|las|los|el)\b/g, " ").replace(/\s+/g, " ").trim();
let index: Promise<{ streets: Fuse<any>; addresses: Fuse<any> }> | null = null;
async function getIndex() {
  if (!index) index = loadData().then((data) => ({
    streets: new Fuse(data.streets.map((s) => ({ ...s, key: streetQuery(s.streetDisplay) })), { keys: ["key"], threshold: 0.28, ignoreLocation: true }),
    addresses: new Fuse(data.addresses.map((s) => ({ ...s, key: streetQuery(s.streetDisplay) })), { keys: ["key"], threshold: 0.22, ignoreLocation: true }),
  })).catch((e) => { index = null; throw e; });
  return index;
}
export function coordinateSearch(query: string): SearchResult[] {
  const match = query.trim().match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
  if (!match) return [];
  const lat = Number(match[1]), lng = Number(match[2]);
  if (lat < 40.2 || lat > 40.75 || lng < -3.95 || lng > -3.45) return [];
  return [{ id: `coord-${lat}-${lng}`, label: `${lat}, ${lng}`, sublabel: "Coordenadas · destino manual", type: "place", precision: "coordinate", center: [lng, lat] }];
}
export async function searchLocal(query: string): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const coords = coordinateSearch(query); if (coords.length) return coords;
  const data = await getIndex();
  const q = streetQuery(query), house = q.match(/\b(\d{1,4}[a-z]?)\b/)?.[1];
  const street = q.replace(/\b\d{1,5}[a-z]?\b/g, "").trim();
  if (!street) return [];
  const results: SearchResult[] = [];
  if (house) {
    const matches = data.addresses.search(street, { limit: 300 });
    for (const { item } of matches) {
      if (normalize(item.houseNumber) !== house) continue;
      results.push({ id: `address-${item.center.join(",")}`, label: `${item.streetDisplay}, ${item.houseNumber}`, sublabel: `${item.barrio} · Madrid · Dirección en datos SER (punto aproximado)`, type: "place", precision: "address", center: item.center });
    }
  }
  for (const { item } of data.streets.search(street, { limit: 5 })) {
    results.push({ id: `street-${item.street}-${item.distrito}`, label: item.streetDisplay, sublabel: `${item.barrio} · Madrid · Calle completa${house ? " (no confirma el portal)" : ""}`, type: "street", precision: "street", center: item.center, bbox: item.bbox, streetRaw: item.street });
  }
  return dedupeResults(results).slice(0, 7);
}
export async function searchPhoton(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  if (!query.trim() || coordinateSearch(query).length) return [];
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({ q: /\bmadrid\b/i.test(query) ? query : `${query} Madrid`, lat: "40.4168", lon: "-3.7038", bbox: "-3.89,40.31,-3.51,40.65", limit: "6" }).toString();
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Búsqueda de lugares no disponible (${res.status}). Puedes buscar calles SER o elegir un punto en el mapa.`);
  const data = await res.json();
  return (data.features || []).filter((f: any) => {
    const [lng, lat] = f.geometry?.coordinates || [];
    return Number.isFinite(lng) && Number.isFinite(lat) && lng >= -3.89 && lng <= -3.51 && lat >= 40.31 && lat <= 40.65;
  }).map((f: any): SearchResult => {
    const p = f.properties || {}, address = [p.street, p.housenumber].filter(Boolean).join(", ");
    return { id: `photon-${p.osm_type}-${p.osm_id}-${f.geometry.coordinates.join(",")}`, label: p.name || address || query,
      sublabel: [p.name ? address : null, p.postcode, p.city || "Madrid", p.housenumber ? "Portal aproximado" : "Lugar / calle: revisa el punto"].filter(Boolean).join(" · "),
      type: "place", precision: p.housenumber ? "address" : "place", center: f.geometry.coordinates };
  });
}
export function dedupeResults(results: SearchResult[]) {
  const seen = new Set<string>();
  return results.filter((r) => {
    const key = `${normalize(r.label)}|${r.center.map((n) => n.toFixed(4)).join(",")}`;
    if (seen.has(key)) return false; seen.add(key); return true;
  });
}
export function mergeResults(local: SearchResult[], remote: SearchResult[]) {
  return dedupeResults([...local.filter((r) => r.precision !== "street"), ...remote, ...local.filter((r) => r.precision === "street")]).slice(0, 10);
}
