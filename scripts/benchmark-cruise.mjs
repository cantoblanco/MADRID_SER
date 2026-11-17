// Compare the complete same-count cruise to a road-network nearest-neighbor baseline.
import { createServer } from 'vite';
import { readFile,writeFile } from 'node:fs/promises';
const nativeFetch=fetch;
globalThis.fetch=async(input,options)=>{
 const u=String(input);
 if(u.includes('218228-1-ser-calles-csv.csv')||u.includes('300481-1-ser-parquimetros-csv.csv')){
  const f=u.includes('218228')?'218228-1-ser-calles-csv.csv':'300481-1-ser-parquimetros-csv.csv';return new Response(await readFile(new URL(`../src/data/${f}`,import.meta.url)));
 }
 return nativeFetch(input,options);
};
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
const cases=[
 ['Sol norte',[-3.7038,40.4168],[-3.704,40.423]],['Sol sur',[-3.7038,40.4168],[-3.704,40.411]],
 ['Goya este',[-3.675,40.425],[-3.665,40.425]],['Goya oeste',[-3.675,40.425],[-3.685,40.425]],
 ['Chamberi',[-3.697,40.435],[-3.706,40.438]],['Arguelles',[-3.717,40.432],[-3.725,40.435]],
 ['Retiro',[-3.675,40.415],[-3.669,40.42]],['Lavapies',[-3.702,40.408],[-3.709,40.405]],
 ['Fuera presupuesto',[-3.7038,40.4168],[-3.60,40.48]],['Sin zonas',[-3.7038,40.4168],[-3.704,40.423]]
];
const report={checkedAt:new Date().toISOString(),routes:[]};
try{
 const {generateCruiseRoute,repeatedRoadRatio,buildGoogleMapsUrl}=await server.ssrLoadModule('/src/utils/cruise.ts');
 for(const [name,destination,origin] of cases){
  const r=await generateCruiseRoute(destination,5,{origin,stopCount:6,budgetMinutes:12,filters:name==='Sin zonas'?{blue:false,green:false,other:false}:{blue:true,green:true,other:true},signal:AbortSignal.timeout(90000)});
  const row={name,optimized:r.optimized,count:r.stops.length,budgetExceeded:r.budgetExceeded,seconds:r.drivingDurationSeconds,minutes:r.drivingTimeMins,repetition:r.repetitionRatio,instructions:r.instructions?.length,message:r.message,googleUrl:buildGoogleMapsUrl(r.stops)};
  if(r.optimized){
   // Baseline orders the exact same selected points, isolating sequence quality from parking capacity.
   try{
    const coords=[origin,...r.stops.map(s=>s.centroid)],u=coords.map(c=>c.join(',')).join(';');
    const table=await (await nativeFetch(`https://router.project-osrm.org/table/v1/driving/${u}?annotations=duration`,{signal:AbortSignal.timeout(15000)})).json();
    let current=0,order=[],seconds=0;
    while(order.length<r.stops.length){
     const ranked=r.stops.map((_,i)=>({j:i+1,time:table.durations[current][i+1]})).filter(x=>x.time!=null&&!order.includes(x.j)).sort((a,b)=>a.time-b.time);if(!ranked.length)break;
     order.push(ranked[0].j);seconds+=ranked[0].time;current=ranked[0].j;
    }
    const path=[origin,...order.map(j=>coords[j])].map(c=>c.join(',')).join(';');
    const raw=await (await nativeFetch(`https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson&continue_straight=true`,{signal:AbortSignal.timeout(15000)})).json();
    row.greedySeconds=raw.routes[0].duration;row.greedyRepetition=repeatedRoadRatio(raw.routes[0].geometry.coordinates);row.greedyMatrixSeconds=seconds;
   }catch(e){row.baselineError=e.message;}
  }
  report.routes.push(row);console.log(JSON.stringify(row));
 }
 await writeFile(process.argv[2]||'/tmp/ser-v03-benchmark.json',JSON.stringify(report,null,2));
}finally{await server.close()}
