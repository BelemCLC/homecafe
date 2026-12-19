import {useEffect, useRef, useState} from "react";
import {flushSync} from "react-dom";
import type {App} from "@modelcontextprotocol/ext-apps";
import type {Criteria} from "../server/search";
import type {SearchResult} from "./App";

export function normalized(result:SearchResult):Criteria {
  return {...result.query,listingType:result.listingType,
    flexible:result.criteria.filter(c=>c.flexible).map(c=>c.id)};
}

export function place(q:Criteria) {
  return [q.location,...q.locations ?? []].filter(Boolean).join(" · ") || "Across the US";
}
export function withPlace(q:Criteria, input:string):Criteria {
  const locations=input.split(/[·|]/).map(x=>x.trim()).filter(Boolean);
  const location=locations[0];
  return {...q,location:locations.length===1 && location!=="Across the US"?location:undefined,
    locations:locations.length>1?locations:undefined};
}

async function fetchSearch(app:App|null, query:Criteria):Promise<SearchResult> {
  if (app) {
    const response=await app.callServerTool({name:"search_homes",arguments:query});
    if (response.isError || !response.structuredContent) throw Error("Search failed");
    return response.structuredContent as SearchResult;
  }
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries(query)) {
    if(value!=null) params.set(key,Array.isArray(value)?value.join(key==="locations"?"|":","):String(value));
  }
  const response=await fetch("/api/search?"+params);
  if(!response.ok) throw Error("Search failed");
  return response.json();
}

function summary(r:SearchResult) {
  return [r.location,r.listingType==="rent"?"Rent":"Buy",...r.criteria.map(c=>c.label+(c.flexible?" (flexible)":""))].join(" · ");
}
function changed(before:SearchResult,after:SearchResult) {
  const diff=after.criteria.filter(c=>!before.criteria.some(b=>b.id===c.id && b.label===c.label && b.flexible===c.flexible));
  const removed=before.criteria.filter(b=>!after.criteria.some(c=>c.id===b.id));
  if(diff.length && !removed.length && before.location===after.location && before.listingType===after.listingType &&
    diff.every(c=>!before.criteria.some(b=>b.id===c.id))) {
    const added=diff.map(c=>c.label+(c.flexible?" (flexible)":"")).join(", ");
    return "added "+added+" · kept "+summary(before);
  }
  return [before.location!==after.location && after.location,
    before.listingType!==after.listingType && (after.listingType==="rent"?"Rent":"Buy"),
    ...diff.map(c=>c.label+(c.flexible?" (flexible)":"")), ...removed.map(c=>"Removed "+c.label)
  ].filter(Boolean).join(" · ") || after.location;
}

export function useSearch(initial:SearchResult,app:App|null) {
  const [result,setResult]=useState(initial);
  const [pending,setPending]=useState<Criteria|null>(null);
  const [failed,setFailed]=useState<Criteria>();
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [recent,setRecent]=useState([initial.location]);
  const serial=useRef(Promise.resolve());
  const revision=useRef(0);
  const timer=useRef<number|undefined>(undefined);
  const fade=useRef<number|undefined>(undefined);
  useEffect(()=>()=> {
    revision.current++;
    clearTimeout(timer.current);
    clearTimeout(fade.current);
  },[]);
  function run(input:Criteria) {
    const query:Criteria=JSON.parse(JSON.stringify(input));
    const current=++revision.current;
    clearTimeout(timer.current);
    clearTimeout(fade.current);
    setPending(query);
    setNotice("");
    setError("");
    setFailed(undefined);
    // Only the most recent settled edit can start after the previous call finishes.
    timer.current=window.setTimeout(()=>{
      serial.current=serial.current.then(async()=>{
        if(current!==revision.current) return;
        try {
          const next=await fetchSearch(app,query);
          if(current!==revision.current) return;
          if(!next.query || !Array.isArray(next.homes)) throw Error("Outdated server");
          const label=changed(result,next);
          const display=()=>{
            if(current!==revision.current) return;
            setResult(next);
            setRecent(old=>[next.location,...old.filter(x=>x!==next.location)].slice(0,4));
            setNotice(label);
            fade.current=window.setTimeout(()=>setNotice(""),5000);
            setPending(null);
          };
          if(document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            await document.startViewTransition(()=>flushSync(display)).updateCallbackDone;
          } else display();
          if(current!==revision.current)return;
          if(app) {
            const text="User changed the HomeCafe search to: "+(summary(next)+" · Complete query "+JSON.stringify(next.query)).replace(/[\r\n]+/g," ");
            try { await app.updateModelContext({content:[{type:"text",text}]}); }
            catch { if(current===revision.current) setError("Results updated. ChatGPT couldn’t sync your new filters."); }
          }
        } catch {
          if(current===revision.current) {
            setPending(null);
            setFailed(query);
            setError("Couldn’t update the search. Your previous results are still here.");
          }
        }
      });
    },600);
  }
  return {result,retry:failed?()=>run(failed):undefined,query:pending ?? normalized(result),busy:!!pending,run,error,notice,recent};
}
