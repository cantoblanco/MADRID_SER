import React from "react";
import { type CruiseResult, type CruiseStop, buildGoogleMapsUrl, buildWazeUrl } from "../utils/cruise";

export const CruisePanel: React.FC<{
  result: CruiseResult; origin: [number, number] | null; loading: boolean;
  onSkip: (stop: CruiseStop) => void; onPark: (stop: CruiseStop) => void;
}> = ({ result, origin, loading, onSkip, onPark }) => <section aria-label="Candidatos de aparcamiento" className="space-y-3">
  <div className="flex items-center justify-between"><h2 className="font-bold">{result.optimized ? "Tu recorrido corto" : "Cerca de tu destino"}</h2>
    {result.optimized && <span className="text-xs text-emerald-300">≈ {result.drivingTimeMins} min · {result.drivingDistanceKm} km</span>}</div>
  <p role="status" className="text-xs leading-relaxed text-slate-400">{loading ? "Actualizando candidatos y recorrido…" : result.message}</p>
  {result.stops.map((stop, i) => <article key={stop.id} className={`rounded-xl border p-3 ${i === 0 ? "border-emerald-700 bg-emerald-950/30" : "border-slate-700 bg-slate-800/40"}`}>
    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">{i === 0 ? "Empieza aquí" : `Alternativa ${i}`}</div>
    <h3 className="font-semibold">{stop.streetDisplay}</h3>
    <p className="mt-1 text-xs text-slate-300">{stop.distanceM} m en línea recta al destino · {stop.zones.map((z) => ({ blue: "Azul", green: "Verde", other: "Otra zona" })[z]).join(" / ")}</p>
    <p className="mt-1 text-xs text-slate-400">{stop.totalSpaces} plazas registradas en este punto · ocupación desconocida</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <a className="action-primary" aria-disabled={loading} onClick={(e) => { if (loading) e.preventDefault(); }} href={loading ? undefined : buildGoogleMapsUrl([stop], origin)} target="_blank" rel="noopener noreferrer">{i === 0 ? "Navegar a este punto" : "Maps"}</a>
      <a className="action-secondary" aria-disabled={loading} onClick={(e) => { if (loading) e.preventDefault(); }} href={loading ? undefined : buildWazeUrl([stop])} target="_blank" rel="noopener noreferrer">Waze</a>
      <button className="action-secondary" disabled={loading} onClick={() => onSkip(stop)}>Sin sitio · saltar</button>
      <button className="action-secondary" disabled={loading} onClick={() => onPark(stop)}>He aparcado</button>
    </div>
  </article>)}
  <p className="text-[11px] leading-relaxed text-slate-500">Cada enlace navega a un único punto aproximado, no a una plaza libre ni a la línea completa. Comprueba señalización, horario, permanencia y autorización de tu vehículo.</p>
</section>;
