import {createFileRoute,Link} from "@tanstack/react-router";
import {useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Heart,RefreshCw,Search,Bookmark,Trash2} from "lucide-react";
import {PublicHeader} from "@/components/PublicHeader";
import {PublicFooter} from "@/components/PublicFooter";
import {ListingCard} from "@/components/ListingCard";
import {PropertyComparison} from "@/components/marketplace/PropertyComparison";
import {Button} from "@/components/ui/button";
import {Card,CardContent} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {useAuth} from "@/lib/use-auth";
import {listSavedProperties,setSavedProperty} from "@/lib/public.functions";
import {MAX_COMPARE_LISTINGS,toggleComparedListing} from "@/lib/marketplace-presentation";
import {toast} from "sonner";

export const Route=createFileRoute("/saved-properties")({ssr:false,head:()=>({meta:[{title:"Saved properties — Gabley"},{name:"robots",content:"noindex,nofollow"}]}),component:SavedPropertiesPage});
const stamp=(value:string)=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleString("en-GB",{timeZone:"Europe/London"}):"Not recorded";

function SavedPropertiesPage(){
 const auth=useAuth();
 return <div className="min-h-screen bg-background"><PublicHeader/><main id="main-content" className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:py-12">
   <header className="space-y-3 border-b pb-5"><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground"><Heart className="h-4 w-4 text-primary" aria-hidden="true"/>Your property search</p><h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Saved properties</h1><p className="max-w-2xl text-sm text-muted-foreground">Revisit your shortlist, check current published details and compare up to three properties. Saving does not reserve a property or arrange a viewing.</p><div className="flex flex-wrap gap-2"><Button asChild variant="outline" className="min-h-11 gap-2"><Link to="/saved-searches"><Bookmark className="h-4 w-4" aria-hidden="true"/>Saved searches</Link></Button><Button asChild className="min-h-11 gap-2"><Link to="/marketplace"><Search className="h-4 w-4" aria-hidden="true"/>Find properties</Link></Button></div></header>
   {auth.loading?<p role="status" className="text-sm text-muted-foreground">Checking account…</p>:auth.user?<Shortlist key={auth.user.id} userId={auth.user.id}/>:<Card><CardContent className="space-y-3 p-6"><h2 className="font-semibold">Sign in to your shortlist</h2><p className="text-sm text-muted-foreground">Saved properties are linked to your account, not this browser. Sign in to view or manage them.</p><Button asChild className="min-h-11"><Link to="/auth" search={{redirect:"/saved-properties"}}>Sign in</Link></Button></CardContent></Card>}
 </main><PublicFooter/></div>;
}
function Shortlist({userId}:{userId:string}){
 const read=useServerFn(listSavedProperties),write=useServerFn(setSavedProperty),qc=useQueryClient();
 const [page,setPage]=useState(1),[selected,setSelected]=useState<string[]>([]),[compareOpen,setCompareOpen]=useState(false),[removing,setRemoving]=useState<string|null>(null);
 const lock=useRef(false),results=useRef<HTMLDivElement>(null);
 const key=["saved-properties",userId] as const;
 const query=useQuery({queryKey:[...key,page],queryFn:()=>read({data:{page,expected_user_id:userId}}),retry:false,staleTime:0,gcTime:0,refetchOnWindowFocus:true});
 const data=query.isError?undefined:query.data;
 async function remove(id:string){
   if(lock.current)return;
   lock.current=true;setRemoving(id);
   try{
     const result=await write({data:{listing_id:id,saved:false,expected_user_id:userId}});
     if(result.saved)throw Error("Removal not confirmed");
     qc.setQueryData(["saved-property-state",userId,id],result);
     setSelected(items=>items.filter(item=>item!==id));
     if(data?.items.length===1&&page>1)setPage(p=>Math.max(1,p-1));
     toast.success("Removed from shortlist");
   }catch{toast.error("Unable to confirm removal. Refresh and try again.");}
   finally{await qc.invalidateQueries({queryKey:key});lock.current=false;setRemoving(null);}
 }
 function go(next:number){setPage(next);results.current?.scrollIntoView({block:"start"});}
 return <section ref={results} aria-label="Your saved properties" className="scroll-mt-24 space-y-4">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Your shortlist</h2><p role="status" className="text-xs text-muted-foreground">{query.isError?"Unable to verify current records":query.isFetching?"Checking current details…":data?data.matchedCount+" saved · checked "+stamp(data.checkedAt)+" UK time":"Loading…"}</p></div><Button variant="outline" className="min-h-11 gap-2" disabled={query.isFetching||!!removing} onClick={()=>void query.refetch()}><RefreshCw className="h-4 w-4" aria-hidden="true"/>Refresh</Button></div>
   {query.isError?<Card><CardContent className="space-y-2 p-5" role="alert"><p>Unable to verify your saved properties. No stale listing details are shown.</p><Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></CardContent></Card>:!data||query.isFetching?<p className="rounded-xl border p-6 text-sm text-muted-foreground" role="status">Checking your account and current publication status…</p>:data.items.length===0?<Card><CardContent className="space-y-3 p-6"><p className="font-medium">{page===1?"No saved properties yet":"No properties on this page"}</p><p className="text-sm text-muted-foreground">Tap the heart on any public property to keep it here.</p><Button asChild variant="outline"><Link to="/marketplace">Browse marketplace</Link></Button></CardContent></Card>:<div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
     {data.items.map(item=><article key={item.id} className="min-w-0 space-y-2 rounded-xl border bg-card p-3">
       {item.listing?<><ListingCard l={{...item.listing,is_hmo:item.listing.is_hmo??undefined}} compare={{selected:selected.includes(item.id),disabled:selected.length>=MAX_COMPARE_LISTINGS,toggle:()=>setSelected(ids=>toggleComparedListing(ids,item.id))}}/><Badge variant="outline" className="capitalize">{item.listing.status.replaceAll("_"," ")}</Badge></>:<div className="space-y-2 rounded-lg border border-dashed p-4"><h3 className="font-semibold">Listing no longer publicly available</h3><p className="text-xs text-muted-foreground">This saved reference is retained. Private or withdrawn listing details are not displayed.</p></div>}
       <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"><p className="text-xs text-muted-foreground">Saved {stamp(item.savedAt)} UK time</p><Button type="button" variant="outline" size="sm" className="min-h-11 gap-1" disabled={!!removing} onClick={()=>void remove(item.id)}><Trash2 className="h-4 w-4" aria-hidden="true"/>{removing===item.id?"Removing…":"Remove"}</Button></div>
     </article>)}
   </div>}
   {data&&!query.isFetching&&(data.hasPrevious||data.hasNext)&&<nav aria-label="Shortlist pages" className="flex items-center justify-between gap-2 rounded-xl border p-3"><Button variant="outline" className="min-h-11" disabled={!data.hasPrevious||!!removing} onClick={()=>go(page-1)}>Previous</Button><p className="text-sm tabular-nums">Page {page}</p><Button variant="outline" className="min-h-11" disabled={!data.hasNext||!!removing} onClick={()=>go(page+1)}>Next</Button></nav>}
   {data?.limited&&<p className="text-xs text-muted-foreground">The shortlist display is limited to the first 100 pages.</p>}
   <p className="text-xs text-muted-foreground">Prices are current published asking prices, not recorded historical changes or completed sale prices. Price-change alerts are not yet available for individual saved properties.</p>
   <PropertyComparison ids={selected} open={compareOpen} onOpenChange={setCompareOpen} onRemove={id=>setSelected(ids=>ids.filter(value=>value!==id))} onClear={()=>{setSelected([]);setCompareOpen(false);}}/>
 </section>;
}
