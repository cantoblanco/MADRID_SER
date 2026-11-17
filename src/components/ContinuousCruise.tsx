import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildGoogleMapsUrl, type CruiseResult, type CruiseInstruction } from "../utils/cruise";
import { routeIndex, locateOnRoute } from "../utils/cruiseProgress";
import { useLanguage } from "../i18n";

export function instructionText(i: CruiseInstruction, t: (s: string) => string) {
  if (i.type === "arrive") return t("Punto de aparcamiento alcanzado. Continúa por el recorrido.");
  if (i.type.startsWith("exit") && (i.type.includes("roundabout") || i.type.includes("rotary"))) return t("Sal de la rotonda") + (i.name ? ` · ${i.name}` : "");
  if ((i.type.includes("roundabout") || i.type === "rotary") && i.exit) return `${t("En la rotonda, toma la salida")} ${i.exit}${i.name ? ` · ${i.name}` : ""}`;
  const turn = i.modifier || "straight";
  const action = i.type.includes("roundabout") || i.type === "rotary" ? t("Entra en la rotonda") :
    ({ left: t("Gira a la izquierda"), right: t("Gira a la derecha"), "slight left": t("Mantente a la izquierda"), "slight right": t("Mantente a la derecha"), "sharp left": t("Gira cerrado a la izquierda"), "sharp right": t("Gira cerrado a la derecha"), uturn: t("Cambio de sentido"), straight: t("Sigue recto") } as Record<string, string>)[turn] || t("Continúa");
  return i.name ? `${action} · ${i.name}` : action;
}
export const ContinuousCruise: React.FC<{ onExternalNavigate?: () => void; stopToken?: number; result: CruiseResult; onPosition?: (p: [number, number]) => void; onActive: (active: boolean) => void }> = ({ result, onPosition, onActive, stopToken, onExternalNavigate }) => {
  const { t, language } = useLanguage();
  const [active, setActive] = useState(false), [message, setMessage] = useState(""), [progress, setProgress] = useState(0);
  const [indexStep, setIndexStep] = useState(0), [muted, setMuted] = useState(false);
  const watch = useRef<number | null>(null), position = useRef(0), lastSpoken = useRef(-1), errors = useRef(0);
  const speechRef = useRef({ t, language, muted }); speechRef.current = { t, language, muted };
  const onPositionRef = useRef(onPosition); onPositionRef.current = onPosition;
  const index = useMemo(() => routeIndex(result.routeGeoJson?.geometry.coordinates || [], result.instructions || []), [result]);
  const stop = () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); watch.current = null; setActive(false); onActive(false); window.speechSynthesis?.cancel(); };
  useEffect(() => { if (stopToken) stop(); }, [stopToken]);
  const speak = (text: string) => {
    if (speechRef.current.muted || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    window.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text); utterance.lang = speechRef.current.language === "zh" ? "zh-CN" : "es-ES"; window.speechSynthesis.speak(utterance);
  };
  useEffect(() => {
    if (!active) return;
    let wake: { release: () => Promise<void> } | undefined; let disposed = false;
    (navigator as any).wakeLock?.request("screen").then((lock: any) => { if (disposed) lock.release().catch(() => {}); else wake = lock; }).catch(() => {});
    const visibility = () => { if (document.hidden) setMessage("La navegación web requiere la pantalla activa. Vuelve a la app para reanudar; no garantizamos avisos en segundo plano."); };
    document.addEventListener("visibilitychange", visibility);
    return () => { disposed = true; wake?.release().catch(() => {}); document.removeEventListener("visibilitychange", visibility); };
  }, [active]);
  useEffect(() => () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); window.speechSynthesis?.cancel(); }, []);
  const start = () => {
    if (!result.optimized || !index.steps.length || !index.total) { setMessage("Elige la navegación por voz de la app externa: la ruta web todavía no está verificada."); return; }
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") { setMessage("Este navegador no ofrece voz. Usa Google Maps para recibir indicaciones habladas."); return; }
    if (!navigator.geolocation) { setMessage("GPS no disponible. No se puede iniciar el crucero continuo."); return; }
    if (!index.steps.length || !index.total) { setMessage("No hay instrucciones verificadas para este recorrido."); return; }
    position.current = 0; lastSpoken.current = -1; errors.current = 0; setProgress(0); setIndexStep(0); setMessage("");
    // Prime browser speech in the user's gesture, before waiting for GPS.
    speak(t("Crucero iniciado. Pasaremos por todos los puntos sin confirmar cada parada."));
    setActive(true); onActive(true);
    watch.current = navigator.geolocation.watchPosition((p) => {
      if (p.coords.accuracy > 60) { setMessage("Señal GPS imprecisa. No avanzamos al siguiente punto hasta recuperar precisión."); return; }
      const coordinate: [number, number] = [p.coords.longitude, p.coords.latitude];
      onPositionRef.current?.(coordinate);
      const match = locateOnRoute(index, coordinate, position.current);
      if (match.distance > 65) {
        errors.current += 1;
        if (errors.current === 3) speak(speechRef.current.t("Te has alejado del recorrido. Detente en un lugar seguro antes de recalcular."));
        setMessage("Fuera del recorrido. No damos giros incorrectos: detente en un lugar seguro antes de recalcular."); return;
      }
      errors.current = 0; setMessage(""); position.current = match.progress; setProgress(match.progress);
      // Upcoming maneuver includes an advance cue; intermediate arrivals never pause the GPS watch.
      let step = index.steps.findIndex((s) => s.progress >= match.progress - 12 && s.instruction.type !== "arrive" && s.instruction.type !== "depart");
      if (step < 0) step = index.steps.length - 1;
      setIndexStep(step);
      const upcoming = index.steps[step];
      if (upcoming && step !== lastSpoken.current && upcoming.progress - match.progress <= 90) { lastSpoken.current = step; speak(instructionText(upcoming.instruction, speechRef.current.t)); }
      if (index.total - match.progress < 25 && match.distance < 30) { stop(); speak(speechRef.current.t("Recorrido terminado. Si no has encontrado sitio, detente para elegir un nuevo plan.")); setMessage("Recorrido completado. No se han confirmado plazas libres."); }
    }, () => { setMessage("No podemos seguir tu posición. Revisa los permisos de GPS; el recorrido no avanza sin señal."); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 });
  };
  const current = index.steps[indexStep];
  return <section className="rounded-xl border border-emerald-600 bg-emerald-950/30 p-4" aria-label={t("Crucero continuo")}>
    <h3 className="font-bold">{t("Crucero continuo")}</h3>
    {!active ? <>
      {result.stops.length > 0 && <a className="action-primary mt-3 w-full" onClick={() => { stop(); onExternalNavigate?.(); }} href={buildGoogleMapsUrl(result.stops)}>{t("Navegación por voz en una app externa")}</a>}
      <button className="action-secondary mt-2 w-full" onClick={start}>{t("Probar voz dentro de esta web")}</button>
      <p className="mt-2 text-xs text-slate-400">{t("La navegación principal se abre en Google Maps. La voz web es opcional y no bloquea la salida a la app.")}</p>
    </> : <>
      <p className="mt-3 text-lg font-semibold" role="status">{current ? instructionText(current.instruction, t) : t("Continúa")}</p>
      <p className="mt-1 text-sm">{Math.round(progress)} / {Math.round(index.total)} {t("m recorridos")}</p>
      <div className="mt-3 flex gap-2"><button className="action-secondary" onClick={() => { setMuted(!muted); window.speechSynthesis?.cancel(); }}>{t(muted ? "Activar voz" : "Silenciar")}</button><button className="action-secondary" onClick={stop}>{t("Terminar crucero")}</button></div>
    </>}
    {message && <p role="status" className="mt-2 text-xs text-amber-200">{t(message)}</p>}
    <p className="mt-2 text-xs text-slate-400">{t("Avanza automáticamente al pasar por cada punto. Mantén esta página en primer plano y la pantalla encendida; el navegador puede suspender GPS o voz al bloquearla. Si te desvías, detente antes de recalcular.")}</p>
  </section>;
};
