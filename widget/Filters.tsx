import {useEffect,useRef,useState, type MouseEvent} from "react";
import {describeCriteria,type Criteria} from "../server/search";
import {place,withPlace} from "./useSearch";

const labels={
  maxPrice:"Max price",minPrice:"Min price",minBeds:"Beds",minBaths:"Baths",minSqft:"Size (sqft)",
  minLotAcres:"Yard (acres)",minYearBuilt:"Year built",minSchoolRating:"School rating",
  maxCommuteMinutes:"Commute (min)",propertyTypes:"Property type"
};
const common=["pool","garage","home office","fenced yard","single story","basement","pet friendly","in-unit gym"];
const types=["Single Family","Townhouse","Condo","Multi Family","Land","Mobile"];
type Field=Exclude<keyof typeof labels,"propertyTypes">;
type Edit={q:Criteria;set:(q:Criteria)=>void};
type Props={query:Criteria;run:(q:Criteria)=>void};
const title=(id:string)=>labels[id as keyof typeof labels] ?? id.slice(8).replace(/^./,s=>s.toUpperCase());
const toggle=(list:string[]=[],value:string)=>list.includes(value)?list.filter(x=>x!==value):[...list,value];
const has=(q:Criteria,id:string)=>id.startsWith("feature:")?q.features?.includes(id.slice(8)):q[id as keyof Criteria]!=null;
function tidy(q:Criteria) {
  return {...q,flexible:q.flexible?.filter(id=>has(q,id)),features:q.features?.length?q.features:undefined,
    propertyTypes:q.propertyTypes?.length?q.propertyTypes:undefined};
}
function problem(q:Criteria) {
  if((q.minPrice??0)>(q.maxPrice??Infinity)) return "Minimum price must be below the maximum.";
  if((q.locations?.length??0)>5) return "Choose up to five areas.";
  return "";
}
function Mode({q,set}:Edit) {
  return <div className="segment" aria-label="Listing type">{(["sale","rent"] as const).map(mode=>
    <button key={mode} type="button" aria-pressed={(q.listingType??"sale")===mode}
      onClick={()=>{if((q.listingType??"sale")!==mode)set(tidy({...q,listingType:mode,minPrice:undefined,maxPrice:undefined}))}}>
      {mode==="sale"?"Buy":"Rent"}</button>)}</div>;
}
function Priority({q,set,id,compact=false}:Edit & {id:string;compact?:boolean}) {
  const flexible=!!q.flexible?.includes(id);
  const flip=()=>set({...q,flexible:toggle(q.flexible,id)});
  if(compact) return <button className="priority" type="button" aria-label={title(id)+" flexible"}
    aria-pressed={flexible} onClick={flip}>{flexible?"Flexible":"Must"}</button>;
  return <div className="segment">{["Must-have","Flexible"].map((s,i)=>
    <button type="button" key={s} aria-pressed={flexible===!!i} onClick={()=>{if(flexible!==!!i)flip()}}>{s}</button>)}</div>;
}
function Value({id,q,set,presets=false}:Edit & {id:string;presets?:boolean}) {
  if(id.startsWith("feature:")) return <button type="button" className="choice" aria-pressed={!!has(q,id)}
    onClick={()=>set({...q,features:toggle(q.features,id.slice(8))})}>{has(q,id)?"✓ On":"Off"}</button>;
  if(id==="propertyTypes") return <div className="choices">{[...new Set([...types,...q.propertyTypes??[]])].map(t=>
    <button type="button" className="choice" key={t} aria-pressed={!!q.propertyTypes?.includes(t)}
      onClick={()=>set({...q,propertyTypes:toggle(q.propertyTypes,t)})}>{t}</button>)}</div>;
  const n=q[id as Field];
  const change=(value?:number)=>set({...q,[id]:value});
  if(id==="minBeds" || id==="minBaths") {
    const step=id==="minBeds"?1:.5;
    return <div className="stepper">
      <button type="button" aria-label={"Decrease "+title(id)} disabled={n==null} onClick={()=>change((n??0)>step?n!-step:undefined)}>−</button>
      <output>{n==null?"Any":n+"+"}</output>
      <button type="button" aria-label={"Increase "+title(id)} onClick={()=>change((n??0)+step)}>+</button>
    </div>;
  }
  const price=id.endsWith("Price");
  const options=price?(q.listingType==="rent"?[1500,2000,2500]:[400000,500000,600000]):id==="minLotAcres"?[.1,.25,.5]:[];
  return <div className="value">
    <div className="number">{price && <span>$</span>}<input type="number" aria-label={title(id)}
      min={id==="minSchoolRating"?1:0} max={id==="minSchoolRating"?10:undefined}
      step={id==="minLotAcres"?"any":1} placeholder="Any" value={n??""}
      onChange={e=>change(e.target.value===""?undefined:e.target.valueAsNumber)}/></div>
    {presets && !!options.length && <div className="choices">{options.map(v=>
      <button type="button" className="choice" aria-pressed={n===v} key={v} onClick={()=>change(v)}>
        {price?"$"+(v>=10000?v/1000+"k":v.toLocaleString("en-US")):v+" ac"}</button>)}</div>}
  </div>;
}

export function Location({query,run,label}:Props & {label:string}) {
  const [input,setInput]=useState<string|null>(null);
  if(input===null) return <button className="location" onClick={()=>setInput(label==="Across the US"?"":label)}>
    {label}<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="m3 13 10-10q1-1 2 0l2 2q1 1 0 2L7 17l-5 1zM11 5l4 4"/></svg></button>;
  return <form className="locationForm" onSubmit={e=>{
    e.preventDefault();
    const next=withPlace(query,input);
    if(!problem(next)){if(input.trim()!==label)run(next);setInput(null)}
  }}>
    <input aria-label="Location" autoFocus onFocus={e=>e.target.select()} placeholder="City, state or ZIP" value={input}
      onKeyDown={e=>{if(e.key==="Escape")setInput(null)}} onChange={e=>setInput(e.target.value)}/>
    <button aria-label="Search location" className="primary">→</button>
    {problem(withPlace(query,input)) && <span role="alert">Choose up to five areas.</span>}
  </form>;
}

export function Inline({query,run,highlight,savedFilter}:Props & {highlight:string[];savedFilter:React.ReactNode}) {
  const [open,setOpen]=useState("");
  const [draft,set]=useState(query);
  const [anchor,move]=useState({top:0,left:0});
  const box=useRef<HTMLDialogElement>(null);
  const origin=useRef<HTMLButtonElement|null>(null);
  const chips=describeCriteria(query);
  const available=[...Object.keys(labels),...common.map(f=>"feature:"+f)].filter(id=>!has(query,id));
  function close(){box.current?.close();setOpen("");origin.current?.focus({preventScroll:true})}
  function show(e:MouseEvent<HTMLButtonElement>,id:string) {
    const el=e.currentTarget;
    if(el===origin.current && open){close();return}
    origin.current=el;
    move({top:el.offsetTop+el.offsetHeight+7,left:Math.max(12,Math.min(el.offsetLeft,el.parentElement!.clientWidth-312))});
    set(query);setOpen(id);
  }
  useEffect(()=>{
    if(!open)return;
    const el=box.current!;
    const media=matchMedia("(max-width:480px)");
    function position(){
      el.close();
      if(media.matches)el.showModal();else el.show();
    }
    position();
    media.addEventListener("change",position);
    function outside(e:PointerEvent) {
      if(!box.current?.contains(e.target as Node) && !origin.current?.contains(e.target as Node)) setOpen("");
    }
    document.addEventListener("pointerdown",outside);
    const target=origin.current!;
    const resize=new ResizeObserver(()=>{
      move({top:target.offsetTop+target.offsetHeight+7,left:Math.max(12,Math.min(target.offsetLeft,target.parentElement!.clientWidth-312))});
    });
    resize.observe(target.parentElement!);
    const first=box.current?.querySelector<HTMLElement>("input,button:not(.dismiss)");
    first?.focus({preventScroll:true});
    if(first instanceof HTMLInputElement)first.select();
    return ()=>{media.removeEventListener("change",position);resize.disconnect();document.removeEventListener("pointerdown",outside)};
  },[open]);
  function commit(next:Criteria){close();run(tidy(next))}
  const adding=open==="add";
  return <>
    <div className="inlineMode"><Mode q={query} set={run}/>{savedFilter}</div>
    <div className="filters" onKeyDown={e=>{if(e.key==="Escape")close()}}>
      {chips.map(c=><button key={c.id} data-new={highlight.includes(c.id)} aria-haspopup="dialog" aria-expanded={open===c.id} data-must={!c.flexible}
        onClick={e=>show(e,c.id)}>{c.label}<small key={String(c.flexible)}>{c.flexible?"Flexible":"Must"}</small></button>)}
      {!!available.length && <button className="add" aria-haspopup="dialog" aria-expanded={!!open && !has(query,open)} onClick={e=>show(e,"add")}>+ Add</button>}
      {open && <dialog onCancel={close} onClick={e=>{
        const rect=e.currentTarget.getBoundingClientRect();
        if(e.target===e.currentTarget && (e.clientY<rect.top||e.clientY>rect.bottom))close();
      }} aria-label={adding?"Add a criterion":title(open)} ref={box} style={anchor} className="popover">
        <button type="button" className="dismiss" aria-label="Close editor" onClick={close}>✕</button>
        {adding?<><h2>Add a criterion</h2><div className="choices">{available.map(id=>
          <button type="button" key={id} onClick={()=>{
            if(id.startsWith("feature:"))set({...query,features:[...query.features??[],id.slice(8)]});
            else if(id==="minBeds"||id==="minBaths")set({...query,[id]:1});
            setOpen(id);
          }}>{title(id)}</button>)}</div></>:
          <form onSubmit={e=>{e.preventDefault();if(!problem(draft))commit(draft)}}>
            <h2>{title(open)}{open.endsWith("Price") && draft.listingType==="rent"?" per month":""}</h2>
            <Value q={draft} set={set} id={open} presets/>
            <Priority q={draft} set={set} id={open}/>
            {problem(draft) && <span role="alert">{problem(draft)}</span>}
            <div className="between">
              {has(query,open)?<button type="button" className="link" onClick={()=>commit(open.startsWith("feature:")?
                {...query,features:query.features?.filter(f=>f!==open.slice(8))}:{...query,[open]:undefined})}>Remove</button>:
                <button type="button" className="link" onClick={close}>Cancel</button>}
              <button className="primary" disabled={!!problem(draft)||(!has(query,open)&&!has(draft,open))}>Done</button>
            </div>
          </form>}
      </dialog>}
    </div>
  </>;
}

function Range({q,set}:Edit) {
  const rent=q.listingType==="rent";
  const ceiling=Math.max(rent?6000:1500000,q.maxPrice??0,q.minPrice??0);
  const lo=q.minPrice??0,hi=q.maxPrice??ceiling;
  return <div className="range">
    <div style={{left:lo/ceiling*100+"%",right:(1-hi/ceiling)*100+"%"}}/>
    {(["minPrice","maxPrice"] as const).map((id,i)=>
      <input key={id} aria-label={title(id)+" slider"} type="range" min={0} max={ceiling} step={rent?50:5000}
        style={{zIndex:!i&&lo>=ceiling*.95?2:1}} value={i?hi:lo}
        onChange={e=>{const v=e.target.valueAsNumber;set({...q,[id]:i?Math.max(lo,v):Math.min(hi,v)})}}/>)}
  </div>;
}

export function Panel({query,run,original,recent,close}:Props & {original:Criteria;recent:string[];close?:()=>void}) {
  const [q,set]=useState(query);
  const [area,setArea]=useState(place(query));
  const next=withPlace(q,area);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal()},[]);
  function priority(id:string) {
    return has(q,id)?<Priority id={id} compact q={q} set={set}/>:null;
  }
  const form=<form className="panel" onSubmit={e=>{e.preventDefault();if(!problem(next)){run(tidy(next));close?.()}}}>
    <div className="between"><h2>Filters</h2>{close && <button type="button" onClick={close} aria-label="Close filters">✕</button>}</div>
    <label>Location<input value={area} onChange={e=>setArea(e.target.value)} placeholder="Anywhere"/></label>
    {!!recent.filter(x=>x!==area).length && <div className="choices recent"><small>Recent</small>{recent.filter(x=>x!==area).map(x=>
      <button type="button" key={x} onClick={()=>setArea(x)}>{x}</button>)}</div>}
    <Mode q={q} set={set}/>
    <section><h3>{q.listingType==="rent"?"Monthly rent":"Price range"}</h3>
      <div className="prices">{["minPrice","maxPrice"].map(id=><div key={id}>
        <div className="between">{id==="minPrice"?"Min":"Max"}{priority(id)}</div><Value id={id} q={q} set={set}/>
      </div>)}</div>
      <Range q={q} set={set}/>
    </section>
    {["minBeds","minBaths","minSqft","minLotAcres","minYearBuilt","minSchoolRating","maxCommuteMinutes","propertyTypes"].map(id=>
      <section key={id}><div className="between"><h3>{title(id)}</h3>{priority(id)}</div><Value id={id} q={q} set={set}/></section>)}
    <section><h3>Features</h3>{[...new Set([...common,...q.features??[]])].map(f=>
      <div className="between" key={f}><button type="button" className="choice" aria-pressed={!!q.features?.includes(f)}
        onClick={()=>set({...q,features:toggle(q.features,f)})}>{q.features?.includes(f)?"✓ ":"+ "}{title("feature:"+f)}</button>{priority("feature:"+f)}</div>)}</section>
    <div className="apply">
      {problem(next) && <div role="alert">{problem(next)}</div>}
      <button className="primary" disabled={!!problem(next)}>Apply</button>
      <button type="button" className="link" onClick={()=>{set(original);setArea(place(original));run(original);close?.()}}>Reset to my original ask</button>
    </div>
  </form>;
  return close?<dialog ref={dialog} aria-label="Filters" onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>{form}</dialog>:<aside>{form}</aside>;
}
