// Third-party API, not an official Realtor.com product. Check its terms before any real launch.
import type { Home } from "./homes.js";
import { inferListingType,type Criteria } from "./search.js";
import { listingDate, acres, cached, https, numeric, request, safeMessage } from "./live.js";

const host = "us-real-estate-listings.p.rapidapi.com";
const types: Record<string,string> = {
  singlefamily:"single_family", house:"single_family", townhouse:"townhomes",
  townhome:"townhomes", townhomes:"townhomes", townhouses:"townhomes",
  condo:"condos", condos:"condos", condominium:"condos", multifamily:"multi_family",
  land:"land", mobile:"mobile", mobilehome:"mobile",
};

export function realtyURL(location: string, c: Criteria) {
  const rental=inferListingType(c)==="rent";
  const url = new URL("https://" + host + (rental ? "/for-rent" : "/for-sale"));
  const p = url.searchParams;
  // Let the scorer consider homes outside optional bounds.
  c={...c};
  for(const key of ["maxPrice","minPrice","minBeds","minBaths","minSqft","minLotAcres","propertyTypes"] as const)
    if(c.flexible?.includes(key)) delete c[key];
  p.set("offset","0");
  p.set("limit","42");
  p.set("location",location);
  // Omit sort. Unsupported sort values return a status:error body even on HTTP 200.
  if (c.maxPrice !== undefined) p.set("price_max",String(Math.round(c.maxPrice*(rental && c.minBeds ? 1.25 : 1.05))));
  if (c.minPrice !== undefined) p.set("price_min",String(Math.floor(c.minPrice*.95)));
  if (c.minBeds !== undefined) p.set("beds_min",String(Math.max(0,c.minBeds-1)));
  if (c.minBaths !== undefined) p.set("baths_min",String(c.minBaths));
  if (c.minSqft !== undefined) p.set("home_size_min",String(Math.floor(c.minSqft*.9)));
  if (c.minLotAcres !== undefined) p.set("lot_size_min",String(Math.floor(c.minLotAcres*.8*43560)));
  const mapped = c.propertyTypes?.map(t=>types[t.toLowerCase().replace(/[^a-z]/g,"")]).filter(Boolean);
  if (mapped?.length) p.set("property_type",[...new Set(mapped)].join(","));
  return url;
}

export function requestRealty(url: URL) {
  const key = process.env.REALTY_API_KEY;
  if (!key) throw new Error("Set REALTY_API_KEY before running the probe.");
  return request(url, {"x-rapidapi-key":key,"x-rapidapi-host":host});
}

type Tour = string | {href?:string; url?:string; type?:string; provider?:string; is_3d?:boolean};
type Event = {start_date?:string; end_date?:string; start_time?:string; end_time?:string; time_zone?:string; timezone?:string};
type Listing = {
  list_date?:string; price_reduced_amount?:unknown; price_reduced_date?:string;
  property_id?: string | number; list_price?: unknown; href?: string;
  list_price_min?:unknown; list_price_max?:unknown; list_price_range?:unknown; price_range?:unknown;
  beds_min?:unknown; beds_max?:unknown; beds?:unknown;
  price_min?:unknown; price_max?:unknown;
  details?:unknown; tags?: string[]; primary_photo?: { href?: string }; photos?: ({href?:string}|string)[]; photo_count?:unknown;
  hoa?:{fee?:unknown; frequency?:string}; open_houses?:Event[];
  flags?:{[flag:string]:unknown;is_pending?:boolean; is_contingent?:boolean; is_new_listing?:boolean; is_price_reduced?:boolean; is_3d_tour?:boolean};
  virtual_tours?:Tour[]; matterport?:Tour|boolean;
  description?: {text?:string; beds?: unknown; beds_min?:unknown; beds_max?:unknown; baths?: unknown; baths_consolidated?: unknown;
    sqft?: unknown; lot_sqft?: unknown; year_built?: unknown; type?: string};
  location?: {address?: {line?:string; city?:string; state_code?:string; postal_code?:string;
    coordinate?: {lat?:unknown; lon?:unknown}}};
};

function tourLabel(row:Listing):Home["tour"] {
  const tours = Array.isArray(row.virtual_tours) ? row.virtual_tours.filter(Boolean) : [];
  const text = (tour:Tour)=>typeof tour==="string" ? tour : [tour.href,tour.url,tour.type,tour.provider].join(" ");
  if (row.flags?.is_3d_tour===true || row.matterport===true ||
      (row.matterport && text(row.matterport).trim()) ||
      tours.some(t=>(typeof t==="object" && t.is_3d) || /matterport|\b3d\b/i.test(text(t)))) return "3D tour";
  if (tours.some(t=>https(typeof t==="string"?t:t.href??t.url))) return "Virtual tour";
}

// Keep timestamps absolute. Never assume that the server's timezone is the property's.
function events(rows:Event[]=[]) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(event=>{
    const from=event?.start_date ?? event?.start_time, to=event?.end_date ?? event?.end_time;
    if (![from,to].every(v=>v && /T\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/i.test(v))) return [];
    const start=listingDate(from), end=listingDate(to);
    if (!start || !end || start<=Date.now() || end<=start) return [];
    let zone=event.time_zone ?? event.timezone;
    if (zone) {
      try { new Intl.DateTimeFormat("en-US",{timeZone:zone}); } catch { zone=undefined; }
    }
    return [{start,end,zone}];
  }).sort((a,b)=>a.start-b.start);
}

// Read amenity values, not headings, links, or the names of disabled flags.
function amenities(row:Listing) {
  const evidence=new Set<string>();
  function collect(value:unknown,depth=0) {
    if(depth>5)return;
    if(typeof value==="string" && value.trim())evidence.add(value.replaceAll("_"," "));
    else if(Array.isArray(value))value.forEach(v=>collect(v,depth+1));
    else if(value && typeof value==="object") {
      for(const [key,v] of Object.entries(value)) {
        if(v===true)collect(key.replace(/^(is|has)_/,""),depth+1);
        else if(!["category","heading","url","href","id","name"].includes(key))collect(v,depth+1);
      }
    }
  }
  collect(row.tags);
  collect(row.details);
  for(const [flag,value] of Object.entries(row.flags??{})) {
    if(value===true)collect(flag.replace(/^(is|has)_/,""));
  }
  return [...evidence];
}

function dollars(value:unknown) {
  const n=numeric(typeof value==="string"?value.replace(/^\s*\$|,/g,"").replace(/\s*\/mo(?:nth)?\s*$/i,""):value);
  return n!==null && n>0?n:undefined;
}

function priceBounds(value:unknown) {
  if(Array.isArray(value))return [dollars(value[0]),dollars(value[1])];
  if(value && typeof value==="object") {
    const r=value as Record<string,unknown>;
    return [dollars(r.min??r.low??r.minimum??r.from??r.min_price??r.list_price_min),
      dollars(r.max??r.high??r.maximum??r.to??r.max_price??r.list_price_max)];
  }
  if(typeof value==="string") {
    const parts=value.split(/\s*(?:[-–—]|\bto\b)\s*/i);
    if(parts.length===2)return parts.map(dollars);
    return [dollars(value.replace(/^from\s+/i,"").replace(/\+$/,""))];
  }
  return [];
}

function askingPrice(row:Listing) {
  const exact=dollars(row.list_price);
  const ranges=[row.list_price_range,row.price_range,row.list_price].map(priceBounds);
  const price=exact??dollars(row.list_price_min)??dollars(row.price_min)??ranges.find(r=>r[0])?.[0];
  if(!price)return;
  const high=dollars(row.list_price_max)??dollars(row.price_max)??ranges.find(r=>r[1])?.[1];
  const priceMax=high && high>price?high:undefined;
  return {price,priceMax,startingPrice:(!exact && high!==price) || !!priceMax};
}

export function mapRealty(row: Listing, listingType: Home["listingType"] = "sale"): Home | null {
  if (!row || row.flags?.is_pending || row.flags?.is_contingent) return null;
  const asking=askingPrice(row);
  if(!asking)return null;
  const d = row.description ?? {};
  const a = row.location?.address ?? {};
  const bedsMin=numeric(d.beds_min??row.beds_min)??undefined;
  const bedsMax=numeric(d.beds_max??row.beds_max)??undefined;
  const beds=numeric(d.beds??row.beds)??(bedsMin!==undefined && bedsMin===bedsMax?bedsMin:null);
  const type = (d.type ?? "").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
  const links = (Array.isArray(row.photos)?row.photos:[]).map(p=>typeof p==="string"?p:p?.href);
  const photos=[...new Set([row.primary_photo?.href,...links].map(https).filter((url):url is string=>!!url))].slice(0,8);
  const count=numeric(row.photo_count);
  const fee=numeric(row.hoa?.fee);
  const cut=numeric(row.price_reduced_amount);
  return {
    id:String(row.property_id ?? row.href ?? [a.line,a.city,a.postal_code].join("-")),
    address:a.line ?? "",city:a.city ?? "",state:a.state_code ?? "",zip:String(a.postal_code ?? ""),
    listedAt:listingDate(row.list_date),newListing:row.flags?.is_new_listing===true,
    reduced:row.flags?.is_price_reduced===true,priceDrop:cut && cut>0 ? cut : undefined,
    priceDropAt:listingDate(row.price_reduced_date),
    hoaMonthly:fee!==null && fee>=0 && /^(monthly|month|mo)$/i.test(row.hoa?.frequency??"monthly")?fee:undefined,
    openHouses:events(row.open_houses),tour:tourLabel(row),
    description:typeof d.text==="string"?d.text.trim() || undefined:undefined,
    listingType,...asking,beds,bedsMin,bedsMax,baths:numeric(d.baths_consolidated) ?? numeric(d.baths),
    sqft:numeric(d.sqft),lotAcres:acres(d.lot_sqft),yearBuilt:numeric(d.year_built),
    propertyType:({Townhomes:"Townhouse",Townhome:"Townhouse",Condos:"Condo"} as Record<string,string>)[type] ?? type,
    schoolRating:null,commuteMin:null,
    features:amenities(row),
    lat:numeric(a.coordinate?.lat),lng:numeric(a.coordinate?.lon),
    photos,photo:photos[0],photoCount:count!==null && Number.isInteger(count) && count>=photos.length?count:undefined,
    url:https(row.href),
  };
}

export function realty(location: string,c: Criteria) {
  const url = realtyURL(location,c);
  return cached(url,async ()=>{
    const response = await requestRealty(url);
    const data = await response.json().catch(()=>null);
    if (!response.ok || data?.status==="error" || !Array.isArray(data?.listings)) {
      const reason = data?.errors ?? data?.message ?? "Invalid listings response";
      throw new Error(safeMessage("HTTP "+response.status+" "+JSON.stringify(reason)));
    }
    const rows: Listing[] = data.listings;
    return {rowsReceived:rows.length,homes:rows.map(row=>mapRealty(row,inferListingType(c))).filter((h):h is Home=>h!==null)};
  });
}
