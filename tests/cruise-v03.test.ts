import { describe, it, expect, beforeEach, vi } from "vitest";
const f=vi.hoisted(()=>({data:null as any}));
vi.mock("../src/utils/dataLoader",()=>({loadData:async()=>f.data}));
import { generateCruiseRoute, buildGoogleMapsUrl } from "../src/utils/cruise";
const dest:[number,number]=[-3.7038,40.4168];
const points=Array.from({length:9},(_,i)=>({geometry:{type:"Point",coordinates:[-3.706+(i%3)*.002,40.415+Math.floor(i/3)*.0015]},properties:{street:`Street ${i}`,streetDisplay:`Street ${i}`,houseNumber:"1",zone:"blue",spaces:10,distrito:"Centro",barrio:"Sol"}}));
beforeEach(()=>{
 f.data={serPoints:points};
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>{
  const u=new URL(url), coords=u.pathname.split("/").at(-1)!.split(";").map(s=>s.split(",").map(Number));
  if(u.pathname.includes("/table/"))return {ok:true,json:async()=>({code:"Ok",durations:coords.map((_,i)=>coords.map((_,j)=>i===j?0:20+Math.abs(i-j)*4)),destinations:coords.map(location=>({location}))})};
  return {ok:true,json:async()=>({code:"Ok",waypoints:coords.map(location=>({location})),routes:[{duration:160,distance:800,geometry:{type:"LineString",coordinates:coords},legs:coords.slice(1).map((c,i)=>({steps:[{maneuver:{location:coords[i],type:"depart"},distance:50,name:"street"},{maneuver:{location:c,type:"arrive"},distance:0}]}))}]})};
 }));
});
describe("Complete 5–8 point cruise contract",()=>{
 it.each([5,6,8])("keeps all %s stops through geometry validation and Google export",async(count)=>{
  const r=await generateCruiseRoute(dest,10,{origin:[-3.707,40.417],filters:{blue:true,green:false,other:false},stopCount:count});
  expect(r.optimized).toBe(true);expect(r.stops).toHaveLength(count);expect(r.instructions?.length).toBeGreaterThan(0);
  const u=new URL(buildGoogleMapsUrl(r.stops,r.origin));expect(u.searchParams.get("waypoints")!.split("|")).toHaveLength(count-1);expect(u.searchParams.get("origin")).toBe("40.417,-3.707");
  expect(u.searchParams.get("destination")).toBe(`${r.stops.at(-1)!.centroid[1].toFixed(6)},${r.stops.at(-1)!.centroid[0].toFixed(6)}`);
 });
 it("shows at least five without GPS and does not call routing",async()=>{
  const r=await generateCruiseRoute(dest,10,{filters:{blue:true,green:false,other:false}});expect(r.stops).toHaveLength(6);expect(fetch).not.toHaveBeenCalled();
 });
 it("preserves the full count and signals an insufficient budget instead of silently dropping stops",async()=>{
  const r=await generateCruiseRoute(dest,10,{origin:[-3.707,40.417],filters:{blue:true,green:false,other:false},stopCount:6,budgetMinutes:1});
  expect(r.stops).toHaveLength(6);expect(r.budgetExceeded).toBe(true);
 });
 it("does not export the point already under the car as the first parking stop",async()=>{
  const here=points[4].geometry.coordinates as [number,number];
  const r=await generateCruiseRoute(here,10,{origin:here,filters:{blue:true,green:false,other:false},stopCount:6});
  expect(r.optimized).toBe(true);expect(r.stops.length).toBeGreaterThanOrEqual(5);expect(r.stops.some(s=>s.centroid[0]===here[0]&&s.centroid[1]===here[1])).toBe(false);
 });
 it("also excludes current-position points from the quick preview before optimization finishes",async()=>{
  const here=points[4].geometry.coordinates as [number,number];
  const r=await generateCruiseRoute(here,10,{excludeNear:here,filters:{blue:true,green:false,other:false},stopCount:6});
  expect(r.stops).toHaveLength(6);expect(r.stops.some(s=>s.centroid[0]===here[0]&&s.centroid[1]===here[1])).toBe(false);expect(fetch).not.toHaveBeenCalled();
 });
 it("explicitly reports sparse areas instead of exporting an invented five-stop route",async()=>{
  f.data={serPoints:points.slice(0,3)};const r=await generateCruiseRoute(dest,10,{origin:[-3.707,40.417],filters:{blue:true,green:false,other:false}});
  expect(r.optimized).toBe(false);expect(r.sufficient).toBe(false);expect(r.stops).toHaveLength(3);
 });
});
