import "dotenv/config";
import { startTunnel } from "./demo.js";
import { readFileSync } from "node:fs";
import cors from "cors";
import express from "express";
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { activeSource, search, sources } from "./listings.js";
import { criteriaSchema, inputSchema, listingPrice, listingGuidance } from "./search.js";

const WIDGET_URI = "ui://widget/homecafe-v7.html";
function widget() {
  try {
    return readFileSync(new URL("../dist/homecafe.html",import.meta.url),"utf8");
  } catch (error) {
    throw new Error("Cannot read dist/homecafe.html. Run npm run build.",{cause:error});
  }
}
widget();

function summary({homes,total,location,source,liveIssue,coverage,changeNote,budgetHelp}: Awaited<ReturnType<typeof search>>) {
  const lines = [`Showing ${homes.length} of ${total} shortlisted homes in ${location} (${sources[source]}).`];
  if(budgetHelp)lines.push(budgetHelp.unverified?"No verified exact match. Some listings lack unit-specific information.":
    "No exact match in these listings."+(budgetHelp.nextBudget?" Closest qualifying price: "+"$"+budgetHelp.nextBudget.toLocaleString("en-US"):""));
  if(homes.some(h=>h.startingPrice))lines.push("Apartment ranges cover multiple units. Confirm the price for the requested floor plan.");
  if(changeNote)lines.push("Search update · "+changeNote);
  for(const row of coverage)if(row.unknown || row.ruledOut || row.close)lines.push(row.label+" · "+row.note);
  lines.push("Explain any gap to the user in one plain sentence. Never say a home has a feature unless its check is met.");
  if (liveIssue) lines.push(liveIssue==="quota"?"Live listing quota reached.":"Live providers unavailable.");
  if (source !== "sample") {
    lines.push("School ratings and commute times are unavailable. Unknown criteria are unverified.");
    if (location === "Across the US") lines.push("Live coverage is limited to six sampled metros.");
  }
  for (const h of homes.slice(0,5)) {
    const gaps = h.checks.filter(x=>x.status !== "met").map(x=>(coverage.find(row=>row.id===x.id)?.label??x.id)+" — "+x.detail);
    lines.push([h.address,h.city,h.state || h.zip,listingPrice(h),
      gaps.join(", ") || (h.checks.length ? "meets all checked criteria" : "no additional filters")].filter(Boolean).join(" · "));
  }
  if (!total) lines.push("Try loosening a criterion, such as the price limit or required features.");
  lines.push("The widget already shows every home and why it matched, so don't list them all again. Give a one or two sentence take and offer to refine.");
  return lines.join("\n");
}

function createServer() {
  const server = new McpServer({name:"homecafe",version:"1.0.0"});
  registerAppResource(server,"HomeCafe",WIDGET_URI,{mimeType:RESOURCE_MIME_TYPE},async () => ({
    contents:[{uri:WIDGET_URI,mimeType:RESOURCE_MIME_TYPE,text:widget(),
      _meta:{ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:["https://ap.rdcpix.com","https://nh.rdcpix.com","https://p.rdcpix.com"]}}}}],
  }));
  registerAppTool(server,"search_homes",{
    title:"Search US homes",
    description: listingGuidance+" Search US homes using available live providers or clearly labeled samples for sale or rent and show ranked matches in an interactive widget. Translate everyday preferences into the structured fields, using explicit numbers before suggested defaults. For a place description such as somewhere warm, choose several matching cities in locations. For affordable homes use a local budget estimate and mention the assumption. Put unmatched amenities in features. Include both requirements and preferences, marking only nice-to-haves in flexible. Explain tradeoffs since results can include near misses. Always send the COMPLETE set of the user's wants from the whole conversation, including edits made in the widget. Add new wants to the earlier ones. Never drop an earlier want unless the user removes or replaces it. If the user changes only the location, keep every other want. On follow-ups set changeNote using the exact new feature names, e.g. added: in-unit gym. Keep private and shared amenities distinct.",
    inputSchema,
    annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:true},
    _meta:{ui:{resourceUri:WIDGET_URI,visibility:["model","app"]},"openai/outputTemplate":WIDGET_URI,
      "openai/toolInvocation/invoking":"Searching homes…","openai/toolInvocation/invoked":"Found homes"},
  },async args=>{
    const structuredContent = await search(args);
    return {content:[{type:"text",text:summary(structuredContent)}],structuredContent};
  });
  return server;
}

const app = express();
app.use(cors(),express.json());
app.get("/health", (_, res) => res.json({ ok: true, tool: "search_homes" }));
app.all("/mcp",async (req,res)=>{
  try {
    const server = createServer();
    // No Host allowlist: development tunnels assign temporary public names.
    // Quick Tunnels support JSON responses but not server-sent events.
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once("close",()=>{ void Promise.allSettled([transport.close(),server.close()]); });
    await server.connect(transport);
    await transport.handleRequest(req,res,req.body);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.status(500).json({jsonrpc:"2.0",id:req.body?.id ?? null,
      error:{code:-32603,message:"Internal server error"}});
    else res.end();
  }
});

app.get("/",(_,res)=>res.redirect("/preview"));
app.get(["/preview","/api/search"],async (req,res)=>{
  const values: Record<string,unknown> = {};
  for (const [key,value] of Object.entries(req.query)) {
    if (!Object.hasOwn(inputSchema,key) || typeof value !== "string") continue;
    if (["locations","features","propertyTypes","flexible"].includes(key))
      values[key] = value.split(key==="locations"?"|":",").map(s=>s.trim()).filter(Boolean);
    else values[key] = key==="location" || key==="listingType" || key==="changeNote" ? value : Number(value);
  }
  const parsed = criteriaSchema.safeParse(req.path === "/api/search" || Object.keys(values).length ? values : {
    location:"Austin, TX",maxPrice:600000,minBeds:3,minLotAcres:.25,minSchoolRating:8,maxCommuteMinutes:25,
  });
  if (!parsed.success) return res.status(400).json(parsed.error.issues);
  const result = await search(parsed.data);
  res.set("Cache-Control","no-store");
  if (req.path === "/api/search") return res.json(result);
  const json = JSON.stringify(result).replaceAll("<","\\u003c");
  res.type("html").send(widget().replace("<head>",()=>`<head><script>window.__HOMECAFE_PREVIEW__ = ${json}</script>`));
});
const demo = process.argv.includes("--demo");
const port = demo ? 8000 : Number(process.env.PORT || 8000);
const server = app.listen(port,(error?: NodeJS.ErrnoException)=>{
  if (error) {
    console.error(error.code==="EADDRINUSE" ? "Port "+port+" is busy. Stop the app using it and try again." : error.message);
    process.exitCode=1;
    return;
  }
  if (demo) {
    console.log("Data source: "+activeSource());
    startTunnel(server);
    return;
  }
  console.log(`MCP http://localhost:${port}/mcp\nHealth http://localhost:${port}/health\nPreview http://localhost:${port}/preview\nData source: ${activeSource()}`);
});
