import React from "react";
import { describe,it,expect,beforeEach,afterEach,vi } from "vitest";
import { render,screen,fireEvent,cleanup } from "@testing-library/react";
import { CruisePanel } from "../src/components/CruisePanel";
import { LanguageProvider } from "../src/i18n";
import type { CruiseResult } from "../src/utils/cruise";
const stops=Array.from({length:6},(_,i)=>({id:`s${i}`,streetDisplay:`Calle ${i}`,centroid:[-3.70+i*.001,40.42] as [number,number],zones:["blue" as const],totalSpaces:10,distanceM:100,distrito:"Centro",barrio:"Sol"}));
const base:CruiseResult={stops,optimized:false,routeGeoJson:null,drivingTimeMins:null,drivingDistanceKm:null,requestedStops:6};
beforeEach(()=>{localStorage.clear();});afterEach(cleanup);
function handoff(link:HTMLElement){
 let blocked:boolean|undefined;
 const catchNavigation=(e:Event)=>{blocked=e.defaultPrevented;e.preventDefault();};
 document.addEventListener('click',catchNavigation,{once:true});fireEvent.click(link);expect(blocked).toBe(false);
}
describe("External navigation is independent of web route gates",()=>{
 it.each([
  ["no web GPS",base,null,false],
  ["route service failure",{...base,message:"failed"},null,false],
  ["budget exceeded",{...base,optimized:true,budgetExceeded:true},[-3.71,40.42],false],
  ["optimization still pending",base,[-3.71,40.42],true]
 ])("keeps both multi-stop and app-voice links clickable: %s",(_name,result,origin,loading)=>{
  render(<LanguageProvider><CruisePanel result={result as CruiseResult} origin={origin as [number,number]|null} loading={loading as boolean} onSkip={()=>{}} onPark={()=>{}}/></LanguageProvider>);
  for(const name of ["一键多站导航 · Google Maps","语音导航（打开外部App）"]){
   const a=screen.getByRole("link",{name}) as HTMLAnchorElement;
   const u=new URL(a.href);expect(a.getAttribute('aria-disabled')).not.toBe('true');expect(u.searchParams.get('waypoints')!.split('|')).toHaveLength(5);expect(u.searchParams.has('origin')).toBe(false);expect(u.searchParams.get('dir_action')).toBe('navigate');expect(a.getAttribute('target')).toBeNull();handoff(a);
  }
 });
 it("explains an unsupported web route and leaves an immediate app fallback",()=>{
  render(<LanguageProvider><CruisePanel result={base} origin={null} loading={false} onSkip={()=>{}} onPark={()=>{}}/></LanguageProvider>);
  fireEvent.click(screen.getByRole("button",{name:"尝试网页内语音（可选）"}));
  expect(screen.getByText(/网页路线尚未验证/)).toBeTruthy();handoff(screen.getByRole('link',{name:'语音导航（打开外部App）'}));
 });
});
