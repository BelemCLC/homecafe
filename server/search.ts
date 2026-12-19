import {checkFeature,normalize as clean} from "./evidence.js";
import { sampleMedians, type Home } from "./homes.js";
import { z } from "zod";

const positive = z.number().finite().nonnegative().optional();
const area = z.string().trim();
const items = z.array(area.min(1)).optional();
export const listingGuidance='Use listingType "rent" for rent or any monthly price ("a month", "/mo", "per month", "monthly"). A price below $10,000 with no other context also means rent. Use "sale" for buying or sale prices.';
export const inputSchema = {
  changeNote:z.string().trim().optional().describe("On a follow-up search, a short note of what changed since the last search, e.g. 'added: in-unit gym'."),
  location: area.optional().describe('One US area: "Austin, TX", a state or a five-digit ZIP as text. For nationwide or anywhere omit both location fields.'),
  locations: z.array(area.min(1)).max(5).optional().describe('Up to five distinct US areas instead of location. For "somewhere warm" choose several Sun Belt cities such as Phoenix, AZ, Tampa, FL and Austin, TX. Respect any regional limits.'),
  listingType: z.enum(["sale","rent"]).optional().describe(listingGuidance),
  minPrice: positive.describe('Lower bound in whole US dollars only when requested, e.g. 300000 for "$300k and up". For rent use monthly amounts.'),
  maxPrice: positive.describe(`Upper price in US dollars, monthly for rent. Use explicit budgets first. For "cheap" or "affordable" without a number, use about 85% of the local sample median, rounded down to a practical budget. For multiple areas use the lowest relevant median. Sample sale/monthly rent in USD: ${sampleMedians}. Other cities or nationwide: 450k/2000. Omit when price is unspecified.`),
  minBeds: z.number().int().nonnegative().optional().describe('Minimum bedrooms. For "my family of 5" suggest 3, or 4 if more separate rooms are desired. Honor explicit bedroom counts.'),
  minBaths: z.number().nonnegative().multipleOf(.5).optional().describe('Minimum bathrooms. "Two full and a half bath" means 2.5.'),
  minSqft: positive.describe('Minimum indoor living area in square feet, e.g. 1800 for "at least 1,800 square feet". Exclude lot size.'),
  minLotAcres: positive.describe('Minimum lot size in acres. Use 0.25 for "big yard". Convert lot square feet to acres by dividing by 43560.'),
  minYearBuilt: positive.describe('Earliest construction year inclusive. "Built after 2010" means 2011. Renovations belong in features.'),
  minSchoolRating: z.number().int().min(1).max(10).optional().describe('Minimum school rating on a 1–10 scale. Use 8 for "good schools".'),
  maxCommuteMinutes: positive.describe('Maximum one-way minutes to downtown. Use 25 for "short commute". This sample has no travel times to specific workplaces.'),
  propertyTypes: items.describe('Acceptable alternatives, e.g. ["Single Family", "Townhouse"] for a detached house or townhome. Condo is also available.'),
  features: items.describe('One requested amenity per item, including optional ones. Use short names like "home office", "fenced yard", "garage" or "pool". Avoid duplicating dedicated fields.'),
  flexible: items.describe('Only preferences like "would be nice" or "ideally". Keep their values in the relevant fields too. Use field names or feature:<name>. For "must have a garage, a pool and big yard would be nice", set features to ["garage","pool"], minLotAcres to 0.25 and flexible to ["feature:pool","minLotAcres"]. Leave must-haves out of flexible.'),
};
export type Criteria = z.infer<typeof criteriaSchema>;
export const criteriaSchema = z.object(inputSchema);
export function inferListingType(q:Criteria) {
  const budget=q.maxPrice??q.minPrice;
  return q.listingType??(budget!=null && budget>0 && budget<10000?"rent":"sale");
}
export function bedrooms(h:Home) {
  if(h.beds!==null)return String(h.beds);
  if(h.bedsMin!=null && h.bedsMax!=null)return h.bedsMin+"–"+h.bedsMax;
  if(h.bedsMax!=null)return "Up to "+h.bedsMax;
  if(h.bedsMin!=null)return h.bedsMin+"+";
  return "?";
}
export function listingPrice(home:Home) {
  const usd=(n:number)=>"$"+n.toLocaleString("en-US");
  return (home.startingPrice && !home.priceMax?"From ":"")+usd(home.price)+
    (home.priceMax?"–"+usd(home.priceMax):"")+(home.listingType==="rent"?"/mo":"");
}

type Status = "met" | "close" | "miss" | "unknown";
type Result = { status: Status; value: string; detail: string };
type Rule = { id: string; label: string; flexible: boolean; test: (home: Home) => Result };
const number = (n: number) => n.toLocaleString("en-US");
export function money(n: number, type: Home["listingType"] = "sale") {
  if (type === "rent") return "$" + number(n) + "/mo";
  return "$" + (n >= 1e6 ? number(n/1e6)+"M" : n >= 1000 ? number(n/1000)+"k" : number(n));
}
function matches(a: string,b: string) {
  const x = clean(a), y = clean(b);
  return !!x && !!y && ((" "+x+" ").includes(" "+y+" ") || (" "+y+" ").includes(" "+x+" "));
}

function rules(c: Criteria) {
  const list: Rule[] = [];
  const flex = new Set(c.flexible?.map(clean));
  function add(id: string,label: string,test: Rule["test"]) {
    const flexible = flex.has(clean(id)) || (id.startsWith("feature:") &&
      (flex.has("features") || flex.has(clean(id.slice(8)))));
    list.push({id,label,flexible,test});
  }
  const price = (n: number) => money(n,c.listingType);
  function numeric(id: keyof Criteria, field: keyof Home, label: (n:number)=>string,
    tolerance: (n:number)=>number, format: (n:number|string)=>string, noun: string) {
    const target = c[id];
    if (typeof target !== "number") return;
    const max = id.startsWith("max");
    add(id,label(target),h => {
      // A building's largest advertised floor plan establishes bedroom availability.
      // Its price still needs a separate check against the entire advertised range.
      if(field==="beds" && h.beds===null && (h.bedsMax!=null || h.bedsMin!=null)){
        const value=bedrooms(h)+" bd";
        const upper=h.bedsMax;
        const status=upper==null?(h.bedsMin!>=target?"met":"unknown"):
          upper>=target?"met":upper===target-1?"close":"miss";
        return {status,value,detail:"Advertised floor plans: "+value};
      }
      const actual = h[field];
      if (typeof actual !== "number") return {status:"unknown",value:format("?"),detail:noun+" unknown"};
      const gap = max ? actual-target : target-actual;
      const value = field==="price" && h.startingPrice ? listingPrice(h) : format(actual);
      if(field==="price" && h.startingPrice && (max ? actual<=target && (h.priceMax??Infinity)>target :
          actual<target && (h.priceMax??Infinity)>=target)) {
        return {status:"unknown",value,detail:"Check the unit price within "+value};
      }
      const status = gap <= 0 ? "met" : gap <= tolerance(target)+1e-9 ? "close" : "miss";
      const detail = field === "price" && gap > 0
        ? "price is "+price(gap)+(max ? " over" : " under")
        : noun+" is "+(field === "schoolRating" ? actual+"/10" : value);
      return {status,value,detail};
    });
  }
  const amount = (n:number|string) => typeof n === "number" ? price(n) : "$?";
  numeric("maxPrice","price",n=>"Under "+price(c.listingType!=="rent" && n%1000===999 ? n+1 : n),n=>n*.05,amount,"price");
  numeric("minPrice","price",n=>"From "+price(n),n=>n*.05,amount,"price");
  numeric("minBeds","beds",n=>n+"+ beds",()=>1,n=>n+" bd","bedroom count");
  numeric("minBaths","baths",n=>n+"+ baths",()=>.5,n=>n+" ba","bathroom count");
  numeric("minSqft","sqft",n=>number(n)+"+ sqft",n=>n*.1,n=>n.toLocaleString("en-US")+" sqft","size");
  numeric("minLotAcres","lotAcres",n=>"Yard "+n+"+ ac",n=>n*.2,n=>n+" ac","yard");
  numeric("minYearBuilt","yearBuilt",n=>"Built "+n+"+",()=>5,n=>""+n,"year built");
  numeric("minSchoolRating","schoolRating",n=>"Schools "+n+"+/10",()=>1,n=>"Schools "+n,"school rating");
  numeric("maxCommuteMinutes","commuteMin",n=>"≤ "+n+" min downtown",()=>5,n=>n+" min","commute");
  if (c.propertyTypes?.length) add("propertyTypes",c.propertyTypes.join(" or "),h => ({
    status: !h.propertyType ? "unknown" : c.propertyTypes!.some(t=>matches(t,h.propertyType)) ? "met" : "miss",
    value:h.propertyType || "Type ?", detail:"property type is "+(h.propertyType || "unknown"),
  }));
  for (const name of new Set(c.features)) {
    const label = name.charAt(0).toUpperCase()+name.slice(1);
    add("feature:"+name,label,h=>checkFeature(h,label));
  }
  return list;
}
const chip = ({id,label,flexible}: Rule) => ({id,label,flexible});
export function describeCriteria(c: Criteria) { return rules(c).map(chip); }

type Basis="filter"|"listing"|"none";
type Source="sample"|"realty"|"rentcast";
const upstream = ["maxPrice","minBeds","minPrice","minBaths","minSqft","minLotAcres","propertyTypes"];
function method(rule:Rule,source:Source):Basis {
  if(source!=="sample" && ["minSchoolRating","maxCommuteMinutes"].includes(rule.id))return "none";
  if(source==="rentcast" && rule.id.startsWith("feature:"))return "none";
  if(source==="realty" && !rule.flexible && upstream.includes(rule.id))return "filter";
  return "listing";
}

export function rank(homes: Home[], c: Criteria, source:Source="sample") {
  const tests = rules(c);
  const bases=tests.map(rule=>method(rule,source));
  const limit = Math.max(1,Math.floor(tests.length/4));
  const points = { met:2, close:1, unknown:.5, miss:0 };
  const candidates = homes.filter(h=>Number.isFinite(h.price) && h.price>0 && h.listingType === (c.listingType ?? "sale")).map(h=>{
    let misses = 0, priorityGaps = 0, score = 0;
    let excluded=false;
    const checks = tests.map((rule,index)=>{
      const {id,test,flexible}=rule;
      const result = test(h);
      if (!flexible && result.status === "miss") misses++;
      if (!flexible && (result.status === "miss" || result.status === "close")) priorityGaps++;
      score += points[result.status];
      if (!flexible && result.status==="miss" && id.startsWith("feature:")) excluded=true;
      return {id,basis:bases[index],...result};
    });
    const pricePerSqft = !h.startingPrice && h.sqft && h.sqft>0 ? h.price/h.sqft : null;
    return {home:{...h,checks,score,pricePerSqft},misses,priorityGaps,excluded};
  });
  const coverage=tests.map((rule,i)=>{
    const checks=candidates.map(r=>r.home.checks[i]);
    const count=(s:Status)=>checks.filter(x=>x.status===s).length;
    const confirmed=count("met"),close=count("close"),ruledOut=count("miss"),unknown=count("unknown");
    const basis=bases[i], total=checks.length;
    const pet=rule.id.startsWith("feature:") && ["pet friendly","pets allowed"].includes(clean(rule.label));
    const hide=rule.id.startsWith("feature:") && !rule.flexible;
    const counts=[
      confirmed+" of "+total+(confirmed===1?" confirms ":" confirm ")+(pet?"pets allowed":"it"),
      close && close+(rule.id.startsWith("feature:")?(close===1?" mentions":" mention")+" a building gym only":close===1?" comes close":" come close"),
      ruledOut && ruledOut+(pet?(ruledOut===1?" says":" say")+" no pets":" ruled out")+(hide?" (hidden)":""),
      unknown && unknown+(unknown===1?" doesn’t say":" don’t say")
    ].filter(Boolean).join(", ")+".";
    const missing=rule.id==="minSchoolRating"?"school ratings":rule.id==="maxCommuteMinutes"?"commute times":"amenity details";
    const note=basis==="none"?"This source doesn’t include "+missing+". HomeCafe won’t guess. "+confirmed+" of "+total+" confirmed.":
      counts+(!rule.flexible && confirmed && unknown>total/2?" Confirmed homes rank ahead of unverified ones.":"");
    return {id:rule.id,label:rule.label,basis,confirmed,close,ruledOut,unknown,note};
  });
  // Prefer explicit evidence for rare must-haves even when other preferences score higher.
  const sparse=coverage.flatMap((row,i)=>!tests[i].flexible && row.unknown>candidates.length/2?[i]:[]);
  const ranked = candidates.filter(r=>!r.excluded && r.misses<=limit).map(r=>({...r,
    confirmations:sparse.filter(i=>r.home.checks[i].status==="met").length
  })).sort((a,b)=>b.confirmations-a.confirmations ||
    a.priorityGaps-b.priorityGaps || b.home.score-a.home.score || a.home.price-b.home.price);
  // Evaluate the full inventory, before the 12-card limit. A missing price for
  // the requested unit size is a verification gap, not proof it's over budget.
  const required=tests.filter(t=>!t.flexible).map(t=>t.id);
  const isBudget=required.includes("maxPrice") && required.includes("minBeds");
  const viable=candidates.filter(r=>!r.excluded && r.home.checks.every(check=>
    !required.includes(check.id) || check.id==="maxPrice" || check.status==="met"));
  const cheapest=viable.filter(r=>!r.home.startingPrice).sort((a,b)=>a.home.price-b.home.price)[0];
  const possible=candidates.filter(r=>!r.priorityGaps && !r.excluded);
  const exact=possible.some(r=>r.home.checks.every(ch=>!required.includes(ch.id) || ch.status==="met"));
  const nextBudget=cheapest && cheapest.home.price>c.maxPrice! ? cheapest.home.price:undefined;
  const budgetHelp=isBudget && c.minBeds && c.maxPrice && !exact ? {
    beds:c.minBeds, maxPrice:c.maxPrice, nextBudget, unverified:possible.length>0,
    otherRequirements:required.length>2
  }:undefined;
  const shown = ranked.slice(0,12).map(r=>r.home);
  if(budgetHelp?.nextBudget && cheapest && !shown.includes(cheapest.home)) {
    if(shown.length===12)shown.pop();
    shown.push(cheapest.home);
  }
  const rates = shown.flatMap(h=>h.pricePerSqft===null ? [] : [h.pricePerSqft]).sort((a,b)=>a-b);
  const middle = Math.floor(rates.length/2);
  const medianPricePerSqft = rates.length ? (rates[middle]+rates[Math.floor((rates.length-1)/2)])/2 : null;
  // Count how many rejected homes each single change would actually recover.
  // With zero provider rows, suggest an adjustable upstream filter without claiming causation.
  const suggestion = shown.length ? undefined : tests.flatMap((test,i)=>{
    if (test.flexible) return [];
    const blocked = candidates.filter(r=>r.home.checks[i].status==="miss");
    if (!blocked.length && (candidates.length || !upstream.includes(test.id))) return [];
    return [{id:test.id,label:test.label,blocked:blocked.length,
      recoverable:blocked.filter(r=>r.misses<=limit+1 && !r.home.checks.some((check,j)=>
        i!==j && !tests[j].flexible && check.id.startsWith("feature:") && check.status==="miss")).length}];
  }).sort((a,b)=>b.recoverable-a.recoverable || b.blocked-a.blocked || upstream.indexOf(a.id)-upstream.indexOf(b.id))[0];
  return {budgetHelp,coverage,suggestion,criteria:tests.map(chip),homes:shown,total:ranked.length,medianPricePerSqft};
}
