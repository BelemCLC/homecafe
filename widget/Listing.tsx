import {bedrooms,listingPrice} from "../server/search";
import {CoverageTable} from "./Coverage";
import house from "./assets/house.svg";
import {useEffect,useRef,useState,type ReactNode} from "react";
import type {SearchResult, Ranked} from "./App";

type Home=SearchResult["homes"][number];
type Check=Home["checks"][number];
type Ask=(text:string)=>void;
const statuses={met:"Met",close:"Close",miss:"Miss",unknown:"Unknown"};
const icons={met:"✓",close:"≈",miss:"✕",unknown:"?"};
const names:Record<string,string>={minPrice:"Min price",maxPrice:"Max price",minBeds:"Beds",minBaths:"Baths",minSqft:"Size",minLotAcres:"Lot",minYearBuilt:"Year built",minSchoolRating:"Schools",maxCommuteMinutes:"Commute",propertyTypes:"Property type"};
const name=(id:string)=>names[id] ?? id.slice(8).replace(/^./,s=>s.toUpperCase());
const usd=(n:number)=>"$"+n.toLocaleString("en-US",{maximumFractionDigits:2});
export const price=listingPrice;
export const address=(h:Home,region=true)=>[h.address,h.city,region && h.state,h.city?"":h.zip].filter(Boolean).join(", ") || "Address unavailable";
const tints=["#e6eee8","#ece7df","#e3e9f0","#efe6e4","#e9e6f0","#e4ecec"];
const days=86400000;

export function why(h:Ranked) {
  const n=h.required.length;
  const met=h.required.filter(c=>c.status==="met").length;
  if(!h.checks.length) return "No additional filters to check";
  if(!n) return h.checks.filter(c=>c.status==="met").length+" of "+h.checks.length+" preferences met";
  const detail=h.misses.find(c=>c.status==="miss") ?? h.misses[0];
  if(detail) return met+"/"+n+" met · "+detail.detail;
  if(h.unverified) return met+"/"+n+" met · "+h.unverified+" unverified";
  const relaxed=h.checks.find(c=>c.status==="miss" || c.status==="close");
  return (n===1?"Meets your must-have":"Meets all "+n+" must-haves")+(relaxed?" · "+relaxed.detail+" (flexible)":"");
}

function Badge({h}:{h:Ranked}) {
  const misses=h.misses.filter(c=>c.status==="miss").length;
  const status=misses?"miss":h.misses.length?"close":h.unverified?"unknown":"met";
  const text=misses?"Misses "+misses+" must-have"+(misses===1?"":"s"):
    h.misses.length?"Close match":h.unverified?"Needs verification":h.required.length?"Fits all must-haves":"Search result";
  return <strong className={"badge "+status}>{icons[status]} {text}</strong>;
}

export function Photo({h,index,gallery=false,save}:{h:Ranked;index:number;gallery?:boolean;save?:ReactNode}) {
  const [bad,reject]=useState<string[]>([]);
  const [position,move]=useState(0);
  const start=useRef<{x:number;y:number}|null>(null);
  const suppress=useRef(false);
  const available=(h.photos?.length?h.photos:h.photo?[h.photo]:[]).filter(url=>!bad.includes(url));
  const images=gallery?available:available.slice(0,5);
  const i=position<images.length?position:0;
  const current=images[i];
  const total=h.photoCount ?? available.length;
  const step=(delta:number)=>move((i+delta+images.length)%images.length);
  return <div className={"thumb"+(gallery?" gallery":"")+(images.length>1?" swipe":"")+(current?" hasPhoto":"")}
    style={{background:tints[index%6]}}
    onPointerDown={e=>{
      suppress.current=false;
      if(images.length<2 || (e.target as Element).closest("button"))return;
      start.current={x:e.clientX,y:e.clientY};
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerCancel={()=>{start.current=null}}
    onPointerUp={e=>{
      const first=start.current;
      start.current=null;
      if(!first)return;
      const dx=e.clientX-first.x;
      if(Math.abs(dx)>32 && Math.abs(dx)>Math.abs(e.clientY-first.y)){
        step(dx<0?1:-1);
        suppress.current=true;
      }
    }}
    onClickCapture={e=>{if(suppress.current && e.detail){e.stopPropagation();suppress.current=false}}}
    onKeyDown={e=>{
      if(images.length>1 && ["ArrowLeft","ArrowRight"].includes(e.key)){
        e.preventDefault();
        const delta=e.key==="ArrowLeft"?-1:1;
        step(delta);
        e.currentTarget.querySelectorAll<HTMLButtonElement>(".dots button")[(i+delta+images.length)%images.length]?.focus();
      }
    }}>
    {current?<img className="listingImage" draggable={false} src={current} alt={"Photo "+(i+1)+" of "+address(h)} onError={()=>reject(prev=>[...prev,current])}/>:
      <div className="missing"><img alt="" src={house}/>{bad.length?"Photo unavailable":"No photo yet"}</div>}
    <Badge h={h}/>{save}
    {gallery && images.length>1 && <>
      <button aria-label="Previous photo" onClick={()=>step(-1)}>‹</button>
      <button aria-label="Next photo" onClick={()=>step(1)}>›</button>
    </>}
    {!gallery && images.length>1 && <div className="dots" role="group" aria-label={"Preview photos for "+address(h)}>
      {images.map((url,j)=><button key={url} aria-label={"Photo "+(j+1)+" of "+images.length}
        aria-pressed={j===i} onClick={()=>move(j)}/>)}
    </div>}
    {current && <span className="counter" aria-live="polite">{gallery?
      (i+1)+" / "+total+(total>images.length?" · "+images.length+" available here":""):
      total+" photo"+(total===1?"":"s")}</span>}
  </div>;
}

function openLabel(h:Home,now:number) {
  const event=h.openHouses?.find(e=>e.start>now);
  if(!event)return;
  const opts={timeZone:event.zone};
  const weekday=new Intl.DateTimeFormat("en-US",{...opts,weekday:"short",...(event.start-now>=7*days?{month:"short",day:"numeric"}:{})});
  const time=new Intl.DateTimeFormat("en-US",{...opts,hour:"numeric",minute:"2-digit"});
  const clock=(v:number)=>time.format(v).replace(":00","").replace(/\s+/g," ");
  let start=clock(event.start);
  const end=clock(event.end);
  if(start.slice(-2)===end.slice(-2)) start=start.slice(0,-3);
  const zone=new Intl.DateTimeFormat("en-US",{...opts,timeZoneName:"short"}).formatToParts(event.start).find(p=>p.type==="timeZoneName")?.value;
  return "Open house "+weekday.format(event.start)+" "+start+"–"+end+" "+zone;
}

export function Signals({h,result,now}:{h:Home;result:SearchResult;now:number}) {
  const age=h.listedAt && h.listedAt<=now ? Math.floor((now-h.listedAt)/days) : undefined;
  const fresh=age!==undefined?age<7:!h.listedAt && h.newListing;
  const open=openLabel(h,now);
  const median=result.medianPricePerSqft;
  const discount=median && h.pricePerSqft && h.pricePerSqft<=median*.95 ?
    Math.min(99,Math.round(100*(1-h.pricePerSqft/median))):0;
  const cut=h.priceDrop && h.priceDrop>0 ? "Price cut "+(h.priceDrop%1000===0?usd(h.priceDrop/1000)+"k":usd(h.priceDrop)):
    h.reduced?"Price reduced":undefined;
  return <div className="signals">
    {fresh && <span className="signal">New</span>}
    {age!==undefined && <span>{age===0?"Listed today":"Listed "+age+" day"+(age===1?"":"s")+" ago"}</span>}
    {h.tour && <span className="signal">{h.tour}</span>}
    {cut && <span className="signal">{cut}{h.priceDropAt && h.priceDropAt<=now?
      " · "+new Date(h.priceDropAt).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"}):""}</span>}
    {open && <span className="signal">{open}</span>}
    {discount>0 && <span className="saving">{discount}% below this search’s median $/sqft</span>}
  </div>;
}

function explain(check:Check,source:SearchResult["source"]) {
  if(source!=="sample" && check.id==="minSchoolRating")return "This listing source doesn’t provide school ratings.";
  if(source!=="sample" && check.id==="maxCommuteMinutes")return "This listing source doesn’t provide travel times to downtown.";
  if(check.id.startsWith("feature:"))return check.basis==="none"?"This source doesn’t provide feature information.":
    "We checked this listing's features and description. "+check.detail+".";
  return name(check.id)+" information is missing from this listing.";
}
function Dialog({children,close,title}:{children:ReactNode;close:()=>void;title:string}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal()},[]);
  return <dialog ref={ref} className="explain" aria-label={title} onCancel={close} onClick={e=>{e.stopPropagation();if(e.target===ref.current)close()}}>
    <div className="between"><h2>{title}</h2><button aria-label="Close" onClick={close}>✕</button></div>
    {children}
  </dialog>;
}
export function Chip({check,h,source,ask,statusOnly=false}:{check:Check;h:Home;source:SearchResult["source"];ask:Ask;statusOnly?:boolean}) {
  const [show,setShow]=useState(false);
  const label=name(check.id);
  const status=check.status;
  if(status!=="unknown")return <span className={"chip "+status} title={check.detail}>
    <span aria-hidden="true">{icons[status]}</span>
    {statusOnly?statuses[status]:<><span className="sr">{statuses[status]}: </span>{check.value}</>}</span>;
  const reason=check.id.endsWith("Price")?check.detail:explain(check,source);
  const question=check.id==="minSchoolRating"?"What are the schools like near "+address(h)+"?":
    check.id==="maxCommuteMinutes"?"How long is the commute to downtown from "+address(h)+"?":
    "Can you verify "+label.toLowerCase()+" for "+address(h)+"?";
  return <>
    <button className="chip unknown" title={reason} aria-haspopup="dialog"
      onClick={e=>{e.stopPropagation();setShow(true)}}>? {statusOnly?"Unknown":check.id.startsWith("feature:") && check.basis!=="none"?check.value:label}</button>
    {show && <Dialog title={label+" · Unknown"} close={()=>setShow(false)}>
      <p>{reason} It counts as neither a match nor a miss.</p>
      {source==="sample" && <p>This is a fictional listing. Ask about the area only.</p>}
      <button className="primary" onClick={()=>{setShow(false);ask(source==="sample"?
        "What should I check about "+label.toLowerCase()+" when searching in "+([h.city,h.state].filter(Boolean).join(", ")||h.zip)+"?":question)}}>Ask ChatGPT</button>
    </Dialog>}
  </>;
}

export function Source({result,now}:{result:SearchResult;now:number}) {
  const [show,setShow]=useState(false);
  const sample=result.source==="sample";
  const minutes=result.fetchedAt==null?null:Math.max(0,Math.floor((now-result.fetchedAt)/60000));
  const age=minutes===null?"":minutes===0?"just now":minutes<60?minutes+" min ago":Math.floor(minutes/60)+" hr ago";
  return <div className="provenance">
    {sample?<span className="sampleWarning">Sample data, not real homes</span>:
      <span>Listings from {result.source==="realty"?"Realtor.com data via RapidAPI":"RentCast"}{age && " · updated "+age}</span>}
    <button className="link" onClick={()=>setShow(true)}>How we ranked these</button>
    {show && <Dialog title="How we ranked these" close={()=>setShow(false)}>
      <p>When most listings leave a must-have unverified, homes with more of those wants confirmed come first. Then we prefer fewer missed or close must-haves. Then we add up points for all checks, including flexible ones. Lower prices break ties.</p>
      <ul>{(["met","close","miss","unknown"] as const).map((s,i)=>
        <li key={s}><span className={"chip "+s}>{icons[s]} {statuses[s]}</span>
        {["Meets your target · 2 points","Just outside your target · 1 point","Outside your target · 0 points","Unverified, no miss · ½ point"][i]}</li>)}</ul>
      <CoverageTable rows={result.coverage}/>
      <p>We hide explicit conflicts with required features. For other checks we allow up to {Math.max(1,Math.floor(result.criteria.length/4))} outright {result.criteria.length<8?"miss":"misses"}, counting only must-haves. Flexible criteria affect points without excluding a home. Other sorts reorder the same shortlist.</p>
      {!sample && <p>School ratings and commute times aren’t in live listing data yet. Ask ChatGPT to look them up for a specific home.
        {result.source==="rentcast"?" RentCast also lacks amenity tags here.":" Listing tags may be incomplete."}</p>}
      {result.medianPricePerSqft!=null && <p>Median for homes shown with known size: {usd(result.medianPricePerSqft)}/sqft{result.listingType==="rent"?" per month":""}. This compares asking prices within this search only.</p>}
      {!sample && <p>Updates reflect the oldest fetch in this search. Listings are cached for up to an hour.</p>}
    </Dialog>}
  </div>;
}

export function Details({h,result,now,back,view,compare,ask}:{h:Ranked;result:SearchResult;now:number;
  back:()=>void;view:()=>void;compare:ReactNode;ask:Ask}) {
  const facts=[
    ["Beds",bedrooms(h)],["Baths",h.baths],["Interior",h.sqft?h.sqft.toLocaleString("en-US")+" sqft":null],
    ["Lot",h.lotAcres!=null?h.lotAcres+" ac":null],["Year built",h.yearBuilt],["Type",h.propertyType],
    ["HOA",h.hoaMonthly!=null?usd(h.hoaMonthly)+"/mo":null],
    [h.listingType==="rent"?"Rent / sqft":"Price / sqft",h.pricePerSqft?usd(h.pricePerSqft)+(h.listingType==="rent"?"/mo":""):null],
  ];
  return <main className="details">
    <header><button autoFocus onClick={back}>← Back</button><h1>Home details</h1></header>
    <div className="overview">
      <Photo h={h} gallery index={result.homes.findIndex(x=>x.id===h.id)}/>
      <div className="intro">
        <h2>{price(h)}</h2><div>{address(h)}</div>
        <Signals h={h} result={result} now={now}/>
        <div className="why"><strong>Why it’s here</strong> {why(h)}</div>
        {h.description && <p className="excerpt">{h.description}</p>}
        <div className="detailActions">{h.url && <button className="primary" onClick={view}>View listing</button>}{compare}
          <button onClick={()=>ask("Tell me more about "+address(h)+". Is it a good fit for me?"+(result.source==="sample"?" This is a sample home. Use the provided facts only.":""))}>Ask ChatGPT about this home</button></div>
      </div>
    </div>
    <h2>Key facts</h2>
    <dl>{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value==null || value===""?"Not provided":value}</dd></div>)}</dl>
    <h2>Match breakdown</h2>
    {!result.criteria.length?<p>No additional criteria in this search.</p>:<div className="tableWrap">
      <table><thead><tr>{["Criterion","Your target","This home","Status"].map(t=><th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{result.criteria.map((c,i)=>{
          const check=h.checks[i];
          return <tr key={c.id}><th scope="row">{name(c.id)}{c.flexible && <small>Flexible</small>}</th>
            <td>{c.id.startsWith("feature:")?"Yes":c.label}</td>
            <td>{check.status==="unknown"?"Not provided":c.id.startsWith("feature:")?check.detail:check.value}</td>
            <td><Chip h={h} source={result.source} ask={ask} check={check} statusOnly/></td></tr>;
        })}</tbody>
      </table>
    </div>}
    <Source result={result} now={now}/>
  </main>;
}
