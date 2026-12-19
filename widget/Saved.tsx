import {useState,useRef} from "react";

type State=Record<string,unknown> & {homeCafeSaved?:string[]};
declare global {
  interface Window {
    openai?: { widgetState?:State|null; setWidgetState?:(state:State)=>void|Promise<void> }
  }
}
const storageKey="homecafe.saved.v1";
function readSaved(preview:boolean) {
  try {
    const ids=preview?JSON.parse(localStorage.getItem(storageKey)??"[]"):window.openai?.widgetState?.homeCafeSaved;
    return new Set<string>(Array.isArray(ids)?ids.filter(id=>typeof id==="string"):[]);
  } catch { return new Set<string>(); }
}

// Keep only source-qualified IDs, never private queries or stale listing snapshots.
export function useSaved(preview:boolean) {
  const [saved,setSaved]=useState(()=>readSaved(preview));
  const [warning,warn]=useState("");
  const queue=useRef(Promise.resolve());
  function toggle(key:string) {
    const next=new Set(saved);
    if(next.has(key))next.delete(key);else next.add(key);
    setSaved(next);
    queue.current=queue.current.then(async()=>{
      try {
        if(preview)localStorage.setItem(storageKey,JSON.stringify([...next]));
        else if(window.openai?.setWidgetState)
          await window.openai.setWidgetState({...window.openai.widgetState,homeCafeSaved:[...next]});
        else throw Error("Session only");
        warn("");
      } catch {warn("Saved changes are available only while this widget is open.")}
    });
  }
  return {saved,toggle,warning};
}
export function Heart({filled}:{filled:boolean}) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={filled?"currentColor":"none"}
    stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M12 21C10 19.3 2 13.8 2 8.1A5.4 5.4 0 0 1 12 5.3a5.4 5.4 0 0 1 10 2.8C22 13.8 14 19.3 12 21Z"/>
  </svg>;
}
