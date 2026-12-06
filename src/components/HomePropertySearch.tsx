import { useRef,useState } from "react";
import { Link,useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { MapPin,Search,Sparkles,ArrowRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { aiParseSearch } from "@/lib/ai-search.functions";
import type { AiSearchResult } from "@/lib/ai-property-search";
import { HOME_SEARCH_CATEGORIES,homeSearchFilters,describeHomeFilters,type HomeSearchCategory } from "@/lib/home-search";
const labels:Record<HomeSearchCategory,string>={sale:"Buy",rent:"Rent",hmo:"Rooms & HMO",commercial:"Commercial"};

export function HomePropertySearch(){
  const [category,setCategory]=useState<HomeSearchCategory>("sale");
  const [location,setLocation]=useState(""),[radius,setRadius]=useState(0);
  const [query,setQuery]=useState(""),[draft,setDraft]=useState<AiSearchResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [mode,setMode]=useState<"location"|"ai">("location");
  const lock=useRef(false),navigate=useNavigate(),parse=useServerFn(aiParseSearch);
  function clear(){setError("");setDraft(null);}
  async function interpret(){
    if(lock.current||query.trim().length<3||query.trim().length>300)return;
    lock.current=true;setBusy(true);clear();
    try{setDraft(await parse({data:{query:query.trim()}}));}
    catch{setError("Unable to prepare search filters. Retry or use the location search.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <div id="property-search" className="scroll-mt-24 min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-elevated sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Find your next property</p><h2 className="mt-1 font-display text-2xl font-bold tracking-tight">Search Gabley</h2></div></div>
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Search method">
      <Button type="button" variant={mode==="location"?"default":"ghost"} className="min-h-11 gap-1.5" aria-pressed={mode==="location"} disabled={busy} onClick={()=>{setMode("location");clear();}}><MapPin className="h-4 w-4" aria-hidden="true"/>Location</Button>
      <Button type="button" variant={mode==="ai"?"default":"ghost"} className="min-h-11 gap-1.5" aria-pressed={mode==="ai"} disabled={busy} onClick={()=>{setMode("ai");clear();}}><Sparkles className="h-4 w-4" aria-hidden="true"/>AI search</Button>
    </div>
    {mode==="location"?<form className="space-y-3" onSubmit={e=>{e.preventDefault();try{setError("");const filters=homeSearchFilters({category,location,radius});void navigate({to:"/marketplace",search:filters});}catch(e){setError(e instanceof Error?e.message:"Check your search.");}}}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Property category">{HOME_SEARCH_CATEGORIES.map(value=><Button key={value} type="button" variant={category===value?"default":"outline"} aria-pressed={category===value} className="min-h-11 whitespace-normal px-2" onClick={()=>{setCategory(value);setError("");}}>{labels[value]}</Button>)}</div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]"><div className="min-w-0 space-y-1"><Label htmlFor="home-location">Town or postcode</Label><Input id="home-location" maxLength={80} value={location} onChange={e=>{setLocation(e.target.value);if(!e.target.value.trim())setRadius(0);setError("");}} autoComplete="off" placeholder="e.g. Luton, LU1 or Manchester" className="min-h-12"/></div><div className="space-y-1"><Label htmlFor="home-radius">Search radius</Label><select id="home-radius" value={radius} disabled={!location.trim()} onChange={e=>setRadius(Number(e.target.value))} className="min-h-12 w-full rounded-md border bg-background px-2 text-sm">{[0,1,3,5,10,15,25,40].map(n=><option key={n} value={n}>{n===0?"This area":n+" miles"}</option>)}</select></div></div>
      <Button type="submit" className="min-h-12 w-full gap-2"><Search className="h-4 w-4" aria-hidden="true"/>Search {labels[category].toLowerCase()} properties</Button>
      <p className="text-xs text-muted-foreground">Leave the location empty to browse all available listings in this category. Refine price, bedrooms and map area on the results page.</p>
    </form>:<form className="space-y-3" onSubmit={e=>{e.preventDefault();void interpret();}}>
      <div className="space-y-1"><Label htmlFor="home-ai-query">Describe your search</Label><Input id="home-ai-query" value={query} disabled={busy} maxLength={300} onChange={e=>{setQuery(e.target.value);clear();}} placeholder="2 bed flat in Luton under £1,200 pcm" className="min-h-12"/></div>
      <p className="text-xs text-muted-foreground">Only submit property criteria, not personal details. Your description may be processed by the configured AI provider. Review the filters before searching; keyword fallback is available.</p>
      <Button type="submit" className="min-h-12 w-full gap-2" disabled={busy||query.trim().length<3}><Sparkles className="h-4 w-4" aria-hidden="true"/>{busy?"Preparing filters…":"Prepare search filters"}</Button>
      {draft&&<div className="min-w-0 space-y-2 rounded-xl border bg-muted/20 p-3" aria-live="polite"><p className="font-medium text-sm">{draft.mode==="ai"?"Review suggested filters":"Keyword search ready"}</p><p className="text-xs text-muted-foreground">{draft.mode==="ai"?"These are proposed search criteria, not verified property results.":"AI filters could not be prepared. You can search with the keyword instead."}</p><div className="flex flex-wrap gap-2">{describeHomeFilters(draft.filters).map((label,index)=><span key={index} className="max-w-full break-words rounded-md border bg-card px-2 py-1 text-xs">{label}</span>)}</div><Button type="button" className="min-h-11 w-full gap-2" onClick={()=>void navigate({to:"/marketplace",search:draft.filters})}>Search with these filters<ArrowRight className="h-4 w-4" aria-hidden="true"/></Button></div>}
    </form>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-2 text-sm"><Link to="/marketplace" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline">Browse all listings <ArrowRight className="h-3.5 w-3.5" aria-hidden="true"/></Link><Link to="/property-matches" className="inline-flex min-h-11 items-center text-muted-foreground hover:underline">Match properties</Link><Link to="/saved-properties" className="inline-flex min-h-11 items-center text-muted-foreground hover:underline">Saved properties</Link></div>
  </div>;
}
