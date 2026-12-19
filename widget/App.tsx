import {bedrooms} from "../server/search";
import {DataCheck,changes} from "./Coverage";
import expandIcon from "./assets/expand.svg";
import expandDark from "./assets/expand-dark.svg";
import collapseIcon from "./assets/collapse.svg";
import {Heart,useSaved} from "./Saved";
import {Chip,Details,Photo,Signals,Source,address,price,why} from "./Listing";
import { useMemo, useState, useEffect } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import {Inline,Location,Panel} from "./Filters";
import {normalized,place,useSearch} from "./useSearch";
import type { rank, Criteria } from "../server/search";

export type SearchResult = ReturnType<typeof rank> & {
  changeNote?:string;liveIssue?:"unavailable"|"quota"|"rateLimit"; fetchedAt?:number; query: Criteria; location: string; listingType: "sale" | "rent"; source: "sample" | "realty" | "rentcast";
};
type Home = SearchResult["homes"][number];
type Check = Home["checks"][number];
export type Ranked = Home & { misses:Check[]; required:Check[]; unverified:number };
const gap = (c:Check) => c.status==="miss" || c.status==="close";

function awards(h:Ranked, group:Ranked[]) {
  return [!h.unverified && group.every(x=>x.misses.length>h.misses.length || (x.misses.length===h.misses.length && x.score<=h.score)) && "Best match",
    h.sqft !== null && group.every(x=>x.sqft !== null && x.sqft<=h.sqft!) && "Most space",
    group.every(x=>x.price>=h.price) && "Lowest price"].filter(Boolean).join(" · ");
}

type Props = {result:SearchResult; app:App|null; full:boolean; setFull:(value:boolean)=>void};
export function Results({result:initial,app,full,setFull}:Props) {
  const {result,query,busy,run,error,notice,recent,retry}=useSearch(initial,app);
  const {criteria,budgetHelp}=result;
  const [announcing,announce]=useState(!!initial.changeNote);
  const [confirmed,choose]=useState("");
  const active=result.coverage?.find(row=>row.id===confirmed);
  useEffect(()=>{
    if(!announcing)return;
    const stop=setTimeout(()=>announce(false),5000);
    return ()=>clearTimeout(stop);
  },[announcing]);
  useEffect(()=>{if(busy){announce(false);choose("")}},[busy]);
  const follow=changes(result.query,announcing?result.changeNote:notice);
  const homes=useMemo(()=>result.homes.filter(h=>Number.isFinite(h.price) && h.price>0),[result]);
  const [now,tick]=useState(()=>Date.now());
  const [detail,open]=useState<{id:string;wasFull:boolean;offset:number;scroll:number}|null>(null);
  useEffect(()=>{
    tick(Date.now());
    const timer=setInterval(()=>tick(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[result]);
  const flex=useMemo(()=>new Set(criteria.filter(c=>c.flexible).map(c=>c.id)),[criteria]);
  const [sheet,setSheet]=useState(false);
  const [sort,setSort]=useState("Best match");
  const sorts=["Best match","Price low to high","Price high to low","Newest","Biggest price drop"];
  const available=(s:string)=>s==="Newest"?homes.some(h=>h.listedAt!=null):
    s==="Biggest price drop"?homes.some(h=>h.priceDrop!=null):true;
  const order=available(sort)?sort:"Best match";
  useEffect(()=>{
    const narrow=matchMedia("(max-width: 780px)");
    const reset=()=>setSheet(false);
    narrow.addEventListener("change",reset);
    return ()=>narrow.removeEventListener("change",reset);
  },[]);
  const [selected,setSelected] = useState<string[]>([]);
  const [compare,setCompare] = useState(false);

  const ranked = useMemo(()=>homes.map(h=>({...h,
    misses:h.checks.filter(c=>gap(c)&&!flex.has(c.id)),
    required:h.checks.filter(c=>!flex.has(c.id)),
    unverified:h.checks.filter(c=>!flex.has(c.id)&&c.status==="unknown").length,
  })).sort((a,b)=>{
    if(order==="Price low to high")return a.price-b.price;
    if(order==="Price high to low")return b.price-a.price;
    if(order==="Newest")return (b.listedAt??0)-(a.listedAt??0);
    if(order==="Biggest price drop")return (b.priceDrop??-1)-(a.priceDrop??-1);
    // Stable sort preserves the server's coverage-aware best-match order.
    return 0;
  }),[homes,flex,order]);
  const {saved,toggle,warning}=useSaved(!app);
  const [onlySaved,filterSaved]=useState(false);
  const keyOf=(h:Home)=>[result.source,h.listingType,h.id].join(":");
  const favorites=ranked.filter(h=>saved.has(keyOf(h)));
  const visible=active?ranked.filter(h=>h.checks.some(c=>c.id===active.id && c.status==="met")):onlySaved?favorites:ranked;
  const savedFilter=<button className="savedFilter" aria-pressed={onlySaved}
    title="Saved homes in this search" onClick={()=>{choose("");filterSaved(!onlySaved)}}>
    <Heart filled={onlySaved}/>Saved ({favorites.length})</button>;
  const needsCheck=visible.filter(h=>!h.misses.length && h.unverified).length;
  const near=visible.filter(h=>h.misses.length).length;
  const fits=visible.length-near-needsCheck;
  const counts=!visible.length ? (active?"No confirmations on these cards":onlySaved?"No saved homes in this search":"No close matches") :
    criteria.some(c=>!c.flexible)?
    [fits+(fits===1?" fits":" fit")+" all must-haves",near+" near "+(near===1?"miss":"misses"),needsCheck && needsCheck+" to verify"].filter(Boolean).join(" · "):
    visible.length+" "+(visible.length===1?"home":"homes");
  const multi = new Set(homes.map(h=>h.city)).size>1;
  const group = selected.flatMap(id=>ranked.filter(h=>h.id===id));
  useEffect(()=>{setSelected(ids=>ids.filter(id=>homes.some(h=>h.id===id)))},[homes]);
  const panel={query,run,original:normalized(initial),recent};
  const update=announcing && result.changeNote?follow.message:notice;
  const message=update && <div className="update" role="status">Updated: {update} → {counts}</div>;
  function ask(text:string) {
    if (!app) return alert(text);
    app.sendMessage({role:"user",content:[{type:"text",text}]}).catch(()=>alert(text));
  }
  function view(h:Home) {
    if (!h.url) return ask("Tell me more about "+address(h,false)+". Is it a good fit for me?");
    if (!app) window.open(h.url,"_blank","noopener,noreferrer");
    else app.openLink({url:h.url}).catch(()=>alert("Couldn’t open the listing."));
  }
  async function expand() {
    if (!app) return setFull(!full);
    try {
      const response = await app.requestDisplayMode({mode:full?"inline":"fullscreen"});
      setFull(response.mode==="fullscreen");
    } catch { alert("This view isn’t available here."); }
  }
  function comparisonButton(h:Home) {
    const active=selected.includes(h.id);
    return <button aria-pressed={active} disabled={!active && selected.length>=3}
      onClick={()=>setSelected(active?selected.filter(id=>id!==h.id):[...selected,h.id])}>
      {active?"✓ Comparing":"Compare"}</button>;
  }
  function showHome(h:Ranked) {
    open({id:h.id,wasFull:full,offset:document.querySelector(".rail")?.scrollLeft??0,scroll:window.scrollY});
    window.scrollTo(0,0);
    if(!full && app) app.requestDisplayMode({mode:"fullscreen"}).then(r=>setFull(r.mode==="fullscreen")).catch(()=>{});
  }
  const current=ranked.find(h=>h.id===detail?.id);
  if (current && detail) return <Details h={current} result={result} now={now} ask={ask}
    view={()=>view(current)} compare={comparisonButton(current)} back={()=>{
      open(null);
      if(!detail.wasFull && full && app) {
        setFull(false);
        app.requestDisplayMode({mode:"inline"}).then(r=>setFull(r.mode==="fullscreen")).catch(()=>setFull(true));
      }
      requestAnimationFrame(()=>{
        document.querySelector(".rail")?.scrollTo(detail.offset,0);
        window.scrollTo(0,detail.scroll);
        document.querySelectorAll<HTMLButtonElement>(".detailLink")[visible.indexOf(current)]?.focus({preventScroll:true});
      });
    }}/>;
  if (compare) return <main className="comparison">
    <header><button onClick={()=>setCompare(false)}>← Back</button><h1>Comparing {group.length} homes</h1></header>
    <div className="tableWrap" tabIndex={0}>
      <table><thead><tr><th scope="col">Your criteria</th>{group.map(h=>
        <th key={h.id} scope="col"><small>{awards(h,group)}</small><b>{price(h)}</b>
          <span>{address(h,multi)}</span></th>)}</tr></thead>
        <tbody>{criteria.map(c=><tr key={c.id}><th scope="row">{c.label}{flex.has(c.id)&&<small>Flexible</small>}</th>
          {group.map(h=><td key={h.id}><Chip h={h} ask={ask} source={result.source} check={h.checks.find(x=>x.id===c.id)!}/></td>)}</tr>)}
          <tr><th scope="row">Beds / baths</th>{group.map(h=><td key={h.id}>{bedrooms(h)} bd · {h.baths ?? "?"} ba</td>)}</tr>
          <tr><th scope="row">Type</th>{group.map(h=><td key={h.id}>{h.propertyType || "?"}</td>)}</tr>
        </tbody></table>
    </div>
    <button className="primary" onClick={()=>ask("Which of these homes fits me best, and why? "+group.map(h=>address(h)).join("; "))}>Ask ChatGPT which fits me best</button>
    <Source result={result} now={now}/>
  </main>;

  return <main className={full?"expanded":"compact"}>
    {full && <Panel key={JSON.stringify(query)} {...panel}/>}
    {full && sheet && <Panel {...panel} close={()=>setSheet(false)}/>}
    <div className="results">
    <header><div className="heading">
      {full?<h1>{result.location}</h1>:<Location query={query} label={busy?place(query):result.location} run={run}/>}
      <div className="summary"><span aria-live="polite">{counts}</span>
        {result.source==="sample"?<span className="source">Sample data</span>:<span className="source met">Live · {result.source==="realty"?"Realtor.com":"RentCast"}</span>}</div></div>
      <button onClick={expand}>{full?<img className="collapseIcon" alt="" src={collapseIcon}/>:<>
        <img className="lightIcon" alt="" src={expandIcon}/><img className="darkIcon" alt="" src={expandDark}/></>}{full?"Collapse":"Expand"}</button>
    </header>
    <div className="progress">{busy && <div role="progressbar" aria-label="Updating homes"/>}</div>
    {(error || result.liveIssue) && <div className="warning" role="status">
      <span>{error || (result.liveIssue==="quota"?"Live listing quota used up. Showing sample homes until the quota resets.":
        result.liveIssue==="rateLimit"?"Live listing request limit reached. Showing sample homes. Try again later.":"Live listings are unavailable right now, showing sample homes.")}</span>
      {(!error || retry) && <button disabled={busy} onClick={retry ?? (()=>run(query))}>Retry</button>}
    </div>}
    {warning && <div role="status" className="update">{warning}</div>}
    {full?<div className="toolbar">
      <button className="mobileFilters" onClick={()=>setSheet(true)}>Filters</button>
      {savedFilter}
      <label>Sort <select value={order} onChange={e=>setSort(e.target.value)}>
        {sorts.map(s=><option key={s} disabled={!available(s)}>{s}</option>)}</select></label>
    </div>:<Inline query={query} run={run} highlight={follow.ids} savedFilter={savedFilter}/>}
    {message}
    {active && <div className="confirmedBar"><span>Confirmed only · {active.label}</span>
      <button className="link" onClick={()=>choose("")}>Show all homes</button></div>}
    <div className="matches" aria-busy={busy} inert={busy}>
    {!onlySaved && !active && budgetHelp && <section className="empty budgetHelp" aria-label="Budget options">
      {budgetHelp.unverified?<><h2>We couldn’t confirm an exact match in these listings.</h2>
        <p>Check the details marked “?” before relying on the advertised price for a {budgetHelp.beds}-bed home.</p></>:<>
      <h2>No {budgetHelp.beds}-bed {result.listingType==="rent"?"rentals":"homes for sale"} under ${budgetHelp.maxPrice.toLocaleString("en-US")}{budgetHelp.otherRequirements?" that meet all your must-haves":""} in these listings.</h2>
      <p>{budgetHelp.nextBudget?"The closest is $"+budgetHelp.nextBudget.toLocaleString("en-US")+". ":
          "Try a wider search. "}{homes.length?"You can still compare the near misses below.":""}</p></>}
      <div className="choices">
        {budgetHelp.nextBudget && <button className="primary" onClick={()=>run({...query,maxPrice:budgetHelp.nextBudget})}>
          Raise budget to ${budgetHelp.nextBudget.toLocaleString("en-US")}</button>}
        {budgetHelp.beds>1 && <button onClick={()=>run({...query,minBeds:budgetHelp.beds-1})}>
          Try {budgetHelp.beds-1} {budgetHelp.beds===2?"bed":"beds"}</button>}
        {!budgetHelp.nextBudget && <button onClick={()=>run({...query,flexible:[...query.flexible??[],"maxPrice"]})}>Make budget flexible</button>}
      </div>
    </section>}
    {active && !visible.length?<div className="empty"><h2>These cards don’t confirm {active.label.toLowerCase()}</h2>
      <p>Check the listing details or ask ChatGPT to help verify it below.</p>
      <button onClick={()=>choose("")}>Show all homes</button></div>:onlySaved && !favorites.length?<div className="empty"><h2>No saved homes in this search</h2>
      <p>Tap a heart to save a home, then return here to see your picks.</p>
      <button onClick={()=>filterSaved(false)}>Show all homes</button></div>:!homes.length ? budgetHelp?null:<div className="empty">
      <h2>No close matches in {result.location}</h2>
      {result.suggestion?<><p>{result.suggestion.recoverable?
        "Making "+result.suggestion.label+" flexible would qualify "+result.suggestion.recoverable+" "+(result.suggestion.recoverable===1?"home.":"homes."):
        "Try relaxing "+result.suggestion.label+" to widen your search."}</p>
        <button className="primary" onClick={()=>run({...query,flexible:[...query.flexible??[],result.suggestion!.id]})}>Make it flexible</button></>:
        <><p>Try a nearby city or widen the search area.</p><button onClick={()=>run({...query,location:undefined,locations:undefined})}>Search across the US</button></>}
    </div> :
      <div key={JSON.stringify([result.query,onlySaved])} className={full?"grid":"rail"} tabIndex={0} aria-label="Matching homes">
        {visible.map(h=>{
          return <article key={h.id} onClick={e=>{
            if(!(e.target as Element).closest("button,dialog"))showHome(h);
          }}>
            <Photo h={h} index={homes.findIndex(x=>x.id===h.id)} save={
              <button className="save" aria-pressed={saved.has(keyOf(h))} aria-label={"Save "+address(h)}
                onClick={()=>toggle(keyOf(h))}><Heart filled={saved.has(keyOf(h))}/></button>}/>
            <div className="body">
              <button className="detailLink" aria-label={"Home details for "+address(h)} onClick={()=>showHome(h)}>{price(h)}</button>
              <div className="muted">{address(h,multi)}</div>
              <div>{bedrooms(h)} bd · {h.baths ?? "?"} ba · {h.sqft?.toLocaleString("en-US") ?? "?"} sqft</div>
              <Signals h={h} result={result} now={now}/>
              <div className="checks">{h.checks.map(c=><Chip key={c.id} check={c} h={h} source={result.source} ask={ask}/>)}</div>
              <div className="why" title={why(h)}><strong>Why it’s here</strong> {why(h)}</div>
              <div className="actions"><button onClick={()=>h.url?view(h):showHome(h)}>{h.url?"View listing":"Details"}</button>
                {comparisonButton(h)}</div>
            </div>
          </article>;
        })}
      </div>}
    </div>
    <Source result={result} now={now}/>
    <DataCheck result={result} homes={ranked} active={confirmed} choose={id=>{filterSaved(false);choose(id);
      document.querySelector(".results")?.scrollIntoView({block:"start"})}} ask={ask}/>
    {!!group.length && <footer><span role="status">{group.length===1?"1 home selected. Add 1 or 2 more.":group.length+" homes selected"}</span>
      <button className="primary" disabled={busy || group.length<2} onClick={()=>setCompare(true)}>Compare side by side</button></footer>}
    </div>
  </main>;
}
