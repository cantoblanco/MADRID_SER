export function haversineMeters(
  a: [number, number],
  b: [number, number],
): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLon = (b[0] - a[0]) * toRad;
  const lat1 = a[1] * toRad;
  const lat2 = b[1] * toRad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function makeCirclePolygon(
  center: [number, number],
  radiusMeters: number,
  steps = 64,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const lat = (center[1] * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (2 * Math.PI * i) / steps;
    const dx = (radiusMeters * Math.cos(angle)) / (111320 * Math.cos(lat));
    const dy = (radiusMeters * Math.sin(angle)) / 111320;
    coords.push([center[0] + dx, center[1] + dy]);
  }
  const minLng = Math.min(...coords.map((c) => c[0]));
  const minLat = Math.min(...coords.map((c) => c[1]));
  const maxLng = Math.max(...coords.map((c) => c[0]));
  const maxLat = Math.max(...coords.map((c) => c[1]));
  return {
    type: "Feature",
    properties: {},
    bbox: [minLng, minLat, maxLng, maxLat],
    geometry: { type: "Polygon", coordinates: [coords] },
  };
}

export function pointInPolygon(
  pt: [number, number],
  polygon: [number, number][],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0],
      yi = polygon[i][1];
    const xj = polygon[j][0],
      yj = polygon[j][1];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
