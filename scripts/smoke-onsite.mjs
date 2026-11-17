import { createServer } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
const nativeFetch=fetch;
globalThis.fetch=async(input,options)=>{
 const u=String(input);
 if(u.includes('218228-1-ser-calles-csv.csv')||u.includes('300481-1-ser-parquimetros-csv.csv')){
  const file=u.includes('218228')?'218228-1-ser-calles-csv.csv':'300481-1-ser-parquimetros-csv.csv';return new Response(await readFile(new URL(`../src/data/${file}`,import.meta.url)));
 }
 return nativeFetch(input,options);
};
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const {generateCruiseRoute,buildGoogleMapsUrl}=await server.ssrLoadModule('/src/utils/cruise.ts');
 const {haversineMeters}=await server.ssrLoadModule('/src/utils/geo.ts');
 const center=[-3.6865602122450216,40.42056581930434], firstOrigin=[...center], nextOrigin=[-3.68723,40.42063];
 const common={filters:{blue:true,green:true,other:true},stopCount:6,budgetMinutes:12};
 const first=await generateCruiseRoute(center,5,{...common,origin:firstOrigin});
 const next=await generateCruiseRoute(center,5,{...common,origin:nextOrigin,skipped:first.stops.map(s=>s.id)});
 const preview=await generateCruiseRoute(center,5,{...common,excludeNear:firstOrigin});
 const result={checkedAt:new Date().toISOString(),first:{optimized:first.optimized,count:first.stops.length,seconds:first.drivingDurationSeconds,minStopDistance:Math.min(...first.stops.map(s=>haversineMeters(firstOrigin,s.centroid))),ids:first.stops.map(s=>s.id),url:buildGoogleMapsUrl(first.stops)},next:{optimized:next.optimized,count:next.stops.length,seconds:next.drivingDurationSeconds,minStopDistance:Math.min(...next.stops.map(s=>haversineMeters(nextOrigin,s.centroid))),ids:next.stops.map(s=>s.id),overlap:next.stops.filter(s=>first.stops.some(a=>a.id===s.id)).length},preview:{count:preview.stops.length,minStopDistance:Math.min(...preview.stops.map(s=>haversineMeters(firstOrigin,s.centroid)))}};
 await writeFile(process.argv[2]||'/tmp/ser-onsite-smoke.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 if(!first.optimized||!next.optimized||first.stops.length<5||next.stops.length<5||result.first.minStopDistance<60||result.next.overlap!==0)process.exitCode=1;
}finally{await server.close()}
