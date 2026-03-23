import React, { useRef, useState } from "react";
import { MapView, type MapViewHandle } from "./components/Map";
import { SearchBar } from "./components/Search";
import { FiltersPanel, type FilterState } from "./components/Filters";
import { BottomBar } from "./components/BottomBar";
import { SegmentPopup, type PopupData } from "./components/Popup";
import { CruisePanel } from "./components/CruisePanel";
import type { SearchResult } from "./utils/search";
import { generateCruiseRoute, type CruiseResult, type CruiseStop } from "./utils/cruise";

const App: React.FC = () => {
  const mapRef = useRef<MapViewHandle>(null);

  const [filters, setFilters] = useState<FilterState>({
    blue: true,
    green: true,
    other: true,
    meters: true,
  });

  const [popup, setPopup] = useState<PopupData | null>(null);
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [pinPos, setPinPos] = useState<[number, number] | null>(null);
  const [activeRadius, setActiveRadius] = useState<5 | 10 | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [cruiseResult, setCruiseResult] = useState<CruiseResult | null>(null);
  const [cruiseLoading, setCruiseLoading] = useState(false);

  const radiusCenter = pinPos || userPos;

  const dismissCruise = () => {
    setCruiseResult(null);
    mapRef.current?.clearCruiseRoute();
  };

  const handleSearchSelect = (result: SearchResult) => {
    mapRef.current?.flyToSearchResult(result);
    setActiveRadius(null);
    dismissCruise();
  };

  const handleLocate = () => {
    mapRef.current?.locate();
    setActiveRadius(null);
    dismissCruise();
  };

  const handlePin = () => {
    if (pinPos) {
      mapRef.current?.removePin();
      setPinPos(null);
      setActiveRadius(null);
      dismissCruise();
      mapRef.current?.clearOverlays();
    } else {
      mapRef.current?.enterPinMode();
    }
  };

  const handleRadius = (minutes: 5 | 10) => {
    if (!radiusCenter) return;
    if (activeRadius === minutes) {
      setActiveRadius(null);
      dismissCruise();
      mapRef.current?.clearOverlays();
      return;
    }
    setActiveRadius(minutes);
    dismissCruise();
    mapRef.current?.showWalkingRadius(radiusCenter, minutes);
  };

  const handlePinChange = (pos: [number, number] | null) => {
    setPinPos(pos);
    dismissCruise();
    if (pos && activeRadius) {
      mapRef.current?.showWalkingRadius(pos, activeRadius);
    }
  };

  const handleCruise = async () => {
    if (!radiusCenter || !activeRadius) return;
    setCruiseLoading(true);
    try {
      const result = await generateCruiseRoute(radiusCenter, activeRadius);
      setCruiseResult(result);
      if (result.stops.length > 0) {
        mapRef.current?.showCruiseRoute(result.routeGeoJson, result.stops);
      }
    } finally {
      setCruiseLoading(false);
    }
  };

  const handleCruiseSelectionChange = (selectedStops: CruiseStop[]) => {
    if (cruiseResult) {
      mapRef.current?.showCruiseRoute(cruiseResult.routeGeoJson, selectedStops);
    }
  };

  const showCruise = cruiseResult && cruiseResult.stops.length > 0;

  return (
    <div className="flex h-[100dvh] flex-col bg-slate-900 text-slate-50">
      {/* ── Header ── */}
      <header
        className="z-30 shrink-0 border-b border-slate-800 bg-slate-900/90 px-3 py-2 backdrop-blur"
        style={{ paddingTop: "max(0.5rem, var(--sat))" }}
      >
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <h1 className="hidden shrink-0 text-sm font-bold tracking-tight md:block">
            SER Madrid
          </h1>
          <div className="flex-1">
            <SearchBar onSelect={handleSearchSelect} />
          </div>
        </div>
      </header>

      {/* ── Body: sidebar + map ── */}
      <main className="relative flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        <aside className="hidden w-56 shrink-0 border-r border-slate-800 bg-slate-900/90 p-3 md:block">
          <FiltersPanel filters={filters} onChange={setFilters} />
        </aside>

        {/* Map container */}
        <div className="relative flex-1">
          <MapView
            ref={mapRef}
            filters={filters}
            onSelectSegment={setPopup}
            onLocationChange={setUserPos}
            onPinChange={handlePinChange}
          />

          {/* ── Mobile: Filter toggle (top-left to avoid map nav control) ── */}
          <div className="absolute left-3 top-3 z-10 md:hidden">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="rounded-lg bg-slate-900/90 px-3 py-2 text-xs font-medium shadow-lg ring-1 ring-slate-700 backdrop-blur active:bg-slate-800"
            >
              Filtros
            </button>
            {mobileFiltersOpen && (
              <div className="absolute left-0 top-full mt-1 w-52 rounded-lg bg-slate-900/95 p-3 shadow-xl ring-1 ring-slate-700 backdrop-blur">
                <FiltersPanel filters={filters} onChange={setFilters} />
              </div>
            )}
          </div>

          {/* ── Desktop: floating controls (right side) ── */}
          <div className="absolute bottom-4 right-3 z-10 hidden flex-col gap-2 md:flex">
            <button
              type="button"
              onClick={handleLocate}
              className="rounded-lg bg-slate-900/90 p-2 shadow-lg ring-1 ring-slate-700 backdrop-blur hover:bg-slate-800"
              title="Mi ubicación"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 0v4m0-4h4m-4 0H8m13 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={handlePin}
              className={`rounded-lg p-2 text-xs shadow-lg ring-1 ring-slate-700 backdrop-blur ${
                pinPos ? "bg-red-500 text-white" : "bg-slate-900/90 hover:bg-slate-800"
              }`}
              title={pinPos ? "Quitar pin" : "Poner pin"}
            >
              <svg className="h-5 w-5" fill={pinPos ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => handleRadius(5)}
              disabled={!radiusCenter}
              className={`rounded-lg px-2 py-1.5 text-xs font-medium shadow-lg ring-1 ring-slate-700 backdrop-blur ${
                activeRadius === 5 ? "bg-emerald-500 text-slate-950" : "bg-slate-900/90 hover:bg-slate-800"
              } ${!radiusCenter ? "opacity-40" : ""}`}
            >
              5 min
            </button>
            <button
              type="button"
              onClick={() => handleRadius(10)}
              disabled={!radiusCenter}
              className={`rounded-lg px-2 py-1.5 text-xs font-medium shadow-lg ring-1 ring-slate-700 backdrop-blur ${
                activeRadius === 10 ? "bg-emerald-500 text-slate-950" : "bg-slate-900/90 hover:bg-slate-800"
              } ${!radiusCenter ? "opacity-40" : ""}`}
            >
              10 min
            </button>
            {activeRadius && radiusCenter && (
              <button
                type="button"
                onClick={handleCruise}
                disabled={cruiseLoading}
                className="rounded-lg bg-amber-500 px-2 py-1.5 text-xs font-semibold text-slate-950 shadow-lg ring-1 ring-amber-400/50 backdrop-blur transition hover:bg-amber-400 disabled:opacity-60"
                title="Generar ruta de crucero"
              >
                {cruiseLoading ? "..." : "Crucero"}
              </button>
            )}
          </div>

          {/* ── Popup card ── */}
          {popup && (
            <div className="absolute bottom-16 left-3 right-3 z-10 md:bottom-4 md:left-auto md:right-20">
              <SegmentPopup data={popup} onClose={() => setPopup(null)} />
            </div>
          )}

          {/* ── Cruise panel: desktop = top-right floating, mobile = bottom sheet ── */}
          {showCruise && (
            <>
              {/* Desktop */}
              <div className="absolute right-20 top-4 z-20 hidden md:block">
                <CruisePanel result={cruiseResult} onClose={dismissCruise} onSelectionChange={handleCruiseSelectionChange} />
              </div>
              {/* Mobile: overlay sheet */}
              <div className="absolute inset-x-0 bottom-0 z-20 md:hidden">
                <CruisePanel result={cruiseResult} onClose={dismissCruise} onSelectionChange={handleCruiseSelectionChange} />
              </div>
            </>
          )}
        </div>
      </main>

      {/* ── Mobile bottom bar (hidden when cruise panel is open) ── */}
      {!showCruise && (
        <div className="shrink-0 md:hidden" style={{ paddingBottom: "var(--sab)" }}>
          <BottomBar
            onLocate={handleLocate}
            onPin={handlePin}
            onRadius={handleRadius}
            onCruise={handleCruise}
            activeRadius={activeRadius}
            hasCenter={!!radiusCenter}
            hasPin={!!pinPos}
            cruiseLoading={cruiseLoading}
          />
        </div>
      )}
    </div>
  );
};

export default App;
