import { useLanguage } from "../i18n";
import React from "react";

export type PopupData = {
  streetDisplay: string;
  zone: string;
  spaces: number;
  distrito: string;
  barrio: string;
  nearestMeter: number | null;
};

type Props = {
  data: PopupData;
  onClose: () => void;
};

const ZONE_LABELS: Record<string, { label: string; cls: string }> = {
  blue: { label: "Zona Azul", cls: "text-blue-400" },
  green: { label: "Zona Verde", cls: "text-green-400" },
  other: { label: "Alta Rotación", cls: "text-orange-400" },
};

export const SegmentPopup: React.FC<Props> = ({ data, onClose }) => {
    const { t } = useLanguage();
  const z = ZONE_LABELS[data.zone] || { label: data.zone, cls: "text-slate-300" };

  return (
    <div className="pointer-events-auto w-full max-w-sm rounded-xl bg-slate-900/95 p-3.5 text-xs text-slate-50 shadow-2xl ring-1 ring-slate-700 backdrop-blur md:w-72">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="text-sm font-semibold leading-snug">{data.streetDisplay}</div>
        <button type="button" onClick={onClose} className="shrink-0 text-slate-400 hover:text-slate-200">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="space-y-1.5">
        <Row label={t("Tipo de zona")} value={<span className={z.cls}>{t(z.label)}</span>} />
        <Row label={t("Plazas")} value={String(data.spaces)} />
        <Row label={t("Distrito")} value={data.distrito} />
        <Row label={t("Barrio")} value={data.barrio} />
        <Row
          label={t("Parquímetro más cercano")}
          value={data.nearestMeter != null ? `${data.nearestMeter} m` : "—"}
        />
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex justify-between gap-3">
    <span className="text-slate-400">{label}</span>
    <span className="text-right font-medium">{value}</span>
  </div>
);
