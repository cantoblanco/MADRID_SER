import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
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
  it("cancels destination, clears search and persistence, and does not restore it after remount", async () => {
    const view=render(<App/>); await choose();
    fireEvent.click(screen.getByRole("button",{name:"Cancelar destino"}));
    expect(screen.getByText("Primero, tu destino.")).toBeTruthy();
    expect((screen.getByRole("combobox",{name:"Buscar destino"}) as HTMLInputElement).value).toBe("");
    expect(JSON.parse(localStorage.getItem("ser-session-v2")!).destination).toBeNull();
    view.unmount();render(<App/>);expect(screen.getByText("Primero, tu destino.")).toBeTruthy();expect(screen.queryByRole('heading',{name:d.label})).toBeNull();
  });
  it("restarts finding parking without removing destination or favorites", async () => {
    render(<App/>);await choose();fireEvent.click(screen.getByRole("button",{name:"Guardar favorito"}));
    fireEvent.click(screen.getByRole("button",{name:"Sin sitio · saltar"}));
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[2].skipped).toEqual(["stop1"]));
    fireEvent.click(screen.getByRole("button",{name:"Reiniciar búsqueda aquí"}));
    await screen.findByText("Calle Goya, 23");
    const saved=JSON.parse(localStorage.getItem("ser-session-v2")!);expect(saved.destination.id).toBe(d.id);expect(saved.skipped).toEqual([]);expect(saved.startedAt).toBeNull();expect(saved.parked).toBeNull();expect(screen.getByRole('button',{name:'Quitar de favoritos'})).toBeTruthy();
  });
  it("keeps external navigation available without GPS even for an expired session", async () => {
    localStorage.setItem("ser-session-v2",JSON.stringify({destination:d,skipped:[],startedAt:Date.now()-3600000,parked:null,savedAt:Date.now()}));
    render(<App/>);await screen.findByText("Calle Goya, 23");
    expect(screen.getByRole("link",{name:"Abrir todos los puntos en Google Maps"}).getAttribute('href')).toContain('google.com');
    expect(screen.getByRole('link',{name:'Navegación por voz en una app externa'}).getAttribute('href')).toContain('google.com');
    expect((screen.getByRole('button',{name:'Buscar desde mi ubicación'}) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button',{name:'Volver a empezar'}));expect(screen.getByText('Primero, tu destino.')).toBeTruthy();
  });
  it("does not revive a canceled destination from late GPS callbacks", async () => {
    let gps:any;
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>{gps=success})}});
    render(<App/>);await choose();fireEvent.click(screen.getByRole('button',{name:'Buscar desde mi ubicación'}));
    fireEvent.click(screen.getByRole('button',{name:'Cancelar destino'}));
    await act(async()=>gps({coords:{longitude:-3.71,latitude:40.42,accuracy:10,heading:null}}));
    expect(screen.getByText('Primero, tu destino.')).toBeTruthy();expect(JSON.parse(localStorage.getItem('ser-session-v2')!).destination).toBeNull();
  });
  it("keeps app links during slow optimization and ignores its result after cancellation",async()=>{
    let finish:any;
    f.planner.mockImplementation(async(_d,_r,options)=>options.origin?await new Promise(resolve=>{finish=resolve}):({stops:[stop],optimized:false,routeGeoJson:null,drivingTimeMins:null,drivingDistanceKm:null}));
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>success({coords:{longitude:-3.71,latitude:40.42,accuracy:10,heading:null}}))}});
    render(<App/>);await choose();fireEvent.click(screen.getByRole('button',{name:'Buscar desde mi ubicación'}));
    await waitFor(()=>expect(finish).toBeTypeOf('function'));
    expect(screen.getByRole('link',{name:'Abrir todos los puntos en Google Maps'}).getAttribute('href')).toContain('google.com');
    expect(screen.getByRole('link',{name:'Navegación por voz en una app externa'}).getAttribute('href')).toContain('google.com');
    fireEvent.click(screen.getByRole('button',{name:'Cancelar destino'}));
    await act(async()=>finish({stops:[stop],optimized:true,routeGeoJson:null,drivingTimeMins:1,drivingDistanceKm:1}));
    expect(screen.getByText('Primero, tu destino.')).toBeTruthy();expect(screen.queryByRole('region',{name:'Candidatos de aparcamiento'})).toBeNull();
  });
  it("starts on-site parking from home without searching an address",async()=>{
    const here=[-3.7045,40.4172];
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>success({coords:{longitude:here[0],latitude:here[1],accuracy:10,heading:90}}))}});
    render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    await screen.findByText('Ya has llegado: ahora buscamos sitio');
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[2].origin).toEqual(here));
    expect(f.planner.mock.calls.at(-1)?.[0]).toEqual(here);expect(f.planner.mock.calls.at(-1)?.[2].excludeNear).toEqual(here);
    expect(f.search).not.toHaveBeenCalled();expect(JSON.parse(localStorage.getItem('ser-session-v2')!).mode).toBe('onsite');
    expect(screen.queryByRole('link',{name:'Navegar al destino en una app'})).toBeNull();
  });
  it("keeps the already-selected nearby destination for the final walk, not as the driving endpoint",async()=>{
    const here=[-3.7045,40.4172];
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>success({coords:{longitude:here[0],latitude:here[1],accuracy:10,heading:null}}))}});
    render(<App/>);await choose();fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    await screen.findByText('Ya has llegado: ahora buscamos sitio');
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[2].origin).toEqual(here));
    expect(f.planner.mock.calls.at(-1)?.[0]).toEqual(d.center);expect(JSON.parse(localStorage.getItem('ser-session-v2')!).destination.id).toBe(d.id);
    expect(screen.queryByRole('link',{name:'Navegar al destino en una app'})).toBeNull();
  });
  it("re-anchors a stale far-away destination when explicitly finding parking here",async()=>{
    const here=[-3.60,40.48];
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>success({coords:{longitude:here[0],latitude:here[1],accuracy:10,heading:null}}))}});
    render(<App/>);await choose();fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[0]).toEqual(here));
    expect(screen.getByText(/El destino anterior estaba lejos/)).toBeTruthy();expect(JSON.parse(localStorage.getItem('ser-recent-v2')!)[0].id).toBe(d.id);
  });
  it("continues after returning from external navigation using persisted exported IDs and a fresh vehicle position",async()=>{
    const first=[-3.7045,40.4172],next=[-3.7025,40.4182];let fix=0;
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>{const p=fix++?next:first;success({coords:{longitude:p[0],latitude:p[1],accuracy:10,heading:90}})})}});
    const batch=Array.from({length:6},(_,i)=>({...stop,id:`visited-${i}`,streetDisplay:`Exported ${i}`}));
    f.planner.mockResolvedValue({stops:batch,optimized:false,routeGeoJson:null,drivingDistanceKm:null,drivingTimeMins:null});
    const view=render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    const exportLink=await screen.findByRole('link',{name:'Iniciar crucero de aparcamiento en la app'});
    document.addEventListener('click',e=>e.preventDefault(),{once:true});fireEvent.click(exportLink);
    expect(JSON.parse(localStorage.getItem('ser-session-v2')!).lastRoundIds).toEqual(batch.map(s=>s.id));
    view.unmount();f.planner.mockResolvedValue({stops:batch.map((s,i)=>({...s,id:`new-preview-${i}`})),optimized:false,routeGeoJson:null,drivingDistanceKm:null,drivingTimeMins:null});
    render(<App/>);await screen.findByRole('link',{name:'Iniciar crucero de aparcamiento en la app'});
    fireEvent.click(screen.getByRole('button',{name:'Esta ronda está llena: siguiente recorrido'}));
    await waitFor(()=>expect(f.planner.mock.calls.at(-1)?.[2].origin).toEqual(next));
    expect(f.planner.mock.calls.at(-1)?.[0]).toEqual(first);expect(f.planner.mock.calls.at(-1)?.[2].skipped).toEqual(batch.map(s=>s.id));
    expect(JSON.parse(localStorage.getItem('ser-session-v2')!).round).toBe(2);
  });
  it("on-site parking saves the current car position rather than the first candidate",async()=>{
    const first=[-3.705,40.417],parked=[-3.7051,40.4171];let fix=0;
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>{const p=fix++?parked:first;success({coords:{longitude:p[0],latitude:p[1],accuracy:10,heading:null}})})}});
    render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    fireEvent.click(await screen.findByRole('button',{name:'He aparcado aquí'}));
    await screen.findByText('Coche guardado');expect(JSON.parse(localStorage.getItem('ser-session-v2')!).parked).toEqual(parked);
    expect(screen.getByRole('link',{name:'Volver andando al centro de búsqueda'})).toBeTruthy();
  });
  it("shows home-page location denial and a usable external nearby-parking fallback",async()=>{
    render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent',expect.stringContaining('Activa la ubicación'));
    expect(screen.getByRole('link',{name:'Si falla la ubicación web: buscar parkings cercanos en Google Maps'}).getAttribute('href')).toContain('query=parking');
    expect(f.planner).not.toHaveBeenCalled();
  });
  it("can cancel a pending on-site location request before any destination is selected",async()=>{
    let gps:any;Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(success=>{gps=success})}});
    render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Ya estoy aquí: buscar aparcamiento'}));
    fireEvent.click(screen.getByRole('button',{name:'Volver a empezar'}));
    await act(async()=>gps({coords:{longitude:-3.7045,latitude:40.4172,accuracy:10,heading:null}}));
    expect(screen.getByText('Primero, tu destino.')).toBeTruthy();expect(JSON.parse(localStorage.getItem('ser-session-v2')!).destination).toBeNull();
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
