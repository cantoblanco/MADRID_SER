import React, { useState, useMemo } from "react";
import { type CruiseStop, type CruiseResult, buildGoogleMapsUrl, buildWazeUrl } from "../utils/cruise";

type Props = {
  result: CruiseResult;
  onClose: () => void;
  onSelectionChange: (selectedStops: CruiseStop[]) => void;
};

const ZONE_COLORS: Record<string, string> = {
  blue: "#3b82f6",
  green: "#16a34a",
  other: "#f97316",
};

const ZONE_SHORT: Record<string, string> = {
  blue: "Azul",
  green: "Verde",
  other: "A.R.",
};

export const CruisePanel: React.FC<Props> = ({ result, onClose, onSelectionChange }) => {
  const { stops, drivingDistanceKm, drivingTimeMins, optimized } = result;

  const [selected, setSelected] = useState<Set<number>>(() => new Set(stops.map((_, i) => i)));

  const selectedStops = useMemo(
    () => stops.filter((_, i) => selected.has(i)),
    [stops, selected],
  );

  const toggle = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      const newSelected = stops.filter((_, i) => next.has(i));
      onSelectionChange(newSelected);
      return next;
    });
  };

  const selectAll = () => {
    const all = new Set(stops.map((_, i) => i));
    setSelected(all);
    onSelectionChange(stops);
  };

  const selectNone = () => {
    setSelected(new Set());
    onSelectionChange([]);
  };

  const googleUrl = buildGoogleMapsUrl(selectedStops);
  const wazeUrl = buildWazeUrl(selectedStops);
  const totalSpaces = selectedStops.reduce((s, st) => s + st.totalSpaces, 0);

  return (
    <div className="pointer-events-auto flex max-h-[55dvh] w-full flex-col rounded-t-xl bg-slate-900/95 text-xs text-slate-50 shadow-2xl ring-1 ring-slate-700 backdrop-blur md:max-h-[60vh] md:w-96 md:rounded-xl md:rounded-t-xl" style={{ paddingBottom: "var(--sab)" }}>
      {/* Header */}
      <div className="border-b border-slate-700/60 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold">Ruta de crucero</h2>
            {optimized && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                OSRM
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="mt-1 flex items-center justify-between">
          <span className="text-slate-400">
            {selectedStops.length}/{stops.length} sel. · {totalSpaces} plazas
            {drivingTimeMins > 0 && ` · ${drivingTimeMins} min · ${drivingDistanceKm} km`}
          </span>
          <div className="flex gap-1.5">
            <button type="button" onClick={selectAll} className="text-[10px] text-amber-400 hover:underline">
              Todos
            </button>
            <button type="button" onClick={selectNone} className="text-[10px] text-slate-500 hover:underline">
              Ninguno
            </button>
          </div>
        </div>
      </div>

      {/* Stops list */}
      <div className="flex-1 overflow-y-auto px-2 py-1">
        {stops.map((stop, i) => (
          <StopRow
            key={`${stop.streetDisplay}-${stop.distrito}-${i}`}
            stop={stop}
            index={i}
            checked={selected.has(i)}
            onToggle={() => toggle(i)}
          />
        ))}
      </div>

      {/* Actions */}
      <div className="border-t border-slate-700/60 px-4 py-3">
        <div className="flex gap-2">
          <a
            href={selectedStops.length > 0 ? googleUrl : undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
              selectedStops.length > 0
                ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                : "pointer-events-none bg-slate-700 text-slate-500"
            }`}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z" />
            </svg>
            Maps ({selectedStops.length})
          </a>
          <a
            href={selectedStops.length > 0 ? wazeUrl : undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
              selectedStops.length > 0
                ? "bg-[#33ccff] text-slate-950 hover:bg-[#5dd8ff]"
                : "pointer-events-none bg-slate-700 text-slate-500"
            }`}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.26 2 11.38c0 2.55 1.14 4.86 2.97 6.55-.15 1.83-1.1 3.17-1.13 3.2a.5.5 0 00.43.75c2.14 0 3.78-.97 4.68-1.73.98.28 2.03.43 3.13.43 5.52 0 10-4.26 10-9.38S17.52 2 12 2zm-3 13a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm6 0a1.5 1.5 0 110-3 1.5 1.5 0 010 3z" />
            </svg>
            Waze
          </a>
        </div>
        <p className="mt-2 text-center text-[10px] leading-tight text-slate-500">
          {optimized
            ? "Ruta optimizada (vías reales, sentidos únicos)."
            : "Ruta de referencia."}
          {" "}Maps: todas las seleccionadas. Waze: navega a la 1ª seleccionada.
        </p>
      </div>
    </div>
  );
};

type StopRowProps = {
  stop: CruiseStop;
  index: number;
  checked: boolean;
  onToggle: () => void;
};

const StopRow: React.FC<StopRowProps> = ({ stop, index, checked, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${
      checked ? "bg-slate-800/60" : "opacity-40 hover:opacity-70"
    }`}
  >
    {/* Checkbox */}
    <span
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[8px] font-bold ${
        checked
          ? "border-amber-500 bg-amber-500 text-black"
          : "border-slate-600 bg-transparent text-transparent"
      }`}
    >
      ✓
    </span>

    {/* Number badge */}
    <span
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-black"
      style={{ background: checked ? "#f59e0b" : "#475569" }}
    >
      {index + 1}
    </span>

    {/* Info */}
    <div className="min-w-0 flex-1">
      <div className="truncate text-xs font-medium leading-tight">{stop.streetDisplay}</div>
      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
        <span>{stop.distanceM}m</span>
        <span>·</span>
        <span>{stop.totalSpaces}p</span>
        <span className="flex items-center gap-0.5">
          {stop.zones.map((z) => (
            <span
              key={z}
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: ZONE_COLORS[z] }}
              title={ZONE_SHORT[z]}
            />
          ))}
        </span>
      </div>
    </div>
  </button>
);
