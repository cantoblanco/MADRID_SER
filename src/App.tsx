import React, { useEffect, useRef, useState } from "react";
import { MapView, type MapViewHandle } from "./components/Map";
import { SearchBar } from "./components/Search";
import { FiltersPanel, type FilterState } from "./components/Filters";
import { SegmentPopup, type PopupData } from "./components/Popup";
import { CruisePanel } from "./components/CruisePanel";
import type { SearchResult } from "./utils/search";
import { generateCruiseRoute, type CruiseResult, type CruiseStop } from "./utils/cruise";
import { haversineMeters } from "./utils/geo";
import { readStored, writeStored, validDestination, savedPlaces } from "./utils/storage";

type Session = { destination: SearchResult | null; skipped: string[]; startedAt: number | null; parked: [number, number] | null; savedAt: number };
function loadSession(): Session {
  const s = readStored<Session | null>("ser-session-v2", null);
  if (s && validDestination(s.destination) && Array.isArray(s.skipped) && Date.now() - s.savedAt < 86400000)
    return { ...s, skipped: s.skipped.filter((v) => typeof v === "string"), startedAt: typeof s.startedAt === "number" ? s.startedAt : null, parked: Array.isArray(s.parked) && s.parked.length === 2 && s.parked.every(Number.isFinite) ? s.parked : null };
  return { destination: null, skipped: [], startedAt: null, parked: null, savedAt: Date.now() };
}
const button = "action-secondary";
const App: React.FC = () => {
  const mapRef = useRef<MapViewHandle>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [session, setSession] = useState(loadSession);
  const { destination, skipped, startedAt, parked } = session;
  const [recent, setRecent] = useState(() => savedPlaces("ser-recent-v2"));
  const [favorites, setFavorites] = useState(() => savedPlaces("ser-favorites-v2"));
  const [filters, setFilters] = useState<FilterState>({ blue: true, green: true, other: true, meters: false });
  const [radius, setRadius] = useState<5 | 10>(5);
  const [budget, setBudget] = useState(8);
  const [origin, setOrigin] = useState<[number, number] | null>(null);
  const [originMode, setOriginMode] = useState<"gps" | "manual" | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [result, setResult] = useState<CruiseResult | null>(null);
  const [loading, setLoading] = useState(false), [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [popup, setPopup] = useState<PopupData | null>(null);
  const [picking, setPicking] = useState<"destination" | "origin" | null>(null);
  const [manualCoords, setManualCoords] = useState("");
  const [revision, setRevision] = useState(0), [clock, setClock] = useState(Date.now());
  const geoVersion = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; ++geoVersion.current; }; }, []);
  useEffect(() => { writeStored("ser-session-v2", { ...session, savedAt: Date.now() }); }, [session]);
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 15000); return () => clearInterval(timer); }, []);
  const elapsed = startedAt ? Math.max(0, Math.floor((clock - startedAt) / 60000)) : 0;
  const exhausted = !!startedAt && elapsed >= budget;
  const chooseDestination = (d: SearchResult) => {
    ++geoVersion.current; setLocating(false); setOrigin(null); setOriginMode(null); setHeading(null); setError(""); setPopup(null); setPicking(null);
    setSession({ destination: d, skipped: [], startedAt: null, parked: null, savedAt: Date.now() });
    setRecent((old) => { const list = [d, ...old.filter((r) => r.id !== d.id)].slice(0, 5); writeStored("ser-recent-v2", list); return list; });
  };
  useEffect(() => {
    if (destination) { mapRef.current?.flyToSearchResult(destination); mapRef.current?.showWalkingRadius(destination.center, radius); }
  }, [destination, radius, mapReady]);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); mapRef.current?.clearCruiseRoute();
    if (!destination || parked || exhausted) { setLoading(false); return () => controller.abort(); }
    setLoading(true); setError("");
    generateCruiseRoute(destination.center, radius, { origin, heading, filters, skipped, budgetMinutes: startedAt ? Math.max(1, budget - elapsed) : budget, signal: controller.signal })
      .then((r) => { if (!controller.signal.aborted) { setResult(r); } })
      .catch(() => { if (!controller.signal.aborted) setError("No se pudieron cargar los datos. Revisa tu conexión y pulsa Reintentar."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // Elapsed is sampled on each new plan, not used to recalculate every minute while driving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, radius, filters, origin, heading, skipped, budget, revision, parked, exhausted]);
  useEffect(() => { if (result && mapReady) mapRef.current?.showCruiseRoute(result.routeGeoJson, result.stops); }, [result, mapReady]);
  const locate = (start = true) => {
    const requestId = ++geoVersion.current;
    if (!navigator.geolocation) { setError("GPS no disponible. Introduce una salida manual."); return; }
    setLocating(true); setError("");
    navigator.geolocation.getCurrentPosition((p) => {
      if (!alive.current || requestId !== geoVersion.current) return;
      setLocating(false);
      const pos: [number, number] = [p.coords.longitude, p.coords.latitude];
      if (p.coords.accuracy > 150) { setError("GPS poco preciso. Reintenta al aire libre o marca una salida manual."); return; }
      setOrigin(pos); setOriginMode("gps"); setHeading(p.coords.heading);
      if (start) setSession((s) => ({ ...s, startedAt: s.startedAt || Date.now(), parked: null }));
      setClock(Date.now());
    }, () => { if (requestId === geoVersion.current) { setLocating(false); setError("No pudimos obtener tu ubicación. Permite el GPS o indica una salida manual; puedes seguir planificando sin localizarte."); } }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 });
  };
  const handlePinChange = (pos: [number, number] | null) => {
    if (!pos) return;
    if (picking === "origin") { ++geoVersion.current; setLocating(false); setOrigin(pos); setOriginMode("manual"); setHeading(null); setPicking(null); mapRef.current?.cancelPinMode(); if (destination) mapRef.current?.flyToSearchResult(destination); return; }
    if (destination && haversineMeters(destination.center, pos) < 1) return;
    chooseDestination({ id: `pin-${pos.join(",")}`, label: "Destino elegido en el mapa", sublabel: "Punto manual", type: "place", precision: "coordinate", center: pos });
  };
  const selectMapPoint = (mode: "destination" | "origin") => { setPicking(mode); mapRef.current?.enterPinMode(); };
  const manualOrigin = () => {
    const match = manualCoords.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    const lat = Number(match?.[1]), lng = Number(match?.[2]);
    if (!match || lat < 40.2 || lat > 40.75 || lng < -3.95 || lng > -3.45) { setError("Introduce latitud, longitud en Madrid; por ejemplo 40.4168, -3.7038."); return; }
    ++geoVersion.current; setLocating(false); setOrigin([lng, lat]); setOriginMode("manual"); setHeading(null); setError("");
  };
  const skip = (stop: CruiseStop) => {
    setSession((s) => ({ ...s, skipped: [...new Set([...s.skipped, stop.id])] }));
    if (originMode === "gps") locate(false);
  };
  const park = (stop: CruiseStop) => {
    setSession((s) => ({ ...s, parked: stop.centroid }));
    setError("Guardado en el candidato como aproximación. Intentando confirmar la posición del coche…");
    const requestId = ++geoVersion.current;
    navigator.geolocation?.getCurrentPosition((p) => {
      if (!alive.current || requestId !== geoVersion.current) return;
      if (p.coords.accuracy > 100) { setError("El GPS no es suficientemente preciso: se conserva el candidato aproximado. Confirma el coche con GPS cuando haya mejor señal."); return; }
      setSession((s) => ({ ...s, parked: [p.coords.longitude, p.coords.latitude] })); setError("");
    }, () => { if (requestId === geoVersion.current) setError("Se conserva el candidato aproximado. Confirma el punto real del coche antes de alejarte."); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    mapRef.current?.clearCruiseRoute();
  };
  const star = !!destination && favorites.some((f) => f.id === destination.id);
  return <div className="flex h-[100dvh] flex-col bg-slate-950 text-slate-100">
    <header className="z-30 shrink-0 border-b border-slate-800 bg-slate-950 px-3 pb-3 pt-3" style={{ paddingTop: "max(0.75rem, var(--sat))" }}>
      <div className="mx-auto max-w-5xl"><div className="mb-2 flex items-center justify-between"><h1 className="text-sm font-bold">SER Madrid <span className="font-normal text-slate-400">· aparca cerca de tu destino</span></h1><span className="text-[10px] text-emerald-400">v0.2 · prueba</span></div><SearchBar onSelect={chooseDestination} /></div>
    </header>
    <main className={`flex min-h-0 flex-1 flex-col ${mapUnavailable ? "" : "md:flex-row"}`}>
      <div className={mapUnavailable ? "relative h-[84px] shrink-0" : "relative h-[28dvh] min-h-[120px] shrink-0 md:order-2 md:h-auto md:flex-1"}>
        <MapView ref={mapRef} filters={filters} onSelectSegment={setPopup} onLocationChange={setOrigin} onPinChange={handlePinChange} vehiclePosition={origin} destination={destination} onReady={() => setMapReady(true)} onUnavailable={() => setMapUnavailable(true)} />
        {!mapUnavailable && <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-2"><button className={button + " bg-slate-900/95"} onClick={() => selectMapPoint("destination")}>Elegir destino en mapa</button>{destination && <button className={button + " bg-slate-900/95"} onClick={() => selectMapPoint("origin")}>Marcar salida</button>}</div>}
        {picking && <p role="status" className="absolute inset-x-3 bottom-3 rounded-lg bg-slate-900/95 p-3 text-xs">Toca el mapa para fijar {picking === "origin" ? "la salida" : "el destino"}. <button className="underline" onClick={() => { setPicking(null); mapRef.current?.cancelPinMode(); if (destination) mapRef.current?.flyToSearchResult(destination); }}>Cancelar</button></p>}
        {popup && <div className="absolute inset-x-3 bottom-3 z-20"><SegmentPopup data={popup} onClose={() => setPopup(null)} /></div>}
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto p-4 ${mapUnavailable ? "" : "md:order-1 md:w-[410px] md:flex-none md:border-r md:border-slate-800"}`} style={{ paddingBottom: "max(1rem, var(--sab))" }}>
        <div className="mx-auto max-w-lg space-y-4">
          {!destination && <section><h2 className="text-xl font-bold">Primero, tu destino.</h2><p className="mt-2 text-sm text-slate-400">Busca una dirección, un local o un lugar. Puedes planificar desde casa: no hace falta activar el GPS.</p><p className="mt-2 text-xs text-slate-500">También puedes buscar coordenadas: 40.4168, -3.7038.</p></section>}
          {favorites.length > 0 && <div><h2 className="mb-2 text-xs uppercase text-slate-400">Favoritos</h2><div className="flex flex-wrap gap-2">{favorites.map((r) => <button key={r.id} className={button} onClick={() => chooseDestination(r)}>★ {r.label}</button>)}</div></div>}
          {recent.length > 0 && !destination && <div><h2 className="mb-2 text-xs uppercase text-slate-400">Recientes</h2>{recent.map((r) => <button key={r.id} className="block min-h-[44px] text-left text-sm text-slate-300" onClick={() => chooseDestination(r)}>{r.label}</button>)}</div>}
          {destination && <>
            <section className="rounded-xl border border-slate-700 bg-slate-900 p-4">
              <div className="flex items-start justify-between gap-2"><div><p className="text-[11px] uppercase tracking-wide text-emerald-400">Destino · no es tu posición</p><h2 className="mt-1 font-semibold">{destination.label}</h2></div>
                <button aria-label={star ? "Quitar de favoritos" : "Guardar favorito"} className={button} onClick={() => setFavorites((old) => { const list = star ? old.filter((f) => f.id !== destination.id) : [destination, ...old].slice(0, 6); writeStored("ser-favorites-v2", list); return list; })}>{star ? "★" : "☆"}</button></div>
              <p className="mt-1 text-xs text-slate-400">{destination.sublabel}</p>
              {destination.precision === "street" && <p className="mt-2 text-xs text-amber-300">Es una calle completa, no un portal confirmado. Añade el número o ajusta el punto en el mapa.</p>}
              <div className="mt-3 flex gap-2">{([5, 10] as const).map((r) => <button key={r} className={radius === r ? "action-primary" : button} onClick={() => setRadius(r)}>{r === 5 ? "400 m" : "800 m"}</button>)}</div>
              <p className="mt-2 text-[11px] text-slate-500">Radio en línea recta; no garantiza un tiempo de paseo.</p>
            </section>
            <details className="rounded-xl border border-slate-800 p-3"><summary className="cursor-pointer text-sm">Preferencias y salida manual</summary><div className="mt-3 space-y-3">
              <FiltersPanel filters={filters} onChange={setFilters} />
              <label className="block text-xs text-slate-300">Presupuesto para buscar <select aria-label="Presupuesto de búsqueda" value={budget} className="ml-2 rounded bg-slate-800 p-2" onChange={(e) => setBudget(Number(e.target.value))}>{[5, 8, 12].map((b) => <option key={b} value={b}>{b} min</option>)}</select></label>
              <label className="block text-xs text-slate-300">Salida manual (latitud, longitud)<input aria-label="Coordenadas de salida" className="mt-2 block w-full rounded bg-slate-800 p-3" value={manualCoords} onChange={(e) => setManualCoords(e.target.value)} placeholder="40.4168, -3.7038" /></label><button className={button} onClick={manualOrigin}>Usar salida manual</button>
            </div></details>
            {!parked && <section className="space-y-2">
              <button disabled={locating || exhausted} className="action-primary w-full" onClick={() => locate(true)}>{locating ? "Obteniendo ubicación…" : originMode === "gps" ? "Actualizar mi posición y recorrido" : "Buscar desde mi ubicación"}</button>
              {origin && <p className="text-xs text-slate-400">Salida {originMode === "manual" ? "manual" : "GPS"}: {origin[1].toFixed(5)}, {origin[0].toFixed(5)} · {heading == null ? "sin rumbo confirmado" : "rumbo GPS"}. <button className="underline" onClick={() => { ++geoVersion.current; setLocating(false); setOrigin(null); setOriginMode(null); setHeading(null); }}>Solo planificar</button></p>}
              {originMode === "manual" && !startedAt && <button className={button} onClick={() => setSession((s) => ({ ...s, startedAt: Date.now() }))}>Empezar búsqueda con salida manual</button>}
              {startedAt && <p className="text-xs text-amber-200">{elapsed} / {budget} min de presupuesto · {skipped.length} puntos descartados.</p>}
              {exhausted && <div role="status" className="rounded-xl border border-amber-700 bg-amber-950/30 p-3 text-sm">Has alcanzado tu presupuesto. Evita seguir dando vueltas: prueba un parking de pago o amplía el radio.
                <button className={button + " mt-3"} onClick={() => { setSession((s) => ({ ...s, startedAt: null })); setOrigin(null); setOriginMode(null); }}>Volver a planificar</button></div>}
            </section>}
            {error && <p role="alert" className="rounded-lg border border-amber-800 p-3 text-sm text-amber-200">{error} <button className="underline" onClick={() => setRevision((r) => r + 1)}>Reintentar</button></p>}
            {loading && !result && <p role="status" className="text-sm text-slate-400">Calculando candidatos…</p>}
            {result && !parked && !exhausted && <CruisePanel result={result} origin={origin} loading={loading || locating} onSkip={skip} onPark={park} />}
            {skipped.length > 0 && <button className={button} onClick={() => setSession((s) => ({ ...s, skipped: [] }))}>Restablecer puntos descartados</button>}
            {parked && <section className="rounded-xl border border-emerald-700 bg-emerald-950/30 p-4"><h2 className="font-bold">Coche guardado</h2><p className="mt-1 text-xs text-slate-300">{parked[1].toFixed(5)}, {parked[0].toFixed(5)} · punto aproximado</p><div className="mt-3 flex flex-wrap gap-2"><a className="action-primary" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", origin: `${parked[1]},${parked[0]}`, destination: `${destination.center[1]},${destination.center[0]}`, travelmode: "walking" })}`}>Ir andando al destino</a><a className={button} target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${parked[1]},${parked[0]}`}>Ver mi coche</a><button className={button} onClick={() => {
                  const requestId = ++geoVersion.current;
                  if (!navigator.geolocation) { setError("GPS no disponible para confirmar el coche."); return; }
                  navigator.geolocation.getCurrentPosition((p) => {
                    if (!alive.current || requestId !== geoVersion.current) return;
                    if (p.coords.accuracy > 100) { setError("GPS poco preciso; se conserva el punto aproximado."); return; }
                    setSession((s) => ({ ...s, parked: [p.coords.longitude, p.coords.latitude] })); setError("");
                  }, () => { if (requestId === geoVersion.current) setError("No pudimos confirmar el punto del coche. Comprueba los permisos de GPS."); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
                }}>Confirmar coche con GPS</button><button className={button} onClick={() => { ++geoVersion.current; setSession((s) => ({ ...s, parked: null, startedAt: null })); }}>Seguir buscando</button></div></section>}
            <a className="block rounded-xl border border-slate-700 p-3 text-center text-sm text-slate-300" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `parking cerca de ${destination.center[1]}, ${destination.center[0]}` })}`}>Plan B · buscar parkings de pago cerca del destino ↗</a>
          </>}
          <p className="border-t border-slate-800 pt-3 text-[11px] leading-relaxed text-slate-500">Datos municipales SER incluidos en la app: capacidad registrada, no disponibilidad en tiempo real. El radio no sustituye las señales ni confirma que puedas estacionar. Destinos y favoritos se guardan solo en este navegador.</p>
        </div>
      </div>
    </main>
  </div>;
};
export default App;
