import { useState } from "react";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { currentLondonDate } from "@/lib/tenant-rent";
import { emptyQuoteDraft, MAX_QUOTE_DRAFTS, reviewQuoteDraft, type QuoteDraft } from "@/lib/maintenance-quote-draft";

type Entry = { id: number; draft: QuoteDraft };
const money = (minor:number) => new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(minor/100);
const fields = [["labour","Labour (£)"],["materials","Materials (£)"],["other","Other (£)"],["tax","VAT / other tax (£)"]] as const;

export function MaintenanceQuoteWorksheet({ disabled, onSelect }: { disabled:boolean; onSelect:(total:number)=>void }) {
  const [rows,setRows] = useState<Entry[]>([{id:1,draft:emptyQuoteDraft()}]);
  const [nextId,setNextId] = useState(2);
  const today = currentLondonDate();
  const update = (id:number, patch:Partial<QuoteDraft>) => setRows(items=>items.map(item=>item.id===id?{...item,draft:{...item.draft,...patch}}:item));
  const evaluated=rows.map(item=>{
    try { return { ...item, result:reviewQuoteDraft(item.draft,today), error:null }; }
    catch(e) { return { ...item, result:null, error:e instanceof Error?e.message:"Check the quoted costs." }; }
  });
  const ready=evaluated.flatMap(item=>item.result?.ready&&item.result.totalMinor!==null?[item.result.totalMinor]:[]);
  const low=ready.length>=2?Math.min(...ready):null;
  return <section className="space-y-4 rounded-xl border bg-muted/20 p-3 sm:p-4" aria-label="Quotation comparison worksheet">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h3 className="flex items-center gap-2 font-semibold"><Calculator aria-hidden="true" className="h-4 w-4 text-primary"/>Compare quotation amounts</h3>
        <p className="text-xs text-muted-foreground">Temporary, manual worksheet. Use actual quotations; enter explicit zero where no cost applies. Figures must cover the same work and include all tax. Drafts are not stored or shared and disappear when this work order refreshes or closes.</p>
      </div>
      <Button type="button" variant="outline" className="min-h-11 gap-2" disabled={disabled||rows.length>=MAX_QUOTE_DRAFTS} onClick={()=>{setRows(items=>items.length>=MAX_QUOTE_DRAFTS?items:[...items,{id:nextId,draft:emptyQuoteDraft()}]);setNextId(id=>id+1);}}><Plus className="h-4 w-4" aria-hidden="true"/>Add quotation</Button>
    </div>
    <div className="grid min-w-0 gap-3 lg:grid-cols-2 xl:grid-cols-3">
      {evaluated.map(({id,draft,result,error},index)=><fieldset key={id} className="min-w-0 space-y-3 rounded-lg border bg-card p-3" disabled={disabled}>
        <legend className="px-1 text-sm font-semibold">Quotation {index+1}</legend>
        <div className="grid grid-cols-2 gap-2">
          {fields.map(([field,label])=><div className="min-w-0 space-y-1" key={field}>
            <Label htmlFor={"quote-"+id+"-"+field}>{label}</Label>
            <Input id={"quote-"+id+"-"+field} className="min-h-11 min-w-0" inputMode="decimal" maxLength={12} placeholder="Unknown" value={draft[field]} onChange={e=>update(id,{[field]:e.target.value,scopeReviewed:false})}/>
          </div>)}
        </div>
        <div className="space-y-1"><Label htmlFor={"quote-expiry-"+id}>Valid until (if stated)</Label><Input id={"quote-expiry-"+id} className="min-h-11 min-w-0" type="date" value={draft.validUntil} onChange={e=>update(id,{validUntil:e.target.value,scopeReviewed:false})}/></div>
        <label className="flex min-h-11 items-start gap-2 text-xs"><input className="mt-1" type="checkbox" checked={draft.scopeReviewed} onChange={e=>update(id,{scopeReviewed:e.target.checked})}/><span>I checked the same scope, tax, exclusions, availability, insurance and validity against the source quotation.</span></label>
        <div aria-live="polite" className="space-y-1 border-t pt-3">
          <p className="text-xs text-muted-foreground">Total including tax</p>
          <p className="break-words text-lg font-semibold tabular-nums">{result?.totalMinor!=null?money(result.totalMinor):"Not yet known"}</p>
          {error?<p role="alert" className="text-xs text-destructive">{error}</p>:result?.expired?<p className="text-xs text-destructive">Recorded expiry has passed.</p>:result?.totalMinor===0?<p className="text-xs text-muted-foreground">Zero total is not a quotation to select.</p>:result?.ready?<p className="text-xs text-muted-foreground">{low!==null&&result.totalMinor===low?"Lowest reviewed total (not a recommendation).":"Ready for manual estimate review."}{!result.expiryKnown?" Expiry not recorded.":""}</p>:<p className="text-xs text-muted-foreground">Complete the amounts and scope review first.</p>}
        </div>
        <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" disabled={disabled||!result?.ready} onClick={()=>{if(result?.ready&&result.totalMinor!==null)onSelect(result.totalMinor/100);}}>Copy total to estimate</Button>
        {rows.length>1&&<Button type="button" variant="ghost" className="min-h-11 w-full gap-2" aria-label={"Remove quotation "+(index+1)} onClick={()=>setRows(items=>items.filter(item=>item.id!==id))}><Trash2 className="h-4 w-4" aria-hidden="true"/>Remove draft</Button>}
      </fieldset>)}
    </div>
    <p className="text-xs text-muted-foreground">Selecting a total only fills the estimate editor. Save explicitly to update the work order. This does not approve a quote, appoint a supplier, send an instruction or authorise payment.</p>
  </section>;
}
