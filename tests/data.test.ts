import { beforeAll, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { loadData } from "../src/utils/dataLoader";
import { searchLocal } from "../src/utils/search";
const bytes = (name: string) => {
  const b = readFileSync(`${process.cwd()}/src/data/${name}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => bytes(String(url).includes("218228") ? "218228-1-ser-calles-csv.csv" : "300481-1-ser-parquimetros-csv.csv") })));
});
describe("Bundled Madrid data and address regression", () => {
  it("decodes Spanish names without replacement characters and preserves house numbers", async () => {
    const data = await loadData();
    expect(data.addresses.length).toBeGreaterThan(10000);
    expect(data.streets.some((s) => s.streetDisplay.includes("\ufffd"))).toBe(false);
    expect(data.addresses.some((s) => s.houseNumber === "79" && s.streetDisplay.includes("Alcala"))).toBe(true);
  });
  const samples = [
    ["Calle de Alcalá 79", "79"], ["Goya 23", "23"], ["Serrano 129", "129"], ["Príncipe de Vergara 195", "195"],
    ["Fuencarral 94", "94"], ["Ayala 4", "4"], ["Velázquez 35", "35"], ["Atocha 22", "22"],
    ["C/ Alcala 79", "79"], ["C/ Goya 23 Madrid", "23"], ["calle de velazquez 35", "35"], ["CALLE DE ATOCHA 22", "22"],
  ];
  it.each(samples)("finds the door within top 3: %s", async (query, door) => {
    const results = await searchLocal(query);
    expect(results.slice(0, 3).some((r) => r.precision === "address" && r.label.endsWith(`, ${door}`))).toBe(true);
  });
  it.each(["Calle Inventada Zzzzy 987", "zxqvkj 123", "", "   "])("does not invent an exact address for %s", async (q) => {
    expect((await searchLocal(q)).filter((r) => r.precision === "address")).toHaveLength(0);
  });
  it.each(["Alcalá", "Calle de Goya", "Serrano", "Velázquez"])("labels an incomplete address as street-wide: %s", async (q) => {
    const result = await searchLocal(q); expect(result[0].precision).toBe("street");
  });
});
