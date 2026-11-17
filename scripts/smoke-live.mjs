// Optional live-service check. Uses existing public services; not part of every CI run.
import { createServer } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = String(input);
  if (url.includes('218228-1-ser-calles-csv.csv') || url.includes('300481-1-ser-parquimetros-csv.csv')) {
    const filename = url.includes('218228') ? '218228-1-ser-calles-csv.csv' : '300481-1-ser-parquimetros-csv.csv';
    return new Response(await readFile(new URL(`../src/data/${filename}`, import.meta.url)));
  }
  return nativeFetch(input, options);
};
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const results = { checkedAt: new Date().toISOString(), geocoding: [], routes: [] };
try {
  const { generateCruiseRoute, repeatedRoadRatio } = await server.ssrLoadModule('/src/utils/cruise.ts');
  const { searchPhoton } = await server.ssrLoadModule('/src/utils/search.ts');
  for (const query of ['Museo del Prado', 'Puerta del Sol', 'Hospital de la Princesa', 'Mercado de San Miguel']) {
    try { const r = await searchPhoton(query, AbortSignal.timeout(10000)); results.geocoding.push({ query, matches: r.slice(0, 3).map((r) => ({ label: r.label, center: r.center })) }); }
    catch(e) { results.geocoding.push({ query, error: e.message }); }
  }
  const cases = [
    ['Sol desde norte', [-3.7038,40.4168], [-3.704,40.423], null],
    ['Sol desde sur', [-3.7038,40.4168], [-3.704,40.411], null],
    ['Goya desde este', [-3.675,40.425], [-3.665,40.425], 270],
    ['Goya desde oeste', [-3.675,40.425], [-3.685,40.425], 90],
    ['Chamberi', [-3.697,40.435], [-3.706,40.438], null],
    ['Arguelles', [-3.717,40.432], [-3.725,40.435], null],
    ['Retiro', [-3.675,40.415], [-3.669,40.42], null],
    ['Lavapies', [-3.702,40.408], [-3.709,40.405], null],
    ['Fuera del presupuesto', [-3.7038,40.4168], [-3.60,40.48], null],
    ['Sin zonas seleccionadas', [-3.7038,40.4168], [-3.704,40.423], null],
  ];
  for (const [name, destination, origin, heading] of cases) {
    const r = await generateCruiseRoute(destination, 5, { origin, heading, filters: name === 'Sin zonas seleccionadas' ? { blue: false, green: false, other: false } : { blue: true, green: true, other: true }, signal: AbortSignal.timeout(45000) });
    const row = { name, destination, origin, optimized: r.optimized, stops: r.stops.map((s) => ({ label: s.streetDisplay, center: s.centroid, distanceM: s.distanceM })), minutes: r.drivingTimeMins, repetition: r.routeGeoJson ? repeatedRoadRatio(r.routeGeoJson.geometry.coordinates) : null, message: r.message };
    results.routes.push(row); console.log(JSON.stringify({ name, optimized: row.optimized, stops: row.stops.length, minutes: row.minutes, repetition: row.repetition }));
  }
  const output = process.argv[2] || '/tmp/madrid-ser-live-smoke.json';
  await writeFile(output, JSON.stringify(results, null, 2)); console.log(`Saved: ${output}`);
} finally { await server.close(); }
