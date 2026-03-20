import React from "react";

type Props = {
  onLocate: () => void;
  onPin: () => void;
  onRadius: (minutes: 5 | 10) => void;
  onCruise: () => void;
  activeRadius: 5 | 10 | null;
  hasCenter: boolean;
  hasPin: boolean;
  cruiseLoading: boolean;
};

export const BottomBar: React.FC<Props> = ({
  onLocate,
  onPin,
  onRadius,
  onCruise,
  activeRadius,
  hasCenter,
  hasPin,
  cruiseLoading,
}) => {
  const showCruise = hasCenter && activeRadius;

  return (
    <div className="border-t border-slate-800 bg-slate-900/95 px-3 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-1">
        <button
          type="button"
          onClick={onLocate}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-800 px-1.5 py-2 text-[11px] font-medium text-slate-50 hover:bg-slate-700"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 0v4m0-4h4m-4 0H8m13 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          GPS
        </button>
        <button
          type="button"
          onClick={onPin}
          className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[11px] font-medium transition ${
            hasPin ? "bg-red-500 text-white" : "bg-slate-800 text-slate-50 hover:bg-slate-700"
          }`}
        >
          <svg className="h-3.5 w-3.5" fill={hasPin ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z" />
          </svg>
          {hasPin ? "Quitar" : "Pin"}
        </button>
        <button
          type="button"
          onClick={() => onRadius(5)}
          disabled={!hasCenter}
          className={`flex-1 rounded-lg px-1.5 py-2 text-[11px] font-medium transition ${
            activeRadius === 5
              ? "bg-emerald-500 text-slate-950"
              : hasCenter
                ? "bg-slate-800 text-slate-50 hover:bg-slate-700"
                : "bg-slate-800/50 text-slate-500"
          }`}
        >
          5 min
        </button>
        <button
          type="button"
          onClick={() => onRadius(10)}
          disabled={!hasCenter}
          className={`flex-1 rounded-lg px-1.5 py-2 text-[11px] font-medium transition ${
            activeRadius === 10
              ? "bg-emerald-500 text-slate-950"
              : hasCenter
                ? "bg-slate-800 text-slate-50 hover:bg-slate-700"
                : "bg-slate-800/50 text-slate-500"
          }`}
        >
          10 min
        </button>
        {showCruise && (
          <button
            type="button"
            onClick={onCruise}
            disabled={cruiseLoading}
            className="flex-1 rounded-lg bg-amber-500 px-1.5 py-2 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            {cruiseLoading ? "..." : "Crucero"}
          </button>
        )}
      </div>
    </div>
  );
};
