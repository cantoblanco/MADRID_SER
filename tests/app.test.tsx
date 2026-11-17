import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
const f = vi.hoisted(() => ({ planner: vi.fn(), search: vi.fn(), coordinate: [-3.7038, 40.4168] as [number, number] }));
vi.mock("maplibre-gl", () => ({ default: { Map: class { constructor() { throw new Error("WebGL unavailable"); } } } }));
vi.mock("../src/utils/search", () => ({
  searchLocal: f.search, searchPhoton: async () => [], mergeResults: (a: unknown[]) => a,
}));
vi.mock("../src/utils/cruise", () => ({ generateCruiseRoute: f.planner, buildGoogleMapsUrl: () => "https://www.google.com/maps/dir/?api=1&destination=40.4168,-3.7038", buildWazeUrl: () => "https://waze.com/ul" }));
import App from "../src/App";
const d = { id: "dest", label: "Calle de Alcalá, 79", sublabel: "Madrid · portal aproximado", center: [-3.7038, 40.4168], type: "place", precision: "address" };
const stop = { id: "stop1", streetDisplay: "Calle Goya, 23", centro: f.coordinate, centroid: f.coordinate, distanceM: 120, zones: ["blue"], totalSpaces: 8 };
beforeEach(() => {
  localStorage.clear(); localStorage.setItem("ser-language", JSON.stringify("es")); vi.clearAllMocks();
  f.search.mockResolvedValue([d]);
  f.planner.mockImplementation(async (_d, _r, options) => ({ stops: options.skipped.includes("stop1") ? [] : [stop], optimized: false, routeGeoJson: null, drivingDistanceKm: null, drivingTimeMins: null, message: "Vista previa" }));
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: vi.fn((_success, failure) => failure({ code: 1 })) } });
});
afterEach(cleanup);
async function choose() { fireEvent.change(screen.getByRole("combobox", { name: "Buscar destino" }), { target: { value: "Alcala 79" } }); fireEvent.click(await screen.findByText(d.label)); await screen.findByText("Calle Goya, 23"); }
describe("User journeys with a failed WebGL map", () => {
  it("keeps search and list usable without a map or GPS", async () => {
    render(<App />); await choose();
    expect(screen.getByText(/El mapa 3D no está/)).toBeTruthy();
    expect(screen.getByText("Cerca de tu destino")).toBeTruthy(); expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(f.planner.mock.calls.at(-1)?.[0]).toEqual(f.coordinate);
    expect(f.planner.mock.calls.at(-1)?.[2].origin).toBeNull();
  });
  it("centers paid-parking fallback on destination coordinates, even for manual pins", async () => {
    render(<App />); await choose();
    const link = screen.getByRole("link", { name: /Plan B/ }) as HTMLAnchorElement;
    expect(new URL(link.href).searchParams.get("query")).toContain("40.4168, -3.7038");
  });
  it("keeps destination and functional manual-start values when switching to Chinese", async () => {
    render(<App/>); await choose(); fireEvent.click(screen.getByRole("button",{name:"切换语言 / Cambiar idioma"}));
    expect(screen.getByText(d.label)).toBeTruthy(); fireEvent.click(screen.getByText("巡航偏好与手动起点"));
    fireEvent.change(screen.getByRole("textbox",{name:"起点坐标"}),{target:{value:"40.424, -3.690"}});
    fireEvent.click(screen.getByRole("button",{name:"使用手动起点"}));
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[2].origin).toEqual([-3.69,40.424]));
    fireEvent.change(screen.getByRole("combobox",{name:"每次巡航经过点数"}),{target:{value:"5"}});
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[2].stopCount).toBe(5));
  });
  it("explains GPS denial without losing the chosen destination", async () => {
    render(<App />); await choose(); fireEvent.click(screen.getByRole("button", { name: "Buscar desde mi ubicación" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("Permite el GPS")); expect(screen.getByText(d.label)).toBeTruthy();
  });
  it("persists favorites and destination across remounts", async () => {
    const view = render(<App />); await choose(); fireEvent.click(screen.getByRole("button", { name: "Guardar favorito" }));
    view.unmount(); render(<App />); expect(screen.getByText("Destino · no es tu posición")).toBeTruthy(); expect(screen.getByRole("button", { name: "Quitar de favoritos" })).toBeTruthy();
  });
  it("marks checked streets skipped and reruns the planner", async () => {
    render(<App />); await choose(); fireEvent.click(screen.getByRole("button", { name: "Sin sitio · saltar" }));
    await waitFor(() => expect(f.planner.mock.calls.at(-1)?.[2].skipped).toEqual(["stop1"]));
    await waitFor(() => expect(screen.queryByText("Calle Goya, 23")).toBeNull());
  });
  it("saves the candidate, not a stale starting position, when parking GPS is denied", async () => {
    render(<App />); await choose(); fireEvent.click(screen.getByRole("button", { name: "He aparcado" }));
    expect(await screen.findByText("Coche guardado")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Ir andando al destino" }) as HTMLAnchorElement;
    expect(new URL(link.href).searchParams.get("travelmode")).toBe("walking");
    expect(JSON.parse(localStorage.getItem("ser-session-v2")!).parked).toEqual(f.coordinate);
  });
  it("invalidates the prior driving start when selecting a new destination", async () => {
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: vi.fn((success) => success({ coords: { longitude: -3.71, latitude: 40.42, accuracy: 10, heading: null } })) } });
    render(<App />); await choose(); fireEvent.click(screen.getByRole("button", { name: "Buscar desde mi ubicación" }));
    await waitFor(() => expect(f.planner.mock.calls.at(-1)?.[2].origin).toEqual([-3.71, 40.42]));
    f.search.mockResolvedValue([{ ...d, id: "dest2", label: "Goya 23", center: [-3.7, 40.42] }]);
    fireEvent.change(screen.getByRole("combobox", { name: "Buscar destino" }), { target: { value: "Goya" } }); fireEvent.click(await screen.findByText("Goya 23"));
    await waitFor(() => expect(f.planner.mock.calls.at(-1)?.[2].origin).toBeNull());
    expect(f.planner.mock.calls.at(-1)?.[0]).toEqual([-3.7, 40.42]);
  });
});
