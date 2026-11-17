import React from "react";
import { describe,it,expect,vi,beforeEach,afterEach } from "vitest";
import { render,screen,fireEvent,act,cleanup } from "@testing-library/react";
import { ContinuousCruise, instructionText } from "../src/components/ContinuousCruise";
import { LanguageProvider } from "../src/i18n";
import { routeIndex,locateOnRoute } from "../src/utils/cruiseProgress";
import type { CruiseResult } from "../src/utils/cruise";
const coords=Array.from({length:7},(_,i)=>[-3.70+i*.0015,40.42]);
const instructions=coords.map((c,i)=>({location:c as [number,number],type:i===0?"depart":i===6?"arrive":"turn",modifier:"straight",name:"Calle de prueba",leg:i-1,meters:100}));
const result: CruiseResult={stops:Array.from({length:6},(_,i)=>({id:`s${i}`,streetDisplay:`Calle ${i}`,centroid:coords[i+1] as [number,number],zones:["blue"],totalSpaces:8,distanceM:100,distrito:"Centro",barrio:"Sol"})),origin:coords[0] as [number,number],instructions,routeGeoJson:{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:coords}},optimized:true,drivingTimeMins:5,drivingDistanceKm:1};
let receive:(p:any)=>void;
const clearWatch=vi.fn(),speak=vi.fn();
beforeEach(()=>{
 localStorage.clear();vi.clearAllMocks();
 Object.defineProperty(navigator,"geolocation",{configurable:true,value:{watchPosition:vi.fn((callback)=>{receive=callback;return 42}),clearWatch}});
 Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{speak,cancel:vi.fn()}});
 vi.stubGlobal("SpeechSynthesisUtterance",class {lang="";constructor(public text:string){}});
});afterEach(()=>{cleanup();vi.unstubAllGlobals()});
const fix=(coord:number[],accuracy=10)=>act(()=>receive({coords:{longitude:coord[0],latitude:coord[1],accuracy}}));
describe("Continuous cruise without per-stop taps",()=>{
 it("keeps one GPS watch through five intermediate points and stops only at route end",()=>{
  const active=vi.fn();render(<LanguageProvider><ContinuousCruise result={result} onActive={active}/></LanguageProvider>);
  fireEvent.click(screen.getByRole("button",{name:"尝试网页内语音（可选）"}));
  for(const c of coords.slice(0,-1))fix(c);
  expect(clearWatch).not.toHaveBeenCalled();expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(1);
  fix(coords.at(-1)!);expect(clearWatch).toHaveBeenCalledWith(42);expect(active).toHaveBeenLastCalledWith(false);
  expect(speak.mock.calls[0][0].lang).toBe("zh-CN");
 });
 it("does not advance on inaccurate GPS or give turns when off-route",()=>{
  render(<LanguageProvider><ContinuousCruise result={result} onActive={()=>{}}/></LanguageProvider>);fireEvent.click(screen.getByRole("button",{name:"尝试网页内语音（可选）"}));
  fix(coords[2],500);expect(screen.getByText(/GPS 精度不足/)).toBeTruthy();
  fix([-3.68,40.44]);expect(screen.getByText(/已偏离路线/)).toBeTruthy();expect(clearWatch).not.toHaveBeenCalled();
 });
 it("uses roundabout exit numbers and does not instruct entering on an exit maneuver",()=>{
  const t=(s:string)=>s;
  expect(instructionText({...instructions[1],type:"roundabout",exit:3},t)).toContain("3");
  expect(instructionText({...instructions[1],type:"exit roundabout"},t)).toContain("Sal de la rotonda");
 });
 it("releases GPS when the component is removed or user ends cruise",()=>{
  const view=render(<LanguageProvider><ContinuousCruise result={result} onActive={()=>{}}/></LanguageProvider>);fireEvent.click(screen.getByRole("button",{name:"尝试网页内语音（可选）"}));view.unmount();expect(clearWatch).toHaveBeenCalledWith(42);
 });
 it("progress is monotonic near a crossing and does not jump a later loop",()=>{
  const index=routeIndex([[-3.7,40.42],[-3.69,40.42],[-3.69,40.43],[-3.7,40.43],[-3.7,40.42]],[]);
  const p=locateOnRoute(index,[-3.7,40.42],20);expect(p.progress).toBe(20);
 });
});
