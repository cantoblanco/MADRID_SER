import { loadData, type LoadedData } from "./dataLoader";
import { haversineMeters } from "./geo";

export type CruiseStop = {
  id: string; streetDisplay: string; distrito: string; barrio: string;
  zones: ("blue" | "green" | "other")[]; totalSpaces: number;
  centroid: [number, number]; distanceM: number;
};
export type CruiseResult = {
  stops: CruiseStop[]; routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null;
  drivingDistanceKm: number | null; drivingTimeMins: number | null;
  optimized: boolean; message?: string;
};
export type ParkingFilters = { blue: boolean; green: boolean; other: boolean };
export const candidateId = (street: string, c: number[]) => `${street}|${c.map((n) => n.toFixed(5)).join(",")}`;
// Preserve real address points rather than navigating to a whole-street centroid.
export function collectCandidates(data: LoadedData, destination: [number, number], radiusM: number, filters: ParkingFilters, skipped: string[] = []): CruiseStop[] {
  const candidates = new Map<string, CruiseStop>();
  for (const f of data.serPoints) {
    const p = f.properties, c = f.geometry.coordinates as [number, number];
    if (!filters[p.zone] || p.spaces <= 0 || haversineMeters(destination, c) > radiusM) continue;
    const id = candidateId(p.street, c);
    if (skipped.includes(id)) continue;
    const existing = candidates.get(id);
    if (existing) { existing.totalSpaces += p.spaces; if (!existing.zones.includes(p.zone)) existing.zones.push(p.zone); }
    else candidates.set(id, { id, streetDisplay: `${p.streetDisplay}${p.houseNumber ? `, ${p.houseNumber}` : ""}`, distrito: p.distrito, barrio: p.barrio, zones: [p.zone], totalSpaces: p.spaces, centroid: c, distanceM: Math.round(haversineMeters(destination, c)) });
  }
  // Very close address points on the same street are one search area. Skip a ~70m area after "no space".
  const seenAreas: CruiseStop[] = [];
  const skippedPoints = data.serPoints.filter((f) => skipped.includes(candidateId(f.properties.street, f.geometry.coordinates)));
  for (const stop of [...candidates.values()].sort((a, b) => a.distanceM - b.distanceM || b.totalSpaces - a.totalSpaces)) {
    const street = stop.id.split("|")[0];
    if (skippedPoints.some((f) => f.properties.street === street && haversineMeters(stop.centroid, f.geometry.coordinates as [number, number]) < 90)) continue;
    if (seenAreas.some((s) => s.id.split("|")[0] === street && haversineMeters(s.centroid, stop.centroid) < 90)) continue;
    seenAreas.push(stop);
  }
  return seenAreas;
}
async function osrm(path: string, signal?: AbortSignal) {
  const response = await fetch(`https://router.project-osrm.org/${path}`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("routing unavailable");
  const data = await response.json();
  if (data.code !== "Ok") throw new Error(data.code);
  return data;
}
export function repeatedRoadRatio(coordinates: number[][]): number {
  const seen = new Set<string>(); let repeated = 0, total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1], b = coordinates[i];
    const distance = haversineMeters(a as [number, number], b as [number, number]);
    const key = [a.map((n) => n.toFixed(5)).join(","), b.map((n) => n.toFixed(5)).join(",")].sort().join("|");
    total += distance; if (seen.has(key)) repeated += distance; seen.add(key);
  }
  return total ? repeated / total : 0;
}
export async function generateCruiseRoute(destination: [number, number], radiusMinutes: 5 | 10, options: {
  origin?: [number, number] | null; heading?: number | null; filters: ParkingFilters; skipped?: string[]; budgetMinutes?: number; signal?: AbortSignal;
}): Promise<CruiseResult> {
  const candidates = collectCandidates(await loadData(), destination, radiusMinutes === 5 ? 400 : 800, options.filters, options.skipped).slice(0, 16);
  const base: CruiseResult = { stops: candidates.slice(0, 3), routeGeoJson: null, drivingDistanceKm: null, drivingTimeMins: null, optimized: false };
  if (!candidates.length) return { ...base, message: "No quedan candidatos con estos filtros. Amplía a 800 m o cambia de zona; puedes buscar un parking de pago." };
  if (!options.origin) return { ...base, message: "Vista previa cerca del destino. Para calcular la conducción, usa tu ubicación o un punto de salida manual." };
  try {
    const coords = [options.origin, ...candidates.map((c) => c.centroid)];
    const coordText = coords.map((c) => c.join(",")).join(";");
    const matrix = await osrm(`table/v1/driving/${coordText}?annotations=duration`, options.signal);
    const order: number[] = [];
    let current = 0, elapsed = 0;
    const budget = (options.budgetMinutes ?? 8) * 60;
    for (let i = 0; i < 3; i++) {
      const ranked = candidates.map((candidate, idx) => {
        const time: number | null = matrix.durations[current]?.[idx + 1] ?? null;
        const snap = matrix.destinations?.[idx + 1];
        const distance = snap?.location ? haversineMeters(candidate.centroid, snap.location) : Infinity;
        return { idx, time, score: (time ?? Infinity) + candidate.distanceM * 0.12 - Math.min(candidate.totalSpaces, 20) * 0.6, distance };
      }).filter((r) => r.time !== null && Number.isFinite(r.time) && r.distance <= 45 && !order.includes(r.idx) &&
        !order.some((j) => haversineMeters(candidates[j].centroid, candidates[r.idx].centroid) < 75))
        .sort((a, b) => a.score - b.score);
      const next = ranked.find((r) => elapsed + r.time! + i * 40 <= budget);
      if (!next) break;
      elapsed += next.time!; order.push(next.idx); current = next.idx + 1;
    }
    if (!order.length) return { ...base, message: "Ningún punto verificable está dentro del presupuesto de conducción. Acércate a la zona, amplía el presupuesto o elige otro destino." };
    let stops = order.map((i) => candidates[i]);
    let routeCoords = [options.origin, ...stops.map((s) => s.centroid)];
    const getRoute = async () => {
      routeCoords = [options.origin!, ...stops.map((s) => s.centroid)];
      const bearing = options.heading != null && Number.isFinite(options.heading) ? `&bearings=${Math.round(options.heading)},65${";".repeat(stops.length)}` : "";
      const path = `route/v1/driving/${routeCoords.map((c) => c.join(",")).join(";")}?overview=full&geometries=geojson&continue_straight=true&radiuses=${routeCoords.map((_, i) => i ? "45" : "100").join(";")}${bearing}`;
      const response = await osrm(path, options.signal), route = response.routes?.[0];
      if (!route || !route.geometry) throw new Error("route unavailable");
      if (response.waypoints?.some((wp: any, i: number) => i > 0 && haversineMeters(wp.location, stops[i - 1].centroid) > 45)) throw new Error("snap too far");
      return route;
    };
    let route = await getRoute();
    // Prefer fewer useful stops over a longer circuit that substantially retraces roads.
    while (stops.length > 1 && (repeatedRoadRatio(route.geometry.coordinates) > 0.18 || route.duration + (stops.length - 1) * 40 > budget)) {
      stops = stops.slice(0, -1); route = await getRoute();
    }
    if (route.duration > budget) return { ...base, message: "La conducción supera tu presupuesto. Acércate a la zona o indica otro punto de salida." };
    return { stops, routeGeoJson: { type: "Feature", properties: {}, geometry: route.geometry }, drivingDistanceKm: Math.round(route.distance / 100) / 10,
      drivingTimeMins: Math.max(1, Math.round(route.duration / 60)), optimized: true,
      message: "Recorrido corto orientativo, sin tráfico en tiempo real. Revisa señales y acceso; el navegador externo recalcula su propia ruta." };
  } catch (e) {
    if (options.signal?.aborted) throw e;
    return { ...base, message: "No se pudo verificar una ruta de conducción. Estos son candidatos cercanos, no una ruta calculada. Puedes navegar a uno o volver a intentarlo." };
  }
}
export function buildGoogleMapsUrl(stops: CruiseStop[], origin?: [number, number] | null): string {
  if (!stops.length) return "https://www.google.com/maps";
  const p = new URLSearchParams({ api: "1", destination: `${stops[0].centroid[1]},${stops[0].centroid[0]}`, travelmode: "driving", dir_action: "navigate" });
  if (origin) p.set("origin", `${origin[1]},${origin[0]}`);
  return `https://www.google.com/maps/dir/?${p}`;
}
export function buildWazeUrl(stops: CruiseStop[]): string {
  return stops.length ? `https://waze.com/ul?ll=${stops[0].centroid[1]},${stops[0].centroid[0]}&navigate=yes` : "https://waze.com/ul";
}
