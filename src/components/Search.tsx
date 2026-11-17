import { useLanguage } from "../i18n";
import React, { useEffect, useRef, useState } from "react";
import { searchLocal, searchPhoton, mergeResults, type SearchResult } from "../utils/search";

export const SearchBar: React.FC<{ onSelect: (result: SearchResult) => void; disabled?: boolean }> = ({ onSelect, disabled }) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const version = useRef(0), wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const revision = ++version.current;
    const controller = new AbortController();
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      if (!query.trim()) { setLoading(false); setResults([]); return; }
      setLoading(true); setMessage(""); setActive(-1);
      let local: SearchResult[] = [];
      const localTask = searchLocal(query).then((r) => {
        local = r;
        if (revision === version.current) setResults(r);
      }).catch(() => {});
      deadline = setTimeout(() => controller.abort(), 7000);
      try {
        const remote = await searchPhoton(query, controller.signal);
        await localTask;
        if (revision === version.current) {
          const merged = mergeResults(local, remote); setResults(merged);
          setMessage(merged.length ? t("Confirma el portal o el punto antes de planificar.") : t("Sin coincidencias. Prueba calle y número, otro nombre o coordenadas latitud, longitud."));
        }
      } catch {
        await localTask;
        if (revision === version.current) setMessage(t("El buscador de lugares no responde. Mostramos coincidencias SER; también puedes elegir un punto en el mapa."));
      } finally {
        clearTimeout(deadline);
        if (revision === version.current) setLoading(false);
      }
    }, 350);
    return () => { ++version.current; clearTimeout(timer); clearTimeout(deadline); controller.abort(); };
  }, [query, attempt]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrapper.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close);
  }, []);
  const select = (r: SearchResult) => { ++version.current; setOpen(false); setLoading(false); onSelect(r); };
  return <div ref={wrapper} className="relative w-full">
    <div className="flex items-center gap-2 rounded-xl bg-slate-800 px-3 ring-1 ring-slate-600 focus-within:ring-emerald-400">
      <span aria-hidden="true">⌕</span>
      <input disabled={disabled} aria-label={t("Buscar destino")} role="combobox" aria-expanded={open} aria-controls="destination-results" aria-autocomplete="list" aria-activedescendant={active >= 0 ? `destination-${active}` : undefined}
        className="min-h-[48px] min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-slate-400 focus:outline-none" placeholder={t("¿Adónde vas? Calle, número o lugar")} value={query}
        onChange={(e) => { ++version.current; setQuery(e.target.value); setResults([]); setLoading(!!e.target.value.trim()); setMessage(""); setOpen(true); }}
        onFocus={() => { setOpen(true); setAttempt((n) => n + 1); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          if (e.key === "Enter" && results.length) { e.preventDefault(); select(results[Math.max(0, active)]); }
        }} />
      {query && <button aria-label={t("Borrar búsqueda")} className="min-h-[44px] px-2 text-slate-300" onClick={() => { ++version.current; setQuery(""); setResults([]); setMessage(""); setLoading(false); }}>×</button>}
    </div>
    {open && query.trim() && <div className="absolute inset-x-0 top-full z-50 mt-2 max-h-[55dvh] overflow-y-auto rounded-xl border border-slate-600 bg-slate-900 shadow-2xl">
      <ul id="destination-results" role="listbox">{results.map((r, i) => <li id={`destination-${i}`} role="option" aria-selected={active === i} key={r.id}>
        <button className={`w-full px-4 py-3 text-left ${active === i ? "bg-slate-700" : "hover:bg-slate-800"}`} onMouseEnter={() => setActive(i)} onClick={() => select(r)}>
          <div className="font-semibold text-white">{r.label}</div><div className="mt-1 text-xs text-slate-400">{t(r.sublabel)}</div>
        </button></li>)}</ul>
      <div role="status" className="px-4 py-3 text-xs text-slate-300">{loading ? t("Buscando direcciones y lugares…") : t(message) || t("Introduce una calle y, si lo sabes, el número.")}</div>
    </div>}
  </div>;
};
