import assert from "node:assert/strict";
import test from "node:test";
import { mapRealty,realtyURL } from "../server/realty.js";
import { search } from "../server/listings.js";
import {sampleHomes} from "../server/homes.js";
import { rank, inferListingType, listingPrice } from "../server/search.js";
import { cached } from "../server/live.js";

const base={property_id:"example",list_price:"184000",description:{sqft:1000}};
const day=86400000;
const iso=(offset:number)=>new Date(Date.now()+offset*day).toISOString();
test("exclude missing, invalid, pending and contingent prices/listings",()=>{
  for(const value of [0, -1, "", "N/A", null, undefined]) assert.equal(mapRealty({...base,list_price:value}),null);
  for(const flags of [{is_pending:true},{is_contingent:true}])assert.equal(mapRealty({...base,flags}),null);
});
test("gallery, upcoming events, cut and HOA are grounded in provider fields",()=>{
  const event=(n:number)=>({start_date:iso(n),end_date:iso(n+.1)});
  const home=mapRealty({...base,primary_photo:{href:"http://ap.rdcpix.com/0"},
    photos:Array.from({length:18},(_,i)=>({href:"http://ap.rdcpix.com/"+i})),photo_count:18,
    list_date:iso(-3),price_reduced_amount:"15000",price_reduced_date:iso(-1),
    hoa:{fee:"85"},open_houses:[event(-2),event(4),event(1)],virtual_tours:[{href:"https://my.matterport.com/show"}]})!;
  assert.equal(home.photos?.length,8);
  assert.equal(home.photos?.[7],"https://ap.rdcpix.com/7");
  assert.equal(home.photoCount,18);
  assert.equal(home.hoaMonthly,85);
  assert.equal(home.priceDrop,15000);
  assert.ok(home.priceDropAt && home.listedAt && home.priceDropAt>home.listedAt);
  assert.equal(home.tour,"3D tour");
  assert.equal(home.openHouses?.length,2);
  assert.ok(home.openHouses[0].start<home.openHouses[1].start);
  assert.equal(mapRealty({...base,hoa:{fee:85,frequency:"annual"}})?.hoaMonthly,undefined);
});
test("median ignores missing sizes and uses only displayed results",()=>{
  const homes=[184,200,216].map(n=>mapRealty({...base,list_price:n*1000})!);
  const missing=mapRealty({...base,description:{}})!;
  assert.equal(rank([...homes,missing],{}).medianPricePerSqft,200);
  assert.equal(rank(homes.slice(0,2),{}).medianPricePerSqft,192);
  assert.equal(rank([missing],{}).medianPricePerSqft,null);
  assert.equal(rank([...Array(12).fill(homes[0]),homes[1]],{}).medianPricePerSqft,184);
  const [h]=rank([mapRealty({...base,tags:["garage"]})!],{features:["pool"],minSchoolRating:8}).homes;
  assert.deepEqual(h.checks.map(c=>c.status),["unknown","unknown"]);
});
test("repeat searches reuse the original fetch timestamp",async()=>{
  const url=new URL("https://example.invalid/cache-test");
  const first=await cached(url,async()=>({homes:[],rowsReceived:0}));
  const again=await cached(url,async()=>{throw Error("unexpected refetch")});
  assert.equal(again.fetchedAt,first.fetchedAt);
});
test("generic or negated live tags cannot establish a specific amenity",()=>{
  const h=mapRealty({...base,tags:["garage","no_pool","home_office"]})!;
  const row=rank([h],{features:["two-car garage","pool","home office"],flexible:["feature:pool"]}).homes[0];
  assert.deepEqual(row.checks.map(c=>c.status),["unknown","miss","met"]);
});



test("suggest the one filter that recovers the most homes, and relax it upstream",()=>{
  const q={maxPrice:100000,minBeds:4,minSqft:2000};
  const homes=[{beds:1,sqft:2400},{beds:4,sqft:1000}].map(description=>mapRealty({...base,description})!);
  const empty=rank(homes,q);
  assert.equal(empty.total,0);
  assert.equal(empty.suggestion?.id,"maxPrice");
  assert.equal(empty.suggestion?.recoverable,2);
  const relaxed={...q,flexible:["maxPrice"]};
  assert.equal(rank(homes,relaxed).total,2);
  const params=realtyURL("Austin, TX",relaxed).searchParams;
  assert.equal(params.has("price_max"),false);
  assert.equal(params.get("beds_min"),"3");
});

test("quota, temporary request limits and downtime return distinct sample notices",async()=>{
  const original=globalThis.fetch;
  const env=process.env;
  process.env={...env,REALTY_API_KEY:"test-only",RENTCAST_API_KEY:""};
  try {
    for(const [status,message,expected] of [[429,"monthly quota exceeded","quota"],[429,"slow down","rateLimit"],[503,"offline","unavailable"]] as const){
      globalThis.fetch=async()=>new Response(JSON.stringify({message}),{status});
      const result=await search({location:"Austin, TX"});
      assert.equal(result.source,"sample");
      assert.equal(result.liveIssue,expected);
      assert.ok(result.homes.length);
    }
  } finally {globalThis.fetch=original;process.env=env}
});

test("feature evidence distinguishes private, shared, missing and negative statements",()=>{
  const rows=[
    {details:[{category:"Features",text:["Pets allowed"]}],flags:{has_home_gym:true}},
    {tags:["cats_allowed","building_fitness_center"]},
    {description:{text:"Space for a home gym. Nearby pet friendly park."}},
    {description:{text:"No pets allowed."}},
    {description:{text:"Dogs allowed. This unit has a private gym."}},
  ].map((r,id)=>mapRealty({...base,...r,property_id:id})!);
  const q={features:["pet friendly","in-unit gym"],minSchoolRating:8,maxPrice:200000};
  const result=rank(rows,q,"realty");
  assert.deepEqual(result.coverage.map(r=>[r.basis,r.confirmed,r.close,r.ruledOut,r.unknown]),[
    ["filter",5,0,0,0],["none",0,0,0,5],["listing",3,0,1,1],["listing",2,1,0,2]]);
  assert.equal(result.homes.length,4);
  assert.equal(result.homes.find(h=>h.id==="0")?.checks[2].detail,"Listing says: pets allowed");
  assert.equal(result.homes.find(h=>h.id==="1")?.checks[3].detail,"Building gym, not in-unit");
  assert.equal(result.homes.find(h=>h.id==="2")?.checks[3].detail,"Not mentioned in this listing");
  assert.equal(rank(rows,{...q,flexible:["feature:pet friendly"]}).homes.length,5);
});
test("Chicago follow-up keeps the complete query and measures all rentals before hiding no-pets",async()=>{
  const env=process.env;
  process.env={...env,REALTY_API_KEY:"",RENTCAST_API_KEY:""};
  try {
    const first=await search({location:"Chicago, IL",listingType:"rent",minBeds:2,features:["pet friendly"]});
    const changeNote="added: in-unit gym";
    const query={...first.query,features:[...first.query.features!,"in-unit gym"]};
    const next=await search({...query,changeNote});
    assert.deepEqual(next.query,query);
    assert.equal(next.changeNote,changeNote);
    assert.deepEqual(next.coverage.map(r=>[r.confirmed,r.close,r.ruledOut,r.unknown]),[[9,3,0,0],[7,0,1,4],[2,1,0,9]]);
    assert.ok(next.homes.slice(0,2).every(h=>h.checks[2].status==="met"));
    assert.ok(next.homes.every(h=>h.checks[1].status!=="miss"));
  }finally {process.env=env}
});

test("rental intent is inferred for a small unqualified budget only",()=>{
  assert.equal(inferListingType({maxPrice:9999}),"rent");
  assert.equal(inferListingType({maxPrice:10000}),"sale");
  assert.equal(inferListingType({listingType:"sale",maxPrice:9000}),"sale");
  assert.equal(inferListingType({listingType:"rent",maxPrice:12000}),"rent");
  assert.equal(realtyURL("Chicago, IL",{minBeds:2,maxPrice:1500}).pathname,"/for-rent");
  assert.equal(realtyURL("Austin, TX",{minBeds:3,maxPrice:600000}).pathname,"/for-sale");
});

test("apartment ranges keep both endpoints without confirming an ambiguous unit price",()=>{
  for(const fields of [
    {list_price_min:"1350",list_price_max:1600},
    {list_price:"$1,350–$1,600/mo"},
    {price_range:[1350,1600]},
    {list_price_range:{low:1350,high:1600}},
    {list_price:{min:1350,max:1600}}
  ]){
    const h=mapRealty({description:{beds:2},...fields},"rent")!;
    assert.equal(h.price,1350);
    assert.equal(listingPrice(h),"$1,350–$1,600/mo");
    const r=rank([h],{listingType:"rent",minBeds:2,maxPrice:1500},"realty");
    assert.equal(r.homes[0].checks[0].status,"unknown");
    assert.equal(r.budgetHelp?.unverified,true);
  }
  assert.equal(listingPrice(mapRealty({list_price_min:1350},"rent")!),"From $1,350/mo");
  assert.equal(mapRealty({list_price_max:1500},"rent"),null);
});

test("sample rents span every metro and both requested searches have exact matches",()=>{
  const data=sampleHomes().homes.filter(h=>h.listingType==="rent");
  assert.deepEqual(data,sampleHomes().homes.filter(h=>h.listingType==="rent"));
  for(const city of new Set(data.map(h=>h.city))){
    const rentals=data.filter(h=>h.city===city).sort((a,b)=>a.price-b.price);
    assert.equal(rentals.length,12);
    assert.deepEqual(rentals.slice(0,2).map(h=>h.beds),[1,2]);
    assert.ok(rentals[11].price>2.3*rentals[0].price);
  }
  for(const q of [{location:"Chicago, IL",minBeds:2,maxPrice:1500},{location:"Austin, TX",minBeds:3,maxPrice:600000}]){
    const r=rank(sampleHomes(q.location).homes,{...q,listingType:inferListingType(q)});
    assert.ok(r.homes[0].checks.every(c=>c.status==="met"));
    assert.equal(r.budgetHelp,undefined);
  }
});

test("closest budget is the cheapest known price satisfying the other requirements",()=>{
  const homes=[[1,1200],[2,2100],[2,1800]].map(([beds,price])=>mapRealty({list_price:price,description:{beds}},"rent")!);
  const q={listingType:"rent",maxPrice:1500,minBeds:2} as const;
  const r=rank(homes,q);
  assert.equal(r.budgetHelp?.nextBudget,1800);
  assert.equal(r.homes.length,3);
  assert.equal(rank(homes,{...q,maxPrice:1800}).budgetHelp,undefined);
  assert.equal(rank(homes,{...q,minBeds:1}).budgetHelp,undefined);
});

test("advertised apartment floor plans do not inherit an unverified starting rent",()=>{
  const apartment={description:{beds_min:1,beds_max:2},list_price_min:1100};
  const q={listingType:"rent",minBeds:2,maxPrice:1500} as const;
  const units=[1400,1900].map(list_price_max=>mapRealty({...apartment,list_price_max},"rent")!);
  const r=rank(units,q,"realty");
  assert.deepEqual(r.homes.map(h=>h.checks.map(c=>c.status)),[["met","met"],["unknown","met"]]);
  assert.equal(r.homes[0].checks[1].value,"1–2 bd");
  assert.equal(r.budgetHelp,undefined);
});

test("each search logs provider counts before mapping, deduplication and ranking, including cache hits",async()=>{
  const env=process.env,fetch=globalThis.fetch,log=console.log;
  const lines:string[]=[];
  let calls=0;
  try {
    process.env={...env,REALTY_API_KEY:"test-only",RENTCAST_API_KEY:""};
    globalThis.fetch=async()=>{
      calls++;
      return new Response(JSON.stringify({listings:[
        {property_id:"one",list_price_min:1250,list_price_max:1450,description:{beds_min:1,beds_max:2}},
        {property_id:"one",list_price:1450,description:{beds:2}},
        {property_id:"two",list_price:null}
      ]}));
    };
    console.log=(line:string)=>lines.push(line);
    for(let i=0;i<2;i++)await search({location:"Chicago, IL",minBeds:2,maxPrice:1500});
    assert.equal(calls,1);
    assert.equal(lines.length,2);
    for(const line of lines){
      const row=JSON.parse(line);
      assert.deepEqual([row.source,row.listingType,row.rowsReceived,row.rowsKept,row.uniqueRows,row.homesReturned],
        ["live","rent",3,2,1,1]);
    }
  }finally{process.env=env;globalThis.fetch=fetch;console.log=log}
});
