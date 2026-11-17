import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { readStored, writeStored } from "./utils/storage";
import zh from "./locales/zh.json";
export type Language = "zh" | "es";
const dictionary: Record<string, string> = zh;
const reverse = new Map(Object.entries(dictionary).map(([es, cn]) => [cn, es]));
export function translate(language: Language, text: string): string {
  const trimmed = text.trim(), canonical = reverse.get(trimmed) || trimmed;
  let value = language === "zh" ? dictionary[canonical] || canonical : canonical;
  if (language === "zh" && value === canonical && canonical.includes(" · ")) value = canonical.split(" · ").map((s) => dictionary[s] || s).join(" · ");
  return `${text.match(/^\s*/)?.[0] || ""}${value}${text.match(/\s*$/)?.[0] || ""}`;
}
const Context = createContext({ language: "zh" as Language, setLanguage: (_value: Language) => {}, t: (text: string) => translate("zh", text) });
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => readStored<string>("ser-language", "zh") === "es" ? "es" : "zh");
  useEffect(() => { writeStored("ser-language", language); document.documentElement.lang = language === "zh" ? "zh-CN" : "es"; document.title = language === "zh" ? "马德里 SER 停车巡航" : "SER Madrid · Crucero de aparcamiento"; }, [language]);
  const value = useMemo(() => ({ language, setLanguage, t: (text: string) => translate(language, text) }), [language]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useLanguage = () => useContext(Context);
