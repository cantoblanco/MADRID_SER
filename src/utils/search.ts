import Fuse from "fuse.js";
import { loadData, type StreetEntry } from "./dataLoader";

export type SearchResult = {
  id: string;
  label: string;
  sublabel: string;
  type: "street" | "place";
  center: [number, number];
  bbox?: [[number, number], [number, number]];
  streetRaw?: string;
};

let fusePromise: Promise<Fuse<StreetEntry>> | null = null;

function getStreetFuse(): Promise<Fuse<StreetEntry>> {
  if (!fusePromise) {
    fusePromise = loadData().then(
      ({ streets }) =>
        new Fuse(streets, {
          keys: [
            { name: "streetDisplay", weight: 0.7 },
            { name: "street", weight: 0.3 },
          ],
          includeScore: true,
          threshold: 0.35,
        }),
    );
  }
  return fusePromise;
}

export async function searchLocal(query: string): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const fuse = await getStreetFuse();
  const results = fuse.search(query, { limit: 6 });

  return results.map((r, i) => ({
    id: `local-${i}`,
    label: r.item.streetDisplay,
    sublabel: `${r.item.distrito} · ${r.item.barrio} · ${r.item.spaces} plazas`,
    type: "street" as const,
    center: r.item.center,
    bbox: r.item.bbox,
    streetRaw: r.item.street,
  }));
}

export async function searchPhoton(query: string): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", `${query} Madrid`);
  url.searchParams.set("lang", "es");
  url.searchParams.set("lat", "40.4168");
  url.searchParams.set("lon", "-3.7038");
  url.searchParams.set("limit", "5");

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return [];
    const data = await res.json();
    return (data.features || []).map((f: any, i: number) => {
      const p = f.properties || {};
      const parts: string[] = [];
      if (p.street) parts.push(p.street);
      if (p.postcode) parts.push(p.postcode);
      if (p.city) parts.push(p.city);

      return {
        id: `photon-${i}`,
        label: p.name || p.street || query,
        sublabel: parts.join(" · ") || "Madrid",
        type: "place" as const,
        center: f.geometry.coordinates as [number, number],
      };
    });
  } catch {
    return [];
  }
}

export async function combinedSearch(query: string): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const [local, remote] = await Promise.all([
    searchLocal(query),
    searchPhoton(query),
  ]);
  const seen = new Set<string>();
  const combined: SearchResult[] = [];

  for (const r of local) {
    const key = r.label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(r);
    }
  }
  for (const r of remote) {
    const key = r.label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(r);
    }
  }
  return combined.slice(0, 8);
}
