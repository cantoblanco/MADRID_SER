import { loadData } from "./dataLoader";
import { haversineMeters } from "./geo";

export type CruiseStop = {
  streetDisplay: string;
  distrito: string;
  barrio: string;
  zones: ("blue" | "green" | "other")[];
  totalSpaces: number;
  centroid: [number, number];
  distanceM: number;
};

export type CruiseResult = {
  stops: CruiseStop[];
  routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null;
  drivingDistanceKm: number;
  drivingTimeMins: number;
  optimized: boolean;
};

/**
 * Generate an optimized driving cruise route through parking streets
 * within the walking radius, using OSRM for real road-network routing.
 *
 * Strategy:
 *  1. Collect all streets within radius
 *  2. Pick top 10 by parking capacity
 *  3. Send to OSRM /trip (roundtrip=false, start=nearest, end=farthest)
 *     → driver checks closest spots first; if full, continues outward
 *  4. OSRM returns optimal driving order considering one-way streets etc.
 *  5. Fallback to distance-based sort if OSRM unavailable
 */
export async function generateCruiseRoute(
  pinPos: [number, number],
  radiusMinutes: 5 | 10,
): Promise<CruiseResult> {
  const data = await loadData();
  const radiusM = radiusMinutes === 5 ? 400 : 800;

  const streetGroups = new Map<
    string,
    {
      streetDisplay: string;
      distrito: string;
      barrio: string;
      zones: Set<"blue" | "green" | "other">;
      totalSpaces: number;
      coords: [number, number][];
    }
  >();

  for (const f of data.serPoints) {
    const c = f.geometry.coordinates as [number, number];
    if (haversineMeters(pinPos, c) > radiusM) continue;
    const p = f.properties;
    const key = `${p.street}|${p.distrito}`;
    const g = streetGroups.get(key);
    if (g) {
      g.coords.push(c);
      g.totalSpaces += p.spaces;
      g.zones.add(p.zone);
    } else {
      streetGroups.set(key, {
        streetDisplay: p.streetDisplay,
        distrito: p.distrito,
        barrio: p.barrio,
        zones: new Set([p.zone]),
        totalSpaces: p.spaces,
        coords: [c],
      });
    }
  }

  let candidates: CruiseStop[] = [];
  for (const g of streetGroups.values()) {
    const centroid: [number, number] = [
      g.coords.reduce((s, c) => s + c[0], 0) / g.coords.length,
      g.coords.reduce((s, c) => s + c[1], 0) / g.coords.length,
    ];
    candidates.push({
      streetDisplay: g.streetDisplay,
      distrito: g.distrito,
      barrio: g.barrio,
      zones: Array.from(g.zones),
      totalSpaces: g.totalSpaces,
      centroid,
      distanceM: Math.round(haversineMeters(pinPos, centroid)),
    });
  }

  if (candidates.length === 0) {
    return empty();
  }

  candidates.sort((a, b) => b.totalSpaces - a.totalSpaces);
  const selected = candidates.slice(0, 10);

  if (selected.length < 2) {
    return { stops: selected, routeGeoJson: null, drivingDistanceKm: 0, drivingTimeMins: 0, optimized: false };
  }

  // Arrange: nearest to pin first, farthest last.
  // The driver checks closest streets first (best parking = shortest walk),
  // then moves outward if those are full.
  selected.sort((a, b) => a.distanceM - b.distanceM);

  try {
    const coords = selected.map((s) => `${s.centroid[0]},${s.centroid[1]}`).join(";");
    const url =
      `https://router.project-osrm.org/trip/v1/driving/${coords}` +
      `?roundtrip=false&source=first&destination=last&geometries=geojson&overview=full`;

    const res = await fetch(url);
    const json = await res.json();

    if (
      json.code === "Ok" &&
      json.trips?.[0] &&
      json.waypoints?.length === selected.length
    ) {
      const trip = json.trips[0];

      const reordered: CruiseStop[] = new Array(selected.length);
      (json.waypoints as any[]).forEach((wp, inputIdx) => {
        reordered[wp.waypoint_index] = selected[inputIdx];
      });

      return {
        stops: reordered,
        routeGeoJson: {
          type: "Feature",
          properties: {},
          geometry: trip.geometry,
        },
        drivingDistanceKm: Math.round(trip.distance / 100) / 10,
        drivingTimeMins: Math.round(trip.duration / 60),
        optimized: true,
      };
    }
  } catch {
    // fall through
  }

  // Fallback: simple distance ordering
  selected.sort((a, b) => a.distanceM - b.distanceM);
  return {
    stops: selected,
    routeGeoJson: null,
    drivingDistanceKm: 0,
    drivingTimeMins: 0,
    optimized: false,
  };
}

function empty(): CruiseResult {
  return { stops: [], routeGeoJson: null, drivingDistanceKm: 0, drivingTimeMins: 0, optimized: false };
}

export function buildGoogleMapsUrl(stops: CruiseStop[]): string {
  const coords = stops.map(
    (s) => `${s.centroid[1].toFixed(6)},${s.centroid[0].toFixed(6)}`,
  );
  return `https://www.google.com/maps/dir/${coords.join("/")}`;
}

/**
 * Waze doesn't support multi-stop routes in URLs.
 * Best option: navigate to the first stop (nearest to destination).
 * After parking or giving up, the user can re-trigger for the next stop.
 * ll= sets the destination, navigate=yes starts navigation immediately.
 */
export function buildWazeUrl(stops: CruiseStop[]): string {
  if (stops.length === 0) return "https://waze.com/ul";
  const first = stops[0];
  return (
    `https://waze.com/ul?ll=${first.centroid[1].toFixed(6)},${first.centroid[0].toFixed(6)}` +
    `&navigate=yes`
  );
}
