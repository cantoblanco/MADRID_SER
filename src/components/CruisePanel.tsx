import React, { useState } from "react";
import { type CruiseResult, type CruiseStop, buildGoogleMapsUrl, buildWazeUrl } from "../utils/cruise";
import { ContinuousCruise } from "./ContinuousCruise";
import { useLanguage } from "../i18n";

export const CruisePanel: React.FC<{
  result: CruiseResult; origin: [number, number] | null; loading: boolean; active?: boolean;
  onSkip: (stop: CruiseStop) => void; onPark: (stop: CruiseStop) => void;
  externalRequestEpoch?: number; onSite?: boolean; onExternalNavigate?: (stops: CruiseStop[]) => void;
  onCruiseActive?: (active: boolean) => void; onVehiclePosition?: (p: [number, number]) => void;
}> = ({ result, origin, loading, active, onSkip, onPark, onCruiseActive, onVehiclePosition, onExternalNavigate, onSite, externalRequestEpoch }) => {
  const { t } = useLanguage();
  const [externalEpoch, setExternalEpoch] = useState(0);
  const multiReady = result.stops.length > 0;
  return <section aria-label={t("Candidatos de aparcamiento")} className="space-y-3">
    <div className="flex items-center justify-between gap-2"><h2 className="font-bold">{t(result.optimized ? "Tu crucero completo" : "Cerca de tu destino")}</h2>
      {result.optimized && <span className="text-xs text-emerald-300">≈ {result.drivingTimeMins} {t("min")} · {result.drivingDistanceKm} {t("km")}</span>}</div>
    <p className="text-sm font-medium text-emerald-200">{result.stops.length} / {result.requestedStops || 6} {t("Punto de paso")}</p>
    <p role="status" className="text-xs leading-relaxed text-slate-400">{loading ? t("Actualizando candidatos y recorrido…") : t(result.message || "")}</p>
    <a className={`action-primary w-full ${multiReady ? "" : "opacity-50"}`} aria-disabled={!multiReady} onClick={(e) => { if (!multiReady) e.preventDefault(); else { setExternalEpoch((n) => n + 1); onCruiseActive?.(false); onExternalNavigate?.(result.stops); } }} href={multiReady ? buildGoogleMapsUrl(result.stops) : undefined} rel="noopener noreferrer">{t(onSite ? "Iniciar crucero de aparcamiento en la app" : "Abrir todos los puntos en Google Maps")}</a>
    <p className="text-[11px] leading-relaxed text-slate-400">{t("Google Maps recibe todos los puntos en este orden. En navegador móvil admite hasta 3 puntos intermedios; para 5 o más destinos abre la app. Puede pedir continuar en las paradas y recalcula su propia línea.")}</p>
    {!result.optimized && <p className="text-xs text-amber-200">{t("La app externa puede navegar sin GPS ni optimización en esta web. Usará tu ubicación y calculará su propia ruta con estos puntos.")}</p>}
    <ContinuousCruise stopToken={externalEpoch + (externalRequestEpoch || 0)} result={result} onPosition={onVehiclePosition} onExternalNavigate={() => onExternalNavigate?.(result.stops)} onActive={(active) => { onCruiseActive?.(active); if (active) onExternalNavigate?.(result.stops); }} />
    <p className="text-[11px] text-slate-400">{t("El mínimo es cinco; si faltan puntos o tiempo lo indicamos, no inventamos plazas ni ocultamos paradas.")}</p>
    {result.stops.map((stop, i) => <article key={stop.id} className={`rounded-xl border p-3 ${i === 0 ? "border-emerald-700 bg-emerald-950/30" : "border-slate-700 bg-slate-800/40"}`}>
      <div className="mb-1 text-[11px] font-semibold text-emerald-300">{i + 1}. {t("Punto de paso")}</div>
      <h3 className="font-semibold">{stop.streetDisplay}</h3>
      <p className="mt-1 text-xs text-slate-300">{stop.distanceM} {t("m en línea recta al destino ·")} {stop.zones.map((z) => t(({ blue: "Azul", green: "Verde", other: "Otra zona" })[z])).join(" / ")}</p>
      <p className="mt-1 text-xs text-slate-400">{stop.totalSpaces} {t("plazas registradas en este punto · ocupación desconocida")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a className="action-secondary" aria-disabled={loading || active} onClick={(e) => { if (loading || active) e.preventDefault(); }} href={loading || active ? undefined : buildGoogleMapsUrl([stop], origin)} target="_blank" rel="noopener noreferrer">{t("Navegar a este punto")}</a>
        <a className="action-secondary" aria-disabled={loading || active} onClick={(e) => { if (loading || active) e.preventDefault(); }} href={loading || active ? undefined : buildWazeUrl([stop])} title={t("Waze solo admite el primer destino; no es un crucero de varias paradas.")} target="_blank" rel="noopener noreferrer">Waze</a>
        <button className="action-secondary" disabled={loading || active} onClick={() => onSkip(stop)}>{t("Sin sitio · saltar")}</button>
        <button className="action-secondary" disabled={loading} onClick={() => onPark(stop)}>{t("He aparcado")}</button>
      </div>
    </article>)}
    <p className="text-[11px] leading-relaxed text-slate-500">{t("Cada enlace individual navega a un punto aproximado. El botón superior exporta la secuencia completa.")}</p>
  </section>;
};
