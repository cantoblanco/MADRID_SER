import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
vi.mock("maplibre-gl", () => ({ default: { Map: class { constructor() { throw new Error("WebGL unavailable"); } } } }));
import App from "../src/App";
import { translate } from "../src/i18n";
beforeEach(()=>localStorage.clear());afterEach(cleanup);
describe("Chinese default / Spanish optional",()=>{
 it("defaults to Chinese regardless of browser language",()=>{
  render(<App/>);expect(screen.getByRole("combobox",{name:"搜索目的地"})).toBeTruthy();expect(screen.getByText("先告诉我，你要去哪里？")).toBeTruthy();expect(document.documentElement.lang).toBe("zh-CN");
 });
 it("switches to Spanish and remembers the explicit choice on remount",()=>{
  const view=render(<App/>);fireEvent.click(screen.getByRole("button",{name:"切换语言 / Cambiar idioma"}));
  expect(screen.getByRole("combobox",{name:"Buscar destino"})).toBeTruthy();expect(document.documentElement.lang).toBe("es");
  view.unmount();render(<App/>);expect(screen.getByRole("combobox",{name:"Buscar destino"})).toBeTruthy();
 });
 it("translates previously stored errors when switching languages",()=>{
  const chinese=translate("zh","GPS no disponible. Introduce una salida manual.");expect(chinese).toBe("无法使用 GPS，请设置手动起点。");expect(translate("es",chinese)).toBe("GPS no disponible. Introduce una salida manual.");
 });
 it("keeps street names intact but translates address metadata",()=>{
  expect(translate("zh","Recoletos · Madrid · Portal aproximado")).toBe("Recoletos · Madrid · 门牌大致位置");
  expect(translate("zh","Calle de Alcalá, 79")).toBe("Calle de Alcalá, 79");
 });
});
