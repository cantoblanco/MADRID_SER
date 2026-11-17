import Papa from "papaparse";
import proj4 from "proj4";

import callesCsvUrl from "../data/218228-1-ser-calles-csv.csv?url";
import metersCsvUrl from "../data/300481-1-ser-parquimetros-csv.csv?url";

proj4.defs(
  "EPSG:25830",
  "+proj=utm +zone=30 +ellps=GRS80 +units=m +no_defs +type=crs",
);
const toWgs84 = proj4("EPSG:25830", "EPSG:4326");

/* ---------- types ---------- */

export type SerPointProperties = {
  groupId: number;
  street: string;
  streetDisplay: string;
  zone: "blue" | "green" | "other";
  spaces: number;
  houseNumber: string;
  totalSpaces: number;
  distrito: string;
  barrio: string;
};

export type SerPointFeature = GeoJSON.Feature<GeoJSON.Point, SerPointProperties>;

export type MeterFeature = GeoJSON.Feature<
  GeoJSON.Point,
  { id: string; street: string; streetDisplay: string }
>;

export type StreetEntry = {
  street: string;
  streetDisplay: string;
  distrito: string;
  barrio: string;
  zone: "blue" | "green" | "other";
  spaces: number;
  center: [number, number];
  bbox: [[number, number], [number, number]];
};

export type LoadedData = {
  serPoints: SerPointFeature[];
  meters: MeterFeature[];
  streets: StreetEntry[];
  addresses: { streetDisplay: string; houseNumber: string; center: [number, number]; distrito: string; barrio: string }[];
  serGeoJson: GeoJSON.FeatureCollection;
  metersGeoJson: GeoJSON.FeatureCollection;
};

/* ---------- helpers ---------- */

function formatStreetName(raw: string): string {
  const parts = raw.split(",").map((s) => s.trim());
  let assembled: string;
  if (parts.length >= 3) {
    assembled = `${parts[1]} ${parts[2]} ${parts[0]}`;
  } else if (parts.length === 2) {
    assembled = `${parts[1]} ${parts[0]}`;
  } else {
    assembled = parts[0] || raw;
  }
  return toTitleCase(assembled);
}

const SMALL_WORDS = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "o"]);

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => {
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

function parseZone(colorField: string): "blue" | "green" | "other" {
  const lower = (colorField || "").toLowerCase();
  if (lower.includes("verde")) return "green";
  if (lower.includes("azul")) return "blue";
  return "other";
}

async function fetchCsv(url: string): Promise<any[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("No se pudieron cargar los datos SER.");
  const bytes = await res.arrayBuffer();
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder("windows-1252").decode(bytes); }
  const parsed = Papa.parse(text, {
    header: true,
    delimiter: ";",
    dynamicTyping: true,
    skipEmptyLines: true,
  });
  return parsed.data as any[];
}

/* ---------- main loader ---------- */

let cached: Promise<LoadedData> | null = null;

export function loadData(): Promise<LoadedData> {
  if (!cached) cached = doLoad();
  return cached.catch((error) => { cached = null; throw error; });
}

async function doLoad(): Promise<LoadedData> {
  const [callesRows, metersRows] = await Promise.all([
    fetchCsv(callesCsvUrl),
    fetchCsv(metersCsvUrl),
  ]);

  /* --- Pass 1: group rows to compute totalSpaces per street segment --- */
  type RawPt = { coord: [number, number]; spaces: number; houseNumber: string };

  const groups = new Map<
    string,
    {
      street: string;
      streetDisplay: string;
      zone: "blue" | "green" | "other";
      distrito: string;
      barrio: string;
      pts: RawPt[];
    }
  >();

  for (const row of callesRows) {
    const x = Number(row.gis_x);
    const y = Number(row.gis_y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const street = String(row.calle || "").trim();
    if (!street) continue;

    const [lng, lat] = toWgs84.forward([x, y]) as [number, number];
    const zone = parseZone(String(row.color || ""));
    const distrito = String(row.distrito || "").trim();
    const barrio = String(row.barrio || "").trim();
    const spaces = Number(row.numero_plazas) || 0;

    const key = `${street}|${zone}|${distrito}|${barrio}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        street,
        streetDisplay: formatStreetName(street),
        zone,
        distrito: toTitleCase(distrito),
        barrio: toTitleCase(barrio),
        pts: [],
      };
      groups.set(key, g);
    }
    g.pts.push({ coord: [lng, lat], spaces, houseNumber: String(row.numero_finca ?? "").trim() });
  }

  /* --- Pass 2: emit one Point feature per address, with group-level totals --- */
  const serPoints: SerPointFeature[] = [];
  const streetMap = new Map<string, StreetEntry>();
  let groupId = 1;

  for (const g of groups.values()) {
    const totalSpaces = g.pts.reduce((s, p) => s + p.spaces, 0);
    const gid = groupId++;

    for (const pt of g.pts) {
      serPoints.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: pt.coord },
        properties: {
          groupId: gid,
          street: g.street,
          streetDisplay: g.streetDisplay,
          zone: g.zone,
          spaces: pt.spaces,
          houseNumber: pt.houseNumber,
          totalSpaces,
          distrito: g.distrito,
          barrio: g.barrio,
        },
      });
    }

    const sKey = `${g.streetDisplay}|${g.distrito}`;
    const allLngs = g.pts.map((p) => p.coord[0]);
    const allLats = g.pts.map((p) => p.coord[1]);
    const minLng = Math.min(...allLngs);
    const maxLng = Math.max(...allLngs);
    const minLat = Math.min(...allLats);
    const maxLat = Math.max(...allLats);
    const existing = streetMap.get(sKey);
    if (existing) {
      existing.spaces += totalSpaces;
      existing.bbox[0][0] = Math.min(existing.bbox[0][0], minLng);
      existing.bbox[0][1] = Math.min(existing.bbox[0][1], minLat);
      existing.bbox[1][0] = Math.max(existing.bbox[1][0], maxLng);
      existing.bbox[1][1] = Math.max(existing.bbox[1][1], maxLat);
      existing.center = [
        (existing.bbox[0][0] + existing.bbox[1][0]) / 2,
        (existing.bbox[0][1] + existing.bbox[1][1]) / 2,
      ];
    } else {
      streetMap.set(sKey, {
        street: g.street,
        streetDisplay: g.streetDisplay,
        distrito: g.distrito,
        barrio: g.barrio,
        zone: g.zone,
        spaces: totalSpaces,
        center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
        bbox: [[minLng, minLat], [maxLng, maxLat]],
      });
    }
  }

  const streets = Array.from(streetMap.values());

  /* --- Meters --- */
  const meters: MeterFeature[] = [];
  for (const row of metersRows) {
    if (row.fecha_de_baja) continue;
    const lng = Number(row.longitud);
    const lat = Number(row.latitud);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const street = String(row.calle || "").trim();
    meters.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: {
        id: String(row.matricula || ""),
        street,
        streetDisplay: formatStreetName(street),
      },
    });
  }

  const serGeoJson: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: serPoints as any[],
  };
  const metersGeoJson: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: meters as any[],
  };

  const addresses = serPoints.map((f) => ({ streetDisplay: f.properties.streetDisplay, houseNumber: f.properties.houseNumber, center: f.geometry.coordinates as [number, number], distrito: f.properties.distrito, barrio: f.properties.barrio }));
  return { serPoints, meters, streets, addresses, serGeoJson, metersGeoJson };
}
