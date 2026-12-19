import { isNationwide, parseLocation, sampleHomes, type Home } from "./homes.js";
import { safeMessage } from "./live.js";
import { realty } from "./realty.js";
import { rentcast } from "./rentcast.js";
import { inferListingType, rank, type Criteria } from "./search.js";

export const sources = {
  realty:"live Realtor.com listings (via RapidAPI)",
  rentcast:"live RentCast listings",
  sample:"sample listings, not real",
};
const nationwide = ["Atlanta, GA","Dallas, TX","Phoenix, AZ","Charlotte, NC","Columbus, OH","Denver, CO"];
function providers() {
  return [
    {source:"realty",enabled:process.env.REALTY_API_KEY,load:realty},
    {source:"rentcast",enabled:process.env.RENTCAST_API_KEY,load:rentcast},
  ] as const;
}
export function activeSource() {
  return sources[providers().find(p=>p.enabled)?.source ?? "sample"];
}

export async function search(input:Criteria) {
  const {changeNote,...criteria}=input;
  const c={...criteria,listingType:inferListingType(criteria)};
  const failures:string[]=[];
  const places = [c.location ?? "",...c.locations ?? []].filter(s=>!isNationwide(s)).map(s=>{
    const {city,state,zip} = parseLocation(s);
    return zip || [city,state].filter(Boolean).join(", ");
  });
  const areas = [...new Set(places)].slice(0,5);
  const location = areas.join(" · ") || "Across the US";
  let liveIssue:"quota"|"rateLimit"|"unavailable"|undefined;
  function result(source:keyof typeof sources, groups:Home[][], rowsReceived:number, fetchedAt?: number) {
    const mapped=groups.flat();
    const unique = new Map(mapped.map(h=>[h.id,h]));
    const ranked=rank([...unique.values()],c,source);
    console.log(JSON.stringify({time:new Date().toISOString(),tool:"search_homes",arguments:input,
      source:source==="sample"?"sample":"live",provider:source,listingType:c.listingType,
      rowsReceived,rowsKept:mapped.length,uniqueRows:unique.size,homesReturned:ranked.homes.length,
      failures:failures.length?failures:undefined}));
    return {query:c,changeNote,liveIssue:source==="sample"?liveIssue:undefined,fetchedAt,location,listingType:c.listingType,source,...ranked};
  }
  for (const provider of providers()) {
    if (!provider.enabled) continue;
    const responses = await Promise.allSettled((areas.length ? areas : nationwide).map(async area=>{
      try { return await provider.load(area,c); }
      catch(error) {
        failures.push(provider.source+" "+area+" "+safeMessage(String(error)));
        throw error;
      }
    }));
    // A result set has one source badge. Never mix fallback samples with live homes.
    if (responses.every(r=>r.status==="fulfilled")) {
      return result(provider.source,responses.map(r=>r.value.homes),
        responses.reduce((sum,r)=>sum+r.value.rowsReceived,0),Math.min(...responses.map(r=>r.value.fetchedAt)));
    }
    const exhausted=responses.some(r=>r.status==="rejected" && /quota|monthly limit|requests? (?:exceeded|remaining: 0)|usage limit/i.test(String(r.reason)));
    if(exhausted)liveIssue="quota";
    else if(liveIssue!=="quota" && responses.some(r=>r.status==="rejected" && /HTTP 429/.test(String(r.reason))))liveIssue="rateLimit";
    else liveIssue??="unavailable";

  }
  const samples=(areas.length ? areas : [""]).map(area=>sampleHomes(area).homes.filter(h=>h.listingType===c.listingType));
  return result("sample",samples,samples.reduce((n,group)=>n+group.length,0));
}
