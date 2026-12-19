import { parseLocation, type Home } from "./homes.js";
import { listingDate, acres, cached, numeric, request } from "./live.js";
import type { Criteria } from "./search.js";

type Listing = {
  listedDate?:string; id?:string; addressLine1?:string; city?:string; state?:string; zipCode?:string;
  price?:unknown; bedrooms?:unknown; bathrooms?:unknown; squareFootage?:unknown;
  lotSize?:unknown; yearBuilt?:unknown; propertyType?:string; latitude?:unknown; longitude?:unknown;
};

export function rentcast(location:string,c:Criteria) {
  const {city,state,zip} = parseLocation(location);
  const listingType = c.listingType ?? "sale";
  const url = new URL("https://api.rentcast.io/v1/listings/" +
    (listingType==="rent" ? "rental/long-term" : "sale"));
  const params = url.searchParams;
  params.set("status","Active");
  params.set("limit","100");
  if (zip) params.set("zipCode",zip);
  if (city) params.set("city",city);
  if (state) params.set("state",state);
  return cached(url,async ()=>{
    const response = await request(url,{"X-Api-Key":process.env.RENTCAST_API_KEY!});
    if (!response.ok) {
      const detail=await response.text();
      throw new Error("HTTP "+response.status+(/quota|monthly limit|usage limit/i.test(detail)?" quota exceeded":""));
    }
    const rows: Listing[] = await response.json();
    if (!Array.isArray(rows)) throw new Error("Invalid RentCast response");
    const homes=rows.flatMap((r):Home[]=>{
      const price = numeric(r?.price);
      if (price===null || price<=0) return [];
      return [{
        listedAt:listingDate(r.listedDate),
        id:String(r.id ?? [r.addressLine1,r.city,r.state,r.zipCode].join("-")),
        address:r.addressLine1 ?? "",city:r.city ?? "",state:r.state ?? "",zip:String(r.zipCode ?? ""),
        listingType,price,beds:numeric(r.bedrooms),baths:numeric(r.bathrooms),
        sqft:numeric(r.squareFootage),lotAcres:acres(r.lotSize),yearBuilt:numeric(r.yearBuilt),
        propertyType:r.propertyType ?? "",lat:numeric(r.latitude),lng:numeric(r.longitude),
        schoolRating:null,commuteMin:null,features:[],
      }];
    });
    return {rowsReceived:rows.length,homes};
  });
}
