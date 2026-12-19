import "dotenv/config";
import { mapRealty, realtyURL, requestRealty } from "../server/realty.js";
import { safeMessage } from "../server/live.js";

async function probe() {
  const url = realtyURL(process.argv[2] || "Austin, TX",{});
  console.log(safeMessage("Host: "+url.host+"\nPath: "+url.pathname+url.search));
  const response = await requestRealty(url);
  console.log("HTTP status:",response.status);
  const raw = safeMessage(await response.text());
  let data;
  try { data = JSON.parse(raw); } catch { data = null; }
  const listings = Array.isArray(data?.listings) ? data.listings : [];
  console.log("Top-level keys:",Object.keys(data ?? {}));
  console.log("Listings found:",listings.length);
  console.log("First listing keys:",Object.keys(listings[0] ?? {}));
  if (!listings.length) console.log(raw.slice(0,1500));
  if (!response.ok || data?.status==="error" || !Array.isArray(data?.listings)) {
    throw new Error("Probe failed: "+JSON.stringify(data?.errors ?? response.status));
  }
  let count = 0;
  for (const row of listings) {
    const home = mapRealty(row);
    if (!home) continue;
    console.log([home.address,home.city,home.state,"$"+home.price,
      (home.beds ?? "?")+" bd",(home.baths ?? "?")+" ba",(home.sqft ?? "?")+" sqft",
      "photo "+(home.photo?"yes":"no")].join(" · "));
    if (++count===3) break;
  }
}
probe().catch(error=>{console.error(safeMessage(String(error)));process.exitCode=1;});
