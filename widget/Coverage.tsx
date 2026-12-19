import type {SearchResult,Ranked} from "./App";
import {describeCriteria,type Criteria} from "../server/search";
import {normalize} from "../server/evidence";
import {place} from "./useSearch";

type Row=SearchResult["coverage"][number];
const total=(r:Row)=>r.confirmed+r.close+r.unknown+r.ruledOut;
const methods={filter:"Search filter",listing:"Listing text or details",none:"Not available"};

export function changes(q:Criteria,note="") {
  const wants=[{id:"location",label:place(q)},{id:"listingType",label:q.listingType==="rent"?"Rent":"Buy"},...describeCriteria(q)];
  const text=" "+normalize(note.split(" · kept ")[0])+" ";
  const added=wants.filter(w=>{
    const key=normalize(w.label);
    const alternatives=[key,normalize(w.id.replace(/([a-z])([A-Z])/g,"$1 $2"))];
    if(w.id==="location")alternatives.push(key.replace(/ [a-z]{2}$/,""));
    if(w.id==="minBeds"||w.id==="minBaths")alternatives.push(key.slice(0,-1));
    return alternatives.some(a=>a && text.includes(" "+a+" "));
  });
  const ids=added.map(w=>w.id);
  const kept=wants.filter(w=>!ids.includes(w.id)).map(w=>w.label);
  const message=/^added\b/i.test(note)&&added.length?"added "+added.map(w=>w.label).join(", "):note;
  return {wants,ids,message:message+(added.length && kept.length?" · kept "+kept.join(", "):"")};
}

export function CoverageTable({rows}:{rows:Row[]}) {
  if(!rows?.length)return null;
  return <table className="methods">
    <caption>What we could check for this search</caption>
    <thead><tr><th scope="col">Want</th><th scope="col">How we checked</th><th scope="col">Confirmed</th></tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}><th scope="row">{row.label}</th>
      <td>{methods[row.basis]}</td><td>{row.confirmed} of {total(row)}</td></tr>)}</tbody>
  </table>;
}

export function DataCheck({result,homes,active,choose,ask}:{result:SearchResult;homes:Ranked[];active:string;
  choose:(id:string)=>void;ask:(text:string)=>void}) {
  const rows=(result.coverage??[]).filter(row=>row.unknown);
  if(!rows?.length)return null;
  const top=homes.filter(h=>h.address).slice(0,3);
  const addresses=top.map(h=>[h.address,h.city,h.state,h.zip].filter(Boolean).join(", ")).join(" · ");
  function verify(label:string){
    const action=result.source==="sample"?"These addresses are fictional examples. Explain how to verify this requirement for a real home in this area.":
      "Check reliable sources for each address and cite them. Say when evidence is missing.";
    ask("Can you check “"+label+"” for "+(addresses||result.location)+"? "+action);
  }
  return <section className="dataCheck" aria-label="Data check">
    <h2>Data check</h2>
    <p>We checked {total(rows[0])} listings before ranking and hiding mismatches. Filters below apply to the {homes.length} cards.</p>
    {rows.map(row=><div className="gapRow" key={row.id}>
      <div><strong>{row.label}</strong> · {row.note}</div>
      <div className="gapActions">
        <button aria-pressed={active===row.id} onClick={()=>choose(active===row.id?"":row.id)}>
          {active===row.id?"✓ Confirmed only":"Show only confirmed"}<span className="sr"> for {row.label}</span></button>
        <button className="link" onClick={()=>verify(row.label)}>Ask ChatGPT to check {top.length?"the top "+top.length:"the area"}<span className="sr"> for {row.label}</span></button>
      </div>
    </div>)}
  </section>;
}
