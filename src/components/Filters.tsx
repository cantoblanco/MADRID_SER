import { useLanguage } from "../i18n";
import React from "react";

export type FilterState = {
  blue: boolean;
  green: boolean;
  other: boolean;
  meters: boolean;
};

type Props = {
  filters: FilterState;
  onChange: (f: FilterState) => void;
};

const ITEMS: { key: keyof FilterState; label: string; color: string }[] = [
  { key: "blue", label: "Zona Azul", color: "bg-blue-500" },
  { key: "green", label: "Zona Verde", color: "bg-green-500" },
  { key: "other", label: "Alta Rotación / Otros", color: "bg-orange-400" },
  { key: "meters", label: "Parquímetros", color: "bg-yellow-400" },
];

export const FiltersPanel: React.FC<Props> = ({ filters, onChange }) => {
    const { t } = useLanguage();
  const toggle = (key: keyof FilterState) => {
    onChange({ ...filters, [key]: !filters[key] });
  };

  return (
    <div className="flex flex-col gap-3 text-xs text-slate-100">
      <h2 className="text-sm font-semibold">{t("Filtros")}</h2>
      <div className="space-y-2">
        {ITEMS.map(({ key, label, color }) => (
          <label key={key} className="flex cursor-pointer items-center gap-2.5">
            <span className={`inline-block h-3 w-3 rounded-sm ${filters[key] ? color : "bg-slate-600"}`} />
            <input
              type="checkbox"
              className="sr-only"
              checked={filters[key]}
              onChange={() => toggle(key)}
            />
            <span className={filters[key] ? "text-slate-100" : "text-slate-500 line-through"}>
              {t(label)}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
};
