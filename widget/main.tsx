import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useApp } from "@modelcontextprotocol/ext-apps/react";
import {changes} from "./Coverage";
import type {Criteria} from "../server/search";
import { Results, type SearchResult } from "./App";
import "./styles.css";
import "./edit.css";
import "./listing.css";
import "./polish.css";

declare global {
  interface Window { __HOMECAFE_PREVIEW__?: SearchResult }
}

function theme(value?: string) {
  if (value) document.documentElement.dataset.theme = value;
}

function Loading({query}:{query?:Criteria}) {
  const {wants,ids}=changes(query??{},query?.changeNote);
  return <main className="loading" aria-busy="true">
    <header><div><h1 role="status">Searching…</h1>
    <div className="summary">Checking your criteria</div></div></header>
    {query?<div className="pendingWants">{wants.map(w=><span key={w.id}>{w.label}
      {("flexible" in w && w.flexible)?" · Flexible":""}{ids.includes(w.id)&&<strong>+ New</strong>}</span>)}</div>:<>
    <div aria-hidden="true" className="skeletonFilters"><i/><i/></div>
    <div aria-hidden="true" className="skeletonFilters">{[1,2,3,4,5,6].map(i=><i key={i}/>)}</div></>}
    <div className="rail" aria-hidden="true">{[1,2,3,4,5].map(i=><article key={i}>
      <div className="thumb"/><div className="body"><i/><i/><i/><div className="checks"><i/><i/><i/><i/><i/></div><i/><i/><div className="actions"><i/><i/></div></div>
    </article>)}</div>
  </main>;
}

function Connected() {
  const [result, setResult] = useState<SearchResult>();
  const [query,setQuery]=useState<Criteria>();
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const { app, isConnected, error } = useApp({
    appInfo: { name: "HomeCafe", version: "1.0.0" },
    capabilities: {},
    onAppCreated(app) {
      app.ontoolinput = ({ arguments: args }) => {
        setQuery(args as Criteria);
        setFailed(false);
        setResult(undefined);
      };
      app.ontoolresult = response => {
        setFailed(!!response.isError || !response.structuredContent);
        setResult(response.structuredContent as SearchResult | undefined);
      };
      app.onhostcontextchanged = context => {
        theme(context.theme);
        if (context.displayMode) setFull(context.displayMode === "fullscreen");
      };
    },
  });
  useEffect(() => {
    if (!isConnected) return;
    const context = app?.getHostContext();
    theme(context?.theme);
    setFull(context?.displayMode === "fullscreen");
  }, [app, isConnected]);
  if (error || failed) return <p role="alert">HomeCafe couldn’t load your search. Please try again in ChatGPT.</p>;
  if (!result || !isConnected) return <Loading query={query}/>;
  return <Results key={JSON.stringify([result.query,result.location,result.criteria,result.homes.map(h=>h.id)])}
    result={result} app={app} full={full} setFull={setFull}/>;
}

function Preview({result}: {result: SearchResult}) {
  const [full,setFull] = useState(false);
  return <Results result={result} app={null} full={full} setFull={setFull}/>;
}

const preview = window.__HOMECAFE_PREVIEW__;
const options=new URLSearchParams(location.search);
if (preview) theme(options.get("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"));
createRoot(document.getElementById("root")!).render(preview ? options.get("state")==="loading"?<Loading query={{...preview.query,changeNote:preview.changeNote}}/>:<Preview result={preview}/> : <Connected/>);
