export type Home = {
  id: string; address: string; city: string; state: string; zip: string;
  listingType: "sale" | "rent"; price: number; priceMax?: number; startingPrice?: boolean; beds: number | null; baths: number | null;
  sqft: number | null; lotAcres: number | null; yearBuilt: number | null;
  bedsMin?:number; bedsMax?:number;
  propertyType: string; schoolRating: number | null; commuteMin: number | null;
  features: string[]; lat: number | null; lng: number | null;
  listedAt?: number; priceDrop?: number; priceDropAt?: number;
  url?: string; photo?: string; photos?: string[]; photoCount?: number;
  hoaMonthly?: number; description?: string;
  newListing?: boolean; reduced?: boolean; tour?: "3D tour" | "Virtual tour";
  openHouses?: {start:number; end:number; zone?:string}[];
};

type Metro = [city: string, state: string, zip: string, sale: number, rent: number];
const metros: Metro[] = [
  ["Austin","TX","78704",540000,2100],
  ["Denver","CO","80205",580000,2300],
  ["Raleigh","NC","27603",440000,1900],
  ["Phoenix","AZ","85016",430000,1900],
  ["Columbus","OH","43214",290000,1550],
  ["Seattle","WA","98103",850000,2700],
  ["Nashville","TN","37206",470000,2050],
  ["Atlanta","GA","30307",410000,1950],
  ["Chicago","IL","60614",360000,2200],
  ["Tampa","FL","33603",420000,2100],
  ["Los Angeles","CA","90026",990000,3200],
  ["San Diego","CA","92104",920000,3000],
  ["Portland","OR","97214",530000,2150],
  ["Salt Lake City","UT","84105",550000,1950],
  ["Dallas","TX","75206",400000,1950],
  ["Houston","TX","77008",340000,1800],
  ["Minneapolis","MN","55408",330000,1750],
  ["Charlotte","NC","28205",410000,1850],
  ["Boston","MA","02130",810000,3200],
  ["New York","NY","10025",900000,3800],
  ["Philadelphia","PA","19103",280000,1700],
  ["Kansas City","MO","64111",270000,1500],
  ["Boise","ID","83702",490000,1850],
];

// Keep the tool's budget guidance in sync with the sample inventory.
export const sampleMedians = metros.map(([city, state, , sale, rent]) =>
  `${city} ${state} ${sale / 1000}k/${rent}`
).join(", ");

const states = "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming"
  .split("|").sort((a,b) => b.length - a.length);

export function isNationwide(location = "") {
  return /^(anywhere|us|usa|nationwide|united states)?$/i.test(location.trim());
}

type Location = { city?: string; state?: string; zip?: string };
export function parseLocation(location = ""): Location {
  if (isNationwide(location)) return {};
  const input = location.trim().toLowerCase().replace(/[,\s]+/g, " ");
  if (/^\d{5}$/.test(input)) return { zip: input };
  const title = (s: string) => s.replace(/\b[a-z]/g, c => c.toUpperCase());
  // Preserve bare metro names such as New York and Kansas City.
  const metro = metros.find(([city]) => city.toLowerCase() === input);
  if (metro) return { city: metro[0], state: metro[1] };
  for (const entry of states) {
    const state = entry.slice(0,2);
    for (const suffix of [state.toLowerCase(), entry.slice(3).toLowerCase()]) {
      if (input === suffix) return { state };
      if (input.endsWith(" " + suffix))
        return { city: title(input.slice(0, -suffix.length - 1)), state };
    }
  }
  return { city: title(input) };
}

const streets = ["Ridgeview Dr","Cedar Hollow Ln","Willow Bend Ct","Maple Crest Ave",
  "Juniper Way","Oak Glen Rd","Ashland St","Spring Hill Dr","Parkside Ave","Birch Ln"];
const extras = [
  ["pool","Phoenix","Austin","Tampa","Dallas","Houston"],
  ["basement","Chicago","Columbus","Minneapolis","Boston"],
  ["mountain view","Denver","Salt Lake City","Boise"],
  ["water view","Seattle","Tampa","San Diego"],
];

function generate([city,state,zip,sale,rent]: Metro): Home[] {
  let seed = 2166136261;
  for (const c of city || zip || state) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  const random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 2**32);
  const int = (min: number,max: number) => min + Math.floor(random() * (max-min+1));
  const options = ["garage","home office","fireplace","fenced yard","single story",
    "ev charger","updated kitchen","basement","pool","hardwood floors",
    ...extras.filter(([, ...cities]) => cities.includes(city)).map(([feature]) => feature)];
  // Stratify the 12 rentals so even small city samples span the whole budget range.
  const rentalBeds=[2,2,3,1,3,4,1,2,5,2,1,3];
  const rentFactors=[.62,.83,1.05,.72,1.12,1.29,.55,.96,1.4,1.01,.87,1.19];
  return Array.from({length:48}, (_,i) => {
    const rental = i % 4 === 3;
    const slot=Math.floor(i/4);
    const draw=int(1,5); // Preserve the sale inventory's seeded random sequence.
    const beds=rental ? rentalBeds[slot] : draw;
    const sqft = 550 + beds*420 + int(0,600);
    const kind = random();
    const propertyType = kind < .65 ? "Single Family" : kind < .85 ? "Townhouse" : "Condo";
    const variation=random();
    const factor=Math.max(.55,Math.min(1.4,rentFactors[slot]+(variation-.5)*.05));
    const price = rental ? Math.round(rent*factor/25)*25 :
      Math.round(sale*Math.sqrt(sqft/2100)*(.8+variation*.4)/1000)*1000;
    return {
      id: [city,state,zip,i].join("-"), city,state,zip,
      address: `${100 + i*100 + int(0,99)} ${streets[int(0,streets.length-1)]}`,
      listingType: rental ? "rent" : "sale", price, beds,
      baths: Math.ceil(.6*beds) + (random()<.35 ? .5 : 0), sqft, propertyType,
      lotAcres: propertyType === "Single Family" ? int(6,55)/100 : null,
      yearBuilt: int(1955,2024), schoolRating: int(5,10), commuteMin: int(8,38),
      // Fictional rental policies exercise both explicit restrictions and unreported amenities.
      description:rental?["Pets allowed. Private gym.","Dogs allowed. Fitness center.","No pets.",
        "Cats allowed.","Pets welcome. Home gym.",undefined,"Pet friendly.",undefined,
        "Pets allowed.","Pets allowed.",undefined,undefined][Math.floor(i/4)]:undefined,
      features: [...new Set(options.filter(() => random()<.34))], lat:null, lng:null,
    };
  });
}

export function sampleHomes(location = "") {
  const {city,state,zip} = parseLocation(location);
  const matches = metros.filter(([c,s,z]) =>
    (!city || city === c) && (!state || state === s) && (!zip || zip === z));
  const label = zip || [city,state].filter(Boolean).join(", ") || "United States";
  // Leave unknown geography blank rather than inventing a ZIP or state.
  if (!matches.length) matches.push([city ?? "", state ?? "", zip ?? "",450000,2000]);
  return { homes: matches.flatMap(generate), label };
}
