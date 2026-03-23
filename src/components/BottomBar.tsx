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
      <div className="mx-auto flex max-w-lg items-center gap-1.5">
        <Btn onClick={onLocate}>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 0v4m0-4h4m-4 0H8m13 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>GPS</span>
        </Btn>

        <Btn
          onClick={onPin}
          active={hasPin}
          activeCls="bg-red-500 text-white"
        >
          <svg className="h-4 w-4" fill={hasPin ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z" />
          </svg>
          <span>{hasPin ? "Quitar" : "Pin"}</span>
        </Btn>

        <Btn
          onClick={() => onRadius(5)}
          disabled={!hasCenter}
          active={activeRadius === 5}
          activeCls="bg-emerald-500 text-slate-950"
        >
          5 min
        </Btn>

        <Btn
          onClick={() => onRadius(10)}
          disabled={!hasCenter}
          active={activeRadius === 10}
          activeCls="bg-emerald-500 text-slate-950"
        >
          10 min
        </Btn>

        {showCruise && (
          <button
            type="button"
            onClick={onCruise}
            disabled={cruiseLoading}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-amber-500 px-2 text-xs font-semibold text-slate-950 transition active:bg-amber-400 disabled:opacity-60"
          >
            {cruiseLoading ? "..." : "Crucero"}
          </button>
        )}
      </div>
    </div>
  );
};

type BtnProps = {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  activeCls?: string;
  children: React.ReactNode;
};

const Btn: React.FC<BtnProps> = ({ onClick, disabled, active, activeCls, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-medium transition ${
      active && activeCls
        ? activeCls
        : disabled
          ? "bg-slate-800/50 text-slate-500"
          : "bg-slate-800 text-slate-50 active:bg-slate-700"
    }`}
  >
    {children}
  </button>
);
