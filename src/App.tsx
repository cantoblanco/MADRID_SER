import { LanguageProvider, useLanguage } from "./i18n";
import React, { useEffect, useRef, useState } from "react";
import { MapView, type MapViewHandle } from "./components/Map";
import { SearchBar } from "./components/Search";
import { FiltersPanel, type FilterState } from "./components/Filters";
import { SegmentPopup, type PopupData } from "./components/Popup";
import { CruisePanel } from "./components/CruisePanel";
import type { SearchResult } from "./utils/search";
import { buildGoogleMapsUrl, generateCruiseRoute, type CruiseResult, type CruiseStop } from "./utils/cruise";
import { haversineMeters } from "./utils/geo";
import { readStored, writeStored, validDestination, savedPlaces } from "./utils/storage";

type Session = { mode?: "planning" | "onsite"; lastRoundIds?: string[]; round?: number; destination: SearchResult | null; skipped: string[]; startedAt: number | null; parked: [number, number] | null; savedAt: number };
function loadSession(): Session {
  const s = readStored<Session | null>("ser-session-v2", null);
  if (s && validDestination(s.destination) && Array.isArray(s.skipped) && Date.now() - s.savedAt < 86400000)
    return { ...s, mode: s.mode === "onsite" ? "onsite" : "planning", lastRoundIds: Array.isArray(s.lastRoundIds) ? s.lastRoundIds.filter((id) => typeof id === "string").slice(0, 8) : [], round: Math.max(1, Number(s.round) || 1), skipped: s.skipped.filter((v) => typeof v === "string"), startedAt: typeof s.startedAt === "number" ? s.startedAt : null, parked: Array.isArray(s.parked) && s.parked.length === 2 && s.parked.every(Number.isFinite) ? s.parked : null };
  return { destination: null, skipped: [], startedAt: null, parked: null, savedAt: Date.now() };
}
const button = "action-secondary";
const ParkingApp: React.FC = () => {
  const { t, language, setLanguage } = useLanguage();
  const [cruisingActive, setCruisingActive] = useState(false);
  const [liveVehicle, setLiveVehicle] = useState<[number, number] | null>(null);
  const [stopCount, setStopCount] = useState(6);
  const [searchEpoch, setSearchEpoch] = useState(0);
  const [handoffEpoch, setHandoffEpoch] = useState(0);
  const planAbort = useRef<AbortController | null>(null);
  const mapRef = useRef<MapViewHandle>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [session, setSession] = useState(loadSession);
  const { destination, skipped, startedAt, parked } = session;
  const onSite = session.mode === "onsite";
  const [siteNotice, setSiteNotice] = useState("");
  const [recent, setRecent] = useState(() => savedPlaces("ser-recent-v2"));
  const [favorites, setFavorites] = useState(() => savedPlaces("ser-favorites-v2"));
  const [filters, setFilters] = useState<FilterState>({ blue: true, green: true, other: true, meters: false });
  const [radius, setRadius] = useState<5 | 10>(5);
  const [budget, setBudget] = useState(12);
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
  const exhausted = !cruisingActive && !!startedAt && elapsed >= budget;
  const resetTrip = (clearDestination: boolean) => {
    ++geoVersion.current; planAbort.current?.abort();
    setCruisingActive(false); setResult(null); setLoading(false); setLocating(false);
    setOrigin(null); setOriginMode(null); setLiveVehicle(null); setHeading(null);
    setError(""); setSiteNotice(""); setPopup(null); setPicking(null); setManualCoords(""); setClock(Date.now());
    mapRef.current?.cancelPinMode(); mapRef.current?.clearOverlays();
    if (clearDestination) { mapRef.current?.removePin(); setSearchEpoch((n) => n + 1); }
    setSession((s) => ({ mode: clearDestination ? "planning" : s.mode, round: 1, lastRoundIds: [], destination: clearDestination ? null : s.destination, skipped: [], startedAt: null, parked: null, savedAt: Date.now() }));
    setRevision((n) => n + 1);
  };
  const chooseDestination = (d: SearchResult) => {
    if (cruisingActive) { setError(t("Termina el crucero antes de cambiar el plan.")); return; }
    setLiveVehicle(null);
    ++geoVersion.current; setLocating(false); setOrigin(null); setOriginMode(null); setHeading(null); setError(""); setPopup(null); setPicking(null);
    setSession({ mode: "planning", lastRoundIds: [], round: 1, destination: d, skipped: [], startedAt: null, parked: null, savedAt: Date.now() });
    setRecent((old) => { const list = [d, ...old.filter((r) => r.id !== d.id)].slice(0, 5); writeStored("ser-recent-v2", list); return list; });
  };
  useEffect(() => {
    if (destination) { mapRef.current?.flyToSearchResult(destination); mapRef.current?.showWalkingRadius(destination.center, radius); }
  }, [destination, radius, mapReady]);
  useEffect(() => {
    const controller = new AbortController(); planAbort.current = controller;
    if (cruisingActive) return () => controller.abort();
    setResult(null); mapRef.current?.clearCruiseRoute();
    if (!destination || parked) { setLoading(false); return () => controller.abort(); }
    setLoading(true); setError("");
    const options = { origin, excludeNear: origin, heading, filters, skipped, stopCount, budgetMinutes: startedAt ? Math.max(1, budget - elapsed) : budget, signal: controller.signal };
    const run = async () => {
      // Navigation handoff must remain available while GPS / full-road optimization is pending.
      const preview = await generateCruiseRoute(destination.center, radius, { ...options, origin: null });
      if (controller.signal.aborted) return;
      setResult(preview);
      if (origin) {
        const planned = await generateCruiseRoute(destination.center, radius, options);
        if (!controller.signal.aborted) setResult(planned);
      }
    };
    run().catch(() => { if (!controller.signal.aborted) setError(t("No se pudieron cargar los datos. Revisa tu conexión y pulsa Reintentar.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // Elapsed is sampled on each new plan, not used to recalculate every minute while driving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, radius, filters, origin, heading, skipped, budget, revision, parked, exhausted, stopCount, onSite]);
  useEffect(() => { if (result && mapReady) mapRef.current?.showCruiseRoute(result.routeGeoJson, result.stops); }, [result, mapReady]);
  const locate = (start = true) => {
    const requestId = ++geoVersion.current;
    if (!navigator.geolocation) { setError(t("GPS no disponible. Introduce una salida manual.")); return; }
    setLocating(true); setError("");
    navigator.geolocation.getCurrentPosition((p) => {
      if (!alive.current || requestId !== geoVersion.current) return;
      setLocating(false);
      const pos: [number, number] = [p.coords.longitude, p.coords.latitude];
      if (p.coords.accuracy > 150) { setError(t("GPS poco preciso. Reintenta al aire libre o marca una salida manual.")); return; }
      setOrigin(pos); setLiveVehicle(pos); setOriginMode("gps"); setHeading(p.coords.heading);
      if (start) setSession((s) => ({ ...s, startedAt: exhausted ? Date.now() : s.startedAt || Date.now(), parked: null }));
      setClock(Date.now());
    }, () => { if (requestId === geoVersion.current) { setLocating(false); setError(t("No pudimos obtener tu ubicación. Permite el GPS o indica una salida manual; puedes seguir planificando sin localizarte.")); } }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 });
  };
  const recordRound = (stops: CruiseStop[]) => {
    setSession((s) => {
      const next = { ...s, lastRoundIds: stops.map((stop) => stop.id), savedAt: Date.now() };
      writeStored("ser-session-v2", next); return next;
    });
  };
  const beginOnSite = (nextRound = false) => {
    const requestId = ++geoVersion.current;
    if (!navigator.geolocation) { setError(t("Activa la ubicación para buscar aquí, o abre el mapa externo de parkings cercanos.")); return; }
    setLocating(true); setError("");
    navigator.geolocation.getCurrentPosition((p) => {
      if (!alive.current || requestId !== geoVersion.current) return;
      setLocating(false);
      const pos: [number, number] = [p.coords.longitude, p.coords.latitude];
      if (p.coords.accuracy > 100) { setError(t("La ubicación no es precisa para iniciar el crucero aquí. Reintenta o usa la app externa.")); return; }
      if (pos[0] < -3.95 || pos[0] > -3.45 || pos[1] < 40.2 || pos[1] > 40.75) { setError(t("Tu ubicación está fuera de los datos SER de Madrid. Puedes usar la búsqueda o la app externa.")); return; }
      const keep = destination && (nextRound || haversineMeters(destination.center, pos) <= 800);
      const target: SearchResult = keep ? destination! : { id: `onsite-${pos.join(",")}`, label: "Aparcar cerca de aquí", sublabel: "Centro fijo de búsqueda en el lugar de llegada", type: "place", precision: "coordinate", center: pos };
      planAbort.current?.abort(); setCruisingActive(false); setResult(null); setPopup(null); setPicking(null);
      setOrigin(pos); setLiveVehicle(pos); setOriginMode("gps"); setHeading(p.coords.heading); setSearchEpoch((n) => n + 1);
      setSiteNotice(!keep && destination ? "El destino anterior estaba lejos. Buscamos alrededor de tu ubicación actual; el anterior sigue en Recientes." : "El centro de aparcamiento queda fijo; cada nuevo recorrido empieza en la posición actual del coche.");
      setSession((s) => ({ mode: "onsite", destination: target, skipped: nextRound ? [...new Set([...s.skipped, ...(s.lastRoundIds?.length ? s.lastRoundIds : result?.stops.map((stop) => stop.id) || [])])] : [], lastRoundIds: [], round: nextRound ? (s.round || 1) + 1 : 1, startedAt: Date.now(), parked: null, savedAt: Date.now() }));
      setClock(Date.now()); setRevision((n) => n + 1);
    }, () => { if (requestId === geoVersion.current) { setLocating(false); setError(t("Activa la ubicación para buscar aquí, o abre el mapa externo de parkings cercanos.")); } }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  };
  const handlePinChange = (pos: [number, number] | null) => {
    if (!pos) return;
    if (picking === "origin") { ++geoVersion.current; setLocating(false); setOrigin(pos); setLiveVehicle(pos); setOriginMode("manual"); setHeading(null); setPicking(null); mapRef.current?.cancelPinMode(); if (destination) mapRef.current?.flyToSearchResult(destination); return; }
    if (destination && haversineMeters(destination.center, pos) < 1) return;
    chooseDestination({ id: `pin-${pos.join(",")}`, label: t("Destino elegido en el mapa"), sublabel: t("Punto manual"), type: "place", precision: "coordinate", center: pos });
  };
  const selectMapPoint = (mode: "destination" | "origin") => { setPicking(mode); mapRef.current?.enterPinMode(); };
  const manualOrigin = () => {
    const match = manualCoords.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    const lat = Number(match?.[1]), lng = Number(match?.[2]);
    if (!match || lat < 40.2 || lat > 40.75 || lng < -3.95 || lng > -3.45) { setError(t("Introduce latitud, longitud en Madrid; por ejemplo 40.4168, -3.7038.")); return; }
    ++geoVersion.current; setLocating(false); setOrigin([lng, lat]); setOriginMode("manual"); setHeading(null); setError("");
  };
  const skip = (stop: CruiseStop) => {
    setSession((s) => ({ ...s, skipped: [...new Set([...s.skipped, stop.id])] }));
    if (originMode === "gps") locate(false);
  };
  const saveParkingPoint = (point: [number, number]) => {
    setCruisingActive(false);
    setSession((s) => ({ ...s, parked: point }));
    setError(t("Guardado en el candidato como aproximación. Intentando confirmar la posición del coche…"));
    const requestId = ++geoVersion.current;
    navigator.geolocation?.getCurrentPosition((p) => {
      if (!alive.current || requestId !== geoVersion.current) return;
      if (p.coords.accuracy > 100) { setError(t("El GPS no es suficientemente preciso: se conserva el candidato aproximado. Confirma el coche con GPS cuando haya mejor señal.")); return; }
      setSession((s) => ({ ...s, parked: [p.coords.longitude, p.coords.latitude] })); setError("");
    }, () => { if (requestId === geoVersion.current) setError(t("Se conserva el candidato aproximado. Confirma el punto real del coche antes de alejarte.")); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    mapRef.current?.clearCruiseRoute();
  };
  const park = (stop: CruiseStop) => saveParkingPoint(stop.centroid);
  const star = !!destination && favorites.some((f) => f.id === destination.id);
  return <div className="flex h-[100dvh] flex-col bg-slate-950 text-slate-100">
    <header className="z-30 shrink-0 border-b border-slate-800 bg-slate-950 px-3 pb-3 pt-3" style={{ paddingTop: "max(0.75rem, var(--sat))" }}>
      <div className="mx-auto max-w-5xl"><div className="mb-2 flex items-center justify-between"><h1 className="min-w-0 text-sm font-bold">SER Madrid <span className="font-normal text-slate-400">{t("· aparca cerca de tu destino")}</span></h1><div className="flex shrink-0 items-center gap-2"><span className="text-[10px] text-emerald-400">{t("v0.4 · prueba")}</span><button aria-label="切换语言 / Cambiar idioma" className="action-secondary" onClick={() => setLanguage(language === "zh" ? "es" : "zh")}>{language === "zh" ? "Español" : "中文"}</button></div></div><SearchBar key={searchEpoch} onSelect={chooseDestination} disabled={cruisingActive} /></div>
    </header>
    <div className="shrink-0 border-b border-slate-800 px-3 py-2">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
        {onSite && !parked && result?.stops.length ? <a className="action-primary flex-1" href={buildGoogleMapsUrl(result.stops)} onClick={() => { setHandoffEpoch((n) => n + 1); setCruisingActive(false); recordRound(result.stops); }}>{t("Empezar ya el crucero en la app")}</a> : <button className="action-primary flex-1" disabled={locating || cruisingActive} onClick={() => beginOnSite(false)}>{t(locating ? "Obteniendo ubicación…" : "Ya estoy aquí: buscar aparcamiento")}</button>}
        {onSite && !parked && <button className={button} disabled={locating || cruisingActive} onClick={() => locate(false)}>{t("Actualizar posición del coche")}</button>}
        {(destination || locating) && <button className={button} onClick={() => resetTrip(true)}>{t("Volver a empezar")}</button>}
        {destination && !onSite && <a className={button} href={`https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: `${destination.center[1]},${destination.center[0]}`, travelmode: "driving", dir_action: "navigate" })}`}>{t("Navegar al destino en una app")}</a>}
      </div>
      {!destination && <p className="mx-auto mt-1 max-w-5xl text-xs text-slate-400">{t("Ya has llegado: no hace falta buscar una dirección para encontrar plazas cerca de ti.")}</p>}
      {error && <p role="alert" className="mx-auto mt-2 max-w-5xl rounded-lg border border-amber-800 p-3 text-sm text-amber-200">{t(error)} <button className="underline" onClick={() => setRevision((r) => r + 1)}>{t("Reintentar")}</button></p>}
      <a className="mx-auto mt-1 block max-w-5xl text-xs text-slate-400 underline" href="https://www.google.com/maps/search/?api=1&query=parking">{t("Si falla la ubicación web: buscar parkings cercanos en Google Maps")}</a>
    </div>
    <main className={`flex min-h-0 flex-1 flex-col ${mapUnavailable ? "" : "md:flex-row"}`}>
      <div className={mapUnavailable ? "relative h-[84px] shrink-0" : "relative h-[28dvh] min-h-[120px] shrink-0 md:order-2 md:h-auto md:flex-1"}>
        <MapView ref={mapRef} filters={filters} onSelectSegment={setPopup} onLocationChange={setOrigin} onPinChange={handlePinChange} vehiclePosition={liveVehicle || origin} destination={destination} onReady={() => setMapReady(true)} onUnavailable={() => setMapUnavailable(true)} />
        {!mapUnavailable && <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-2"><button className={button + " bg-slate-900/95"} disabled={cruisingActive} onClick={() => selectMapPoint("destination")}>{t("Elegir destino en mapa")}</button>{destination && <button className={button + " bg-slate-900/95"} disabled={cruisingActive} onClick={() => selectMapPoint("origin")}>{t("Marcar salida")}</button>}</div>}
        {picking && <p role="status" className="absolute inset-x-3 bottom-3 rounded-lg bg-slate-900/95 p-3 text-xs">{t("Toca el mapa para fijar ")}{picking === "origin" ? t("la salida") : t("el destino")}. <button className="underline" onClick={() => { setPicking(null); mapRef.current?.cancelPinMode(); if (destination) mapRef.current?.flyToSearchResult(destination); }}>{t("Cancelar")}</button></p>}
        {popup && <div className="absolute inset-x-3 bottom-3 z-20"><SegmentPopup data={popup} onClose={() => setPopup(null)} /></div>}
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto p-4 ${mapUnavailable ? "" : "md:order-1 md:w-[410px] md:flex-none md:border-r md:border-slate-800"}`} style={{ paddingBottom: "max(1rem, var(--sab))" }}>
        <div className="mx-auto max-w-lg space-y-4">
          {!destination && <section><h2 className="text-xl font-bold">{t("Primero, tu destino.")}</h2><p className="mt-2 text-sm text-slate-400">{t("Busca una dirección, un local o un lugar. Puedes planificar desde casa: no hace falta activar el GPS.")}</p><p className="mt-2 text-xs text-slate-500">{t("También puedes buscar coordenadas: 40.4168, -3.7038.")}</p></section>}
          {favorites.length > 0 && <div><h2 className="mb-2 text-xs uppercase text-slate-400">{t("Favoritos")}</h2><div className="flex flex-wrap gap-2">{favorites.map((r) => <button key={r.id} className={button} onClick={() => chooseDestination(r)}>★ {t(r.label)}</button>)}</div></div>}
          {recent.length > 0 && !destination && <div><h2 className="mb-2 text-xs uppercase text-slate-400">{t("Recientes")}</h2>{recent.map((r) => <button key={r.id} className="block min-h-[44px] text-left text-sm text-slate-300" onClick={() => chooseDestination(r)}>{t(r.label)}</button>)}</div>}
          {destination && <>
            {onSite && !parked && <section className="space-y-3 rounded-xl border border-emerald-600 bg-emerald-950/30 p-4" aria-label={t("Modo de aparcamiento al llegar")}>
              <h2 className="text-lg font-bold">{t("Ya has llegado: ahora buscamos sitio")}</h2>
              <p className="text-xs text-slate-300">{t("No volvemos a navegar al edificio. Salimos desde tu coche, pasamos por los candidatos y evitamos los puntos ya recorridos.")}</p>
              {siteNotice && <p className="text-xs text-slate-400">{t(siteNotice)}</p>}
              <p className="text-sm">{t("Ronda")} {session.round || 1} · {skipped.length} {t("puntos ya descartados")}</p>
              <div className="flex flex-wrap gap-2"><button className={button} disabled={locating || cruisingActive || (!session.lastRoundIds?.length && !result?.stops.length)} onClick={() => beginOnSite(true)}>{t("Esta ronda está llena: siguiente recorrido")}</button><button className="action-primary" disabled={locating || (!liveVehicle && !origin)} onClick={() => { const p = liveVehicle || origin; if (p) saveParkingPoint(p); }}>{t("He aparcado aquí")}</button></div>
            </section>}

            <section className="rounded-xl border border-slate-700 bg-slate-900 p-4">
              <div className="flex items-start justify-between gap-2"><div><p className="text-[11px] uppercase tracking-wide text-emerald-400">{t(onSite ? "Destino a pie / centro de búsqueda, no destino de conducción" : "Destino · no es tu posición")}</p><h2 className="mt-1 font-semibold">{t(destination.label)}</h2></div>
                <button aria-label={star ? t("Quitar de favoritos") : t("Guardar favorito")} className={button} onClick={() => setFavorites((old) => { const list = star ? old.filter((f) => f.id !== destination.id) : [destination, ...old].slice(0, 6); writeStored("ser-favorites-v2", list); return list; })}>{star ? "★" : "☆"}</button></div>
              <p className="mt-1 text-xs text-slate-400">{t(destination.sublabel)}</p>
              <div className="mt-3 flex flex-wrap gap-2"><button className={button} onClick={() => resetTrip(true)}>{t("Cancelar destino")}</button><button className={button} onClick={() => resetTrip(false)}>{t("Reiniciar búsqueda aquí")}</button></div>
              {destination.precision === "street" && <p className="mt-2 text-xs text-amber-300">{t("Es una calle completa, no un portal confirmado. Añade el número o ajusta el punto en el mapa.")}</p>}
              <div className="mt-3 flex gap-2">{([5, 10] as const).map((r) => <button key={r} disabled={cruisingActive} className={radius === r ? "action-primary" : button} onClick={() => setRadius(r)}>{r === 5 ? t("400 m") : t("800 m")}</button>)}</div>
              <p className="mt-2 text-[11px] text-slate-500">{t("Radio en línea recta; no garantiza un tiempo de paseo.")}</p>
            </section>
            <details className="rounded-xl border border-slate-800 p-3"><summary className="cursor-pointer text-sm">{t("Preferencias y salida manual")}</summary><fieldset disabled={cruisingActive} className="mt-3 space-y-3">
              <FiltersPanel filters={filters} onChange={setFilters} />
              <label className="block text-xs text-slate-300">{t("Presupuesto para buscar ")}<select aria-label={t("Presupuesto de búsqueda")} value={budget} className="ml-2 rounded bg-slate-800 p-2" onChange={(e) => setBudget(Number(e.target.value))}>{[8, 12, 20, 30].map((b) => <option key={b} value={b}>{b}{t(" min")}</option>)}</select></label>
              <label className="block text-xs text-slate-300">{t("Puntos por recorrido ")}<select aria-label={t("Puntos por recorrido")} value={stopCount} className="ml-2 rounded bg-slate-800 p-2" onChange={(e) => setStopCount(Number(e.target.value))}>{[5, 6, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <p className="text-xs text-slate-400">{t("El presupuesto es orientativo; no reducimos el recorrido a menos de cinco puntos sin avisarte.")}</p>
              <label className="block text-xs text-slate-300">{t("Salida manual (latitud, longitud)")}<input aria-label={t("Coordenadas de salida")} className="mt-2 block w-full rounded bg-slate-800 p-3" value={manualCoords} onChange={(e) => setManualCoords(e.target.value)} placeholder="40.4168, -3.7038" /></label><button className={button} onClick={manualOrigin}>{t("Usar salida manual")}</button>
            </fieldset></details>
            {!parked && <section className="space-y-2">
              <button disabled={locating || cruisingActive} className="action-primary w-full" onClick={() => locate(true)}>{locating ? t("Obteniendo ubicación…") : originMode === "gps" ? t("Actualizar mi posición y recorrido") : t("Buscar desde mi ubicación")}</button>
              {origin && <p className="text-xs text-slate-400">{t("Salida ")}{originMode === "manual" ? t("manual") : "GPS"}: {origin[1].toFixed(5)}, {origin[0].toFixed(5)} · {heading == null ? t("sin rumbo confirmado") : t("rumbo GPS")}. <button disabled={cruisingActive} className="underline" onClick={() => { ++geoVersion.current; setLocating(false); setOrigin(null); setOriginMode(null); setHeading(null); }}>{t("Solo planificar")}</button></p>}
              {originMode === "manual" && !startedAt && <button className={button} onClick={() => setSession((s) => ({ ...s, startedAt: Date.now() }))}>{t("Empezar búsqueda con salida manual")}</button>}
              {startedAt && <p className="text-xs text-amber-200">{elapsed} / {budget}{t(" min de presupuesto · ")}{skipped.length}{t(" puntos descartados.")}</p>}
              {exhausted && <div role="status" className="rounded-xl border border-amber-700 bg-amber-950/30 p-3 text-sm">{t("Has alcanzado tu presupuesto. Evita seguir dando vueltas: prueba un parking de pago o amplía el radio. ")}<button className={button + " mt-3"} onClick={() => { setSession((s) => ({ ...s, startedAt: null })); setOrigin(null); setOriginMode(null); }}>{t("Volver a planificar")}</button></div>}
            </section>}
            {loading && !result && <p role="status" className="text-sm text-slate-400">{t("Calculando candidatos…")}</p>}
            {result && !parked && <CruisePanel result={result} origin={origin} loading={loading || locating} onSkip={skip} onPark={park} active={cruisingActive} onCruiseActive={setCruisingActive} onVehiclePosition={setLiveVehicle} externalRequestEpoch={handoffEpoch} onExternalNavigate={recordRound} onSite={onSite} />}
            {skipped.length > 0 && <button className={button} disabled={cruisingActive} onClick={() => setSession((s) => ({ ...s, skipped: [] }))}>{t("Restablecer puntos descartados")}</button>}
            {parked && <section className="rounded-xl border border-emerald-700 bg-emerald-950/30 p-4"><h2 className="font-bold">{t("Coche guardado")}</h2><p className="mt-1 text-xs text-slate-300">{parked[1].toFixed(5)}, {parked[0].toFixed(5)}{t(" · punto aproximado")}</p><div className="mt-3 flex flex-wrap gap-2"><a className="action-primary" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", origin: `${parked[1]},${parked[0]}`, destination: `${destination.center[1]},${destination.center[0]}`, travelmode: "walking" })}`}>{t(destination.id.startsWith("onsite-") ? "Volver andando al centro de búsqueda" : "Ir andando al destino")}</a><a className={button} target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${parked[1]},${parked[0]}`}>{t("Ver mi coche")}</a><button className={button} onClick={() => {
                  const requestId = ++geoVersion.current;
                  if (!navigator.geolocation) { setError(t("GPS no disponible para confirmar el coche.")); return; }
                  navigator.geolocation.getCurrentPosition((p) => {
                    if (!alive.current || requestId !== geoVersion.current) return;
                    if (p.coords.accuracy > 100) { setError(t("GPS poco preciso; se conserva el punto aproximado.")); return; }
                    setSession((s) => ({ ...s, parked: [p.coords.longitude, p.coords.latitude] })); setError("");
                  }, () => { if (requestId === geoVersion.current) setError(t("No pudimos confirmar el punto del coche. Comprueba los permisos de GPS.")); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
                }}>{t("Confirmar coche con GPS")}</button><button className={button} onClick={() => { ++geoVersion.current; setSession((s) => ({ ...s, parked: null, startedAt: null })); }}>{t("Seguir buscando")}</button></div></section>}
            <a className="block rounded-xl border border-slate-700 p-3 text-center text-sm text-slate-300" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `parking cerca de ${destination.center[1]}, ${destination.center[0]}` })}`}>{t("Plan B · buscar parkings de pago cerca del destino ↗")}</a>
          </>}
          <p className="border-t border-slate-800 pt-3 text-[11px] leading-relaxed text-slate-500">{t("Datos municipales SER incluidos en la app: capacidad registrada, no disponibilidad en tiempo real. El radio no sustituye las señales ni confirma que puedas estacionar. Destinos y favoritos se guardan solo en este navegador.")}</p>
        </div>
      </div>
    </main>
  </div>;
};
const App: React.FC = () => <LanguageProvider><ParkingApp /></LanguageProvider>;
export default App;
