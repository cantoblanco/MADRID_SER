import { loadData, type LoadedData } from "./dataLoader";
import { haversineMeters } from "./geo";
import { optimizeOpenPaths } from "./optimizer";

export type CruiseStop = {
  id: string; streetDisplay: string; distrito: string; barrio: string;
  zones: ("blue" | "green" | "other")[]; totalSpaces: number;
  centroid: [number, number]; distanceM: number;
};
export type CruiseInstruction = { location: [number, number]; type: string; modifier?: string; exit?: number; name: string; leg: number; meters: number; };
export type CruiseResult = {
  instructions?: CruiseInstruction[]; origin?: [number, number]; requestedStops?: number;
  repetitionRatio?: number; budgetExceeded?: boolean; sufficient?: boolean;
  stops: CruiseStop[]; routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null;
  drivingDurationSeconds?: number; drivingDistanceKm: number | null; drivingTimeMins: number | null;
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
  origin?: [number, number] | null; heading?: number | null; filters: ParkingFilters; skipped?: string[]; budgetMinutes?: number; stopCount?: number; excludeNear?: [number, number] | null; signal?: AbortSignal;
}): Promise<CruiseResult> {
  const count = Math.max(5, Math.min(8, Math.round(options.stopCount || 6)));
  const available = collectCandidates(await loadData(), destination, radiusMinutes === 5 ? 400 : 800, options.filters, options.skipped);
  // Keep a geographically diverse pool, preserving real points and zone filters.
  const departure = options.origin || options.excludeNear;
  const ahead = departure ? available.filter((s) => haversineMeters(departure, s.centroid) >= 60) : available;
  const candidates = ahead.filter((s, i, all) => !all.slice(0, i).some((a) => haversineMeters(a.centroid, s.centroid) < 45)).slice(0, 14);
  const base: CruiseResult = { stops: candidates.slice(0, count), requestedStops: count, sufficient: candidates.length >= count,
    routeGeoJson: null, drivingDistanceKm: null, drivingTimeMins: null, optimized: false };
  if (!candidates.length) return { ...base, message: "No quedan candidatos con estos filtros. Amplía a 800 m o cambia de zona; puedes buscar un parking de pago." };
  if (!options.origin) return { ...base, message: candidates.length >= count ? "Vista previa de crucero. Activa tu ubicación para ordenar todos los puntos desde tu posición actual." : "No hay suficientes puntos en este radio. Amplía a 800 m o cambia los filtros; no añadimos puntos ficticios." };
  try {
    const coords = [options.origin, ...candidates.map((s) => s.centroid)];
    const bearing = options.heading != null && Number.isFinite(options.heading) ? `&bearings=${Math.round(options.heading)},65${";".repeat(candidates.length)}` : "";
    const matrix = await osrm(`table/v1/driving/${coords.map((c) => c.join(",")).join(";")}?annotations=duration${bearing}`, options.signal);
    const source = matrix.sources?.[0]?.location;
    if (source && haversineMeters(source, options.origin) > 100) return { ...base, sufficient: false, message: "La salida está lejos de una vía de conducción. Usa tu posición real en la calle o ajusta el punto de salida." };
    const valid = candidates.map((s, i) => ({ s, i })).filter(({ s, i }) => matrix.destinations?.[i + 1]?.location && haversineMeters(s.centroid, matrix.destinations[i + 1].location) <= 45 && matrix.durations[0]?.[i + 1] != null && haversineMeters(matrix.sources?.[0]?.location || options.origin!, matrix.destinations[i + 1].location) >= 40);
    const pool = valid.map((v) => v.s), indices = [0, ...valid.map((v) => v.i + 1)];
    const times = indices.map((i) => indices.map((j) => matrix.durations[i]?.[j] ?? null));
    if (pool.length < 5) return { ...base, stops: pool, sufficient: false, message: "Menos de cinco puntos verificables. Amplía el radio o cambia los filtros antes de iniciar el crucero." };
    const target = Math.min(count, pool.length);
    const rewards = pool.map((s) => Math.min(s.totalSpaces, 20) * 0.8);
    const endpointCosts = pool.map((s) => s.distanceM * 0.18);
    const budget = (options.budgetMinutes ?? 12) * 60;
    let paths = optimizeOpenPaths(times, rewards, endpointCosts, target, budget, 8);
    let budgetExceeded = false;
    if (!paths.length) { paths = optimizeOpenPaths(times, rewards, endpointCosts, target, Infinity, 8); budgetExceeded = true; }
    if (!paths.length) return { ...base, sufficient: false, message: "No existe un recorrido conectado con cinco puntos. Cambia la salida o amplía el radio." };
    const alternatives: { route: any; stops: CruiseStop[]; repetition: number; score: number }[] = [];
    // Four real-road validations maximum; choose complete sequences rather than dropping below five.
    const seen = new Set<string>(); let attempts = 0;
    for (const path of paths) {
      if (attempts >= 4) break;
      const stops = path.order.map((i) => pool[i]), key = path.order.join(","); if (seen.has(key)) continue; seen.add(key); attempts++;
      const routeCoords = [options.origin, ...stops.map((s) => s.centroid)];
      const b = options.heading != null && Number.isFinite(options.heading) ? `&bearings=${Math.round(options.heading)},65${";".repeat(stops.length)}` : "";
      try {
        const result = await osrm(`route/v1/driving/${routeCoords.map((c) => c.join(",")).join(";")}?overview=full&geometries=geojson&steps=true&continue_straight=true&radiuses=${routeCoords.map((_, i) => i ? "45" : "100").join(";")}${b}`, options.signal);
        const route = result.routes?.[0];
        if (!route?.geometry || result.waypoints?.some((wp: any, i: number) => i > 0 && haversineMeters(wp.location, stops[i - 1].centroid) > 45)) continue;
        const repetition = repeatedRoadRatio(route.geometry.coordinates);
        const over = Math.max(0, route.duration + (stops.length - 1) * 25 - budget);
        alternatives.push({ route, stops, repetition, score: route.duration + repetition * 900 + over * 3 + endpointCosts[path.order.at(-1)!] - path.order.reduce((sum, i) => sum + rewards[i], 0) });
      } catch (e) { if (options.signal?.aborted) throw e; }
    }
    alternatives.sort((a, b) => a.score - b.score);
    const best = alternatives[0]; if (!best) throw new Error("route unavailable");
    const { route, stops, repetition } = best;
    budgetExceeded ||= route.duration + (stops.length - 1) * 25 > budget;
    const instructions: CruiseInstruction[] = (route.legs || []).flatMap((leg: any, legIndex: number) => (leg.steps || []).map((step: any) => ({ location: step.maneuver.location, type: step.maneuver.type, modifier: step.maneuver.modifier, exit: step.maneuver.exit, name: step.name || "", leg: legIndex, meters: step.distance })));
    return { ...base, stops, sufficient: stops.length >= count, requestedStops: count, origin: options.origin, instructions, repetitionRatio: repetition, budgetExceeded,
      routeGeoJson: { type: "Feature", properties: {}, geometry: route.geometry }, drivingDistanceKm: Math.round(route.distance / 100) / 10,
      drivingDurationSeconds: route.duration, drivingTimeMins: Math.max(1, Math.round(route.duration / 60)), optimized: true,
      message: budgetExceeded ? "El recorrido completo supera tu presupuesto. Conservamos los cinco o más puntos: amplía el tiempo antes de iniciar." : "Crucero continuo de cinco o más puntos, ordenado por coste real de conducción y repetición de vías. Sin tráfico ni plazas libres en tiempo real." };
  } catch (e) {
    if (options.signal?.aborted) throw e;
    return { ...base, message: "No se pudo verificar una ruta de conducción. Estos son candidatos cercanos, no una ruta calculada. Puedes navegar a uno o volver a intentarlo." };
  }
}
export function buildGoogleMapsUrl(stops: CruiseStop[], origin?: [number, number] | null): string {
  if (!stops.length) return "https://www.google.com/maps";
  const p = new URLSearchParams({ api: "1", destination: `${stops[stops.length - 1].centroid[1].toFixed(6)},${stops[stops.length - 1].centroid[0].toFixed(6)}`, travelmode: "driving", dir_action: "navigate" });
  if (stops.length > 1) p.set("waypoints", stops.slice(0, -1).map((s) => `${s.centroid[1].toFixed(6)},${s.centroid[0].toFixed(6)}`).join("|"));
  if (origin) p.set("origin", `${origin[1]},${origin[0]}`);
  return `https://www.google.com/maps/dir/?${p}`;
}
export function buildWazeUrl(stops: CruiseStop[]): string {
  return stops.length ? `https://waze.com/ul?ll=${stops[0].centroid[1]},${stops[0].centroid[0]}&navigate=yes` : "https://waze.com/ul";
}
