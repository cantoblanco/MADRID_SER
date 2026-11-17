import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
const fixtures = vi.hoisted(() => ({ data: null as any }));
vi.mock("../src/utils/dataLoader", () => ({ loadData: async () => fixtures.data }));
import { searchLocal, searchPhoton, coordinateSearch, normalize, mergeResults, type SearchResult } from "../src/utils/search";
import { collectCandidates, generateCruiseRoute, repeatedRoadRatio, buildGoogleMapsUrl, buildWazeUrl } from "../src/utils/cruise";
const center: [number, number] = [-3.7038, 40.4168];
const point = (street: string, zone: string, coord: number[], spaces = 8) => ({ geometry: { type: "Point", coordinates: coord }, properties: { street, streetDisplay: street, houseNumber: "10", distrito: "Centro", barrio: "Sol", zone, spaces } });
const filters = { blue: true, green: false, other: false };
beforeEach(() => { vi.unstubAllGlobals(); fixtures.data = { serPoints: [point("Alcalá", "blue", center), point("Mayor", "green", [-3.7048, 40.4168]), point("Prado", "blue", [-3.702, 40.4178])], addresses: [], streets: [] }; });
describe("Parking selection and navigation", () => {
  it("filters candidate data, not just display", () => { expect(collectCandidates(fixtures.data, center, 400, filters).every((s) => !s.zones.includes("green"))).toBe(true); });
  it("uses actual address coordinates instead of a whole street average", () => { const c = collectCandidates(fixtures.data, center, 400, filters); expect(c[0].centroid).toEqual(center); expect(c[0].streetDisplay).toContain("10"); });
  it("skips an already checked point and adjacent points on that street", () => {
    fixtures.data.serPoints.push(point("Alcalá", "blue", [-3.7037, 40.4168]));
    const first = collectCandidates(fixtures.data, center, 400, filters)[0];
    expect(collectCandidates(fixtures.data, center, 400, filters, [first.id]).some((s) => s.streetDisplay.startsWith("Alcalá"))).toBe(false);
  });
  it("does not label planning-only previews as a driving route", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const result = await generateCruiseRoute(center, 5, { filters });
    expect(result.optimized).toBe(false); expect(result.drivingTimeMins).toBeNull(); expect(result.stops.length).toBeLessThanOrEqual(6); expect(fetcher).not.toHaveBeenCalled();
  });
  it("exports every destination in order with explicit actual origin", () => {
    const c = collectCandidates(fixtures.data, center, 400, filters);
    const u = new URL(buildGoogleMapsUrl(c, [-3.71, 40.42]));
    expect(u.searchParams.get("api")).toBe("1"); expect(u.searchParams.get("destination")).toBe("40.417800,-3.702000"); expect(u.searchParams.get("origin")).toBe("40.42,-3.71"); expect(u.searchParams.get("waypoints")).toBe("40.416800,-3.703800");
    expect(buildWazeUrl(c)).toContain("40.4168,-3.7038");
  });
  it("keeps unknown driving time on service failure rather than claiming zero", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const r = await generateCruiseRoute(center, 5, { filters, origin: [-3.71, 40.42] }); expect(r.drivingTimeMins).toBeNull(); expect(r.optimized).toBe(false); expect(r.message).toContain("No se pudo");
  });
  it("takes actual GPS origin into road network routing", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("/table/")) return { ok: true, json: async () => ({ code: "Ok", durations: [[0, 30, 60], [30, 0, 45], [60, 45, 0]], destinations: [{ location: [-3.71, 40.42] }, { location: center }, { location: [-3.702, 40.4178] }] }) };
      return { ok: true, json: async () => ({ code: "Ok", routes: [{ duration: 75, distance: 700, geometry: { type: "LineString", coordinates: [[-3.71, 40.42], center, [-3.702, 40.4178]] } }], waypoints: [{ location: [-3.71, 40.42] }, { location: center }, { location: [-3.702, 40.4178] }] }) };
    }));
    const r = await generateCruiseRoute(center, 5, { filters, origin: [-3.71, 40.42] });
    expect(r.optimized).toBe(false); expect(r.stops.length).toBeLessThan(5); expect(calls[0]).toContain("-3.71,40.42;"); expect(calls.some((c) => c.includes("/trip/"))).toBe(false);
  });
  it("detects retraced road edges in either direction", () => { expect(repeatedRoadRatio([[0, 0], [0.001, 0], [0, 0]])).toBeCloseTo(0.5); });
  it("does not claim a route for points snapped too far from parking", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ code: "Ok", durations: [[0, 20, 40]], destinations: [{ location: center }, { location: [0, 0] }, { location: [0, 0] }] }) })));
    const r = await generateCruiseRoute(center, 5, { filters, origin: center }); expect(r.optimized).toBe(false); expect(r.routeGeoJson).toBeNull();
  });
});
describe("Search resilience", () => {
  it("normalizes accents and Spanish abbreviations", () => { expect(normalize("C/ Alcalá")).toBe("calle alcala"); });
  it("supports coordinates only within Madrid area", () => { expect(coordinateSearch("40.4168, -3.7038")[0].center).toEqual(center); expect(coordinateSearch("51.5, -0.1")).toEqual([]); });
  it("does not send unsupported lang and propagates a 400 failure", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 400 }); vi.stubGlobal("fetch", fetcher);
    await expect(searchPhoton("Prado")).rejects.toThrow("400"); expect(new URL(fetcher.mock.calls[0][0]).searchParams.has("lang")).toBe(false);
  });
  it("displays door numbers, and rejects remote results outside Madrid", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [
      { properties: { street: "Calle de Alcalá", housenumber: "50", osm_id: 1 }, geometry: { coordinates: center } },
      { properties: { name: "Paris" }, geometry: { coordinates: [2.3, 48.8] } },
    ] }) }));
    const r = await searchPhoton("Alcala 50"); expect(r).toHaveLength(1); expect(r[0].label).toContain("50");
  });
  it("does not hide exact addresses behind street-wide matches", () => {
    const street: SearchResult = { id: "s", label: "Alcalá", sublabel: "", type: "street", precision: "street", center };
    const address: SearchResult = { ...street, id: "a", label: "Alcalá 50", precision: "address", type: "place" };
    expect(mergeResults([street], [address])[0].id).toBe("a");
  });
});
