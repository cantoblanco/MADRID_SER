import React, { useCallback, useEffect, useRef, useState } from "react";
import { combinedSearch, type SearchResult } from "../utils/search";

type Props = {
  onSelect: (result: SearchResult) => void;
};

export const SearchBar: React.FC<Props> = ({ onSelect }) => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const doSearch = useCallback((q: string) => {
    if (!q.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }
    combinedSearch(q).then((r) => {
      setResults(r);
      setOpen(r.length > 0);
      setActiveIdx(-1);
    });
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => doSearch(val), 250);
  };

  const handleSelect = (r: SearchResult) => {
    setQuery(r.label);
    setOpen(false);
    onSelect(r);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      handleSelect(results[activeIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-1.5 ring-1 ring-slate-700">
        <svg className="h-4 w-4 shrink-0 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
        </svg>
        <input
          className="h-7 flex-1 bg-transparent text-sm text-slate-50 placeholder:text-slate-400 focus:outline-none"
          placeholder="Buscar calle, dirección o lugar..."
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(""); setResults([]); setOpen(false); }}
            className="text-slate-400 hover:text-slate-200"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="absolute left-0 right-0 z-50 mt-1 max-h-72 overflow-y-auto rounded-lg bg-slate-800 py-1 shadow-xl ring-1 ring-slate-700">
          {results.map((r, i) => (
            <li
              key={r.id}
              className={`flex cursor-pointer items-start gap-2 px-3 py-2 text-sm ${
                i === activeIdx ? "bg-slate-700" : "hover:bg-slate-700/60"
              }`}
              onMouseDown={() => handleSelect(r)}
              onMouseEnter={() => setActiveIdx(i)}
            >
              <span className={`mt-0.5 shrink-0 rounded px-1 py-0.5 text-[10px] font-bold uppercase leading-none ${
                r.type === "street"
                  ? "bg-blue-500/20 text-blue-300"
                  : "bg-amber-500/20 text-amber-300"
              }`}>
                {r.type === "street" ? "SER" : "Lugar"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-slate-100">{r.label}</div>
                <div className="truncate text-xs text-slate-400">{r.sublabel}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
