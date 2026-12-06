import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ListingImage";
import { fetchComparisonListings } from "@/lib/public.functions";
import { comparableListingPrices, listingPriceDisplay, MAX_COMPARE_LISTINGS } from "@/lib/marketplace-presentation";
import { Columns2, X } from "lucide-react";

const label=(v:string|null|undefined)=>v?v.replaceAll("_"," "):"Not recorded";
const number=(v:number|null|undefined,suffix="")=>typeof v==="number"&&Number.isFinite(v)&&v>=0?String(v)+suffix:"Not recorded";
export function PropertyComparison({ids,open,onOpenChange,onRemove,onClear}:{ids:string[];open:boolean;onOpenChange:(v:boolean)=>void;onRemove:(id:string)=>void;onClear:()=>void}){
  const load=useServerFn(fetchComparisonListings);
  const query=useQuery({queryKey:["public-listing-comparison",ids],queryFn:()=>load({data:{ids}}),enabled:open&&ids.length>0,staleTime:0,retry:false,refetchOnMount:"always"});
  const rows=!query.isError&&!query.isFetching?query.data?.listings??[]:[];
  const comparable=comparableListingPrices(rows);
  return <>
    {ids.length>0&&<div className="sticky bottom-0 z-30 border-t bg-background/95 px-4 py-3 shadow-lg backdrop-blur" style={{paddingBottom:"calc(0.75rem + env(safe-area-inset-bottom))"}}><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{ids.length} of {MAX_COMPARE_LISTINGS} selected</p><p className="text-xs text-muted-foreground">Compare recorded property details.</p></div><div className="flex flex-wrap gap-2"><Button variant="ghost" className="min-h-11" onClick={onClear}>Clear</Button><Button className="min-h-11 gap-2" disabled={ids.length<2} onClick={()=>onOpenChange(true)}><Columns2 aria-hidden="true" className="h-4 w-4"/>Compare {ids.length}</Button></div></div></div>}
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-5xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Compare properties</DialogTitle><DialogDescription>Current published listing details. Check the source listing before making a decision.</DialogDescription></DialogHeader>
        {query.isError?<div role="alert" className="space-y-3"><p>Could not verify the selected listings.</p><Button onClick={()=>void query.refetch()}>Try again</Button></div>:query.isFetching?<p role="status" className="p-6 text-sm">Checking current listing availability…</p>:<>
          {!!query.data?.unavailable.length&&<div role="status" className="rounded-lg border p-3 text-sm"><p>{query.data.unavailable.length} selected listing(s) are no longer publicly available.</p><Button variant="outline" className="mt-2 min-h-11" onClick={()=>query.data?.unavailable.forEach(onRemove)}>Remove unavailable</Button></div>}
          {rows.length===0?<p className="py-6 text-sm text-muted-foreground">No current public listings to compare.</p>:<>
            {!comparable&&rows.length>1&&<p className="rounded-lg border p-3 text-xs text-muted-foreground">Prices may use different currencies, property types or charging periods. No cheapest-property ranking is inferred.</p>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map(row=>{
                const price=listingPriceDisplay(row);
                return <Card key={row.id} className="min-w-0 overflow-hidden"><div className="relative aspect-[16/10] bg-muted">{row.cover_image&&<ListingImage src={row.cover_image} alt={row.title} className="h-full w-full object-cover"/>}<Button size="icon" variant="secondary" className="absolute right-2 top-2 h-11 w-11 rounded-full" aria-label={"Remove "+row.title+" from comparison"} onClick={()=>onRemove(row.id)}><X className="h-4 w-4"/></Button></div><CardContent className="space-y-3 p-4">
                  <div><h3 className="break-words font-semibold">{row.title}</h3><p className="text-xs text-muted-foreground">{row.city||"Location not recorded"}</p><p className="mt-1 break-words text-xl font-semibold">{price.text}</p>{row.price_qualifier&&row.price_qualifier!=="poa"&&<p className="text-xs capitalize text-muted-foreground">{label(row.price_qualifier)}</p>}</div>
                  <dl className="divide-y text-sm">{[
                    ["Listing type",label(row.listing_type)],["Purpose",label(row.purpose)],["Availability",label(row.status)],["Bedrooms",number(row.bedrooms)],["Bathrooms",number(row.bathrooms)],["Floor area",number(row.floor_area_sqft," sq ft")],["EPC",label(row.epc_rating)],["Tenure",label(row.tenure)],["Furnishing",label(row.furnished)],["Bills included",row.bills_included===true?"Recorded as included":"Not confirmed"]
                  ].map(([key,value])=><div key={key} className="grid grid-cols-2 gap-2 py-2"><dt className="text-muted-foreground">{key}</dt><dd className="break-words capitalize">{value}</dd></div>)}</dl>
                  <Button asChild variant="outline" className="min-h-11 w-full"><Link to="/marketplace/$slug" params={{slug:row.slug}}>View listing</Link></Button>
                </CardContent></Card>;
              })}
            </div>
          </>}
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
