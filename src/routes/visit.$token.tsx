import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useRef,useState } from "react";
import { Card,CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { LogIn,LogOut,Camera,MapPin,Loader2,CheckCircle2,ShieldCheck,RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getVisitContext,tokenStartVisit,tokenEndVisit,tokenRequestUploadUrl,tokenRecordMedia } from "@/lib/visits.functions";
import { watermarkImage,getBrowserLocation } from "@/lib/media-watermark";
import { SignaturePad } from "@/components/SignaturePad";
import { VISIT_UPLOAD_LIMIT,type VisitMediaExtension } from "@/lib/visit-link-security";
import exifr from "exifr";

export const Route=createFileRoute("/visit/$token")({
  ssr:false,
  head:()=>({meta:[{title:"Contractor visit — Gabley"},{name:"robots",content:"noindex,nofollow"},{name:"referrer",content:"no-referrer"}]}),
  component:VisitRoute,
});
function VisitRoute(){const {token}=Route.useParams();return <VisitPage key={token} token={token}/>;}
const time=(value:string|null)=>value?new Date(value).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time":"Not recorded";
const videoExtensions:Record<string,VisitMediaExtension>={"video/mp4":"mp4","video/quicktime":"mov","video/webm":"webm"};

function VisitPage({token}:{token:string}){
  const load=useServerFn(getVisitContext),start=useServerFn(tokenStartVisit),end=useServerFn(tokenEndVisit),requestUpload=useServerFn(tokenRequestUploadUrl),record=useServerFn(tokenRecordMedia);
  const query=useQuery({queryKey:["visit-ctx",token],queryFn:()=>load({data:{token}}),retry:false,staleTime:0,refetchOnWindowFocus:true,gcTime:0});
  const [busy,setBusy]=useState(false),[stage,setStage]=useState<"before"|"after">("before"),[notes,setNotes]=useState(""),[signature,setSignature]=useState<string|null>(null);
  const lock=useRef(false),fileRef=useRef<HTMLInputElement>(null);
  const data=query.isError?undefined:query.data;
  const visit=data?.visit;
  const active=visit?.status==="checked_in";
  async function checkIn(){
    if(lock.current||!data||visit||query.isFetching)return;
    lock.current=true;setBusy(true);
    try{const pos=await getBrowserLocation();if(!pos)throw new Error("Location is required. Enable permission and retry.");
      await start({data:{token,latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy_m:pos.coords.accuracy,user_agent:navigator.userAgent.slice(0,500)}});
      toast.success("Check-in recorded.");}
    catch(e){toast.error(e instanceof Error?e.message:"Unable to confirm check-in.");}
    finally{await query.refetch();lock.current=false;setBusy(false);}
  }
  async function checkOut(){
    if(lock.current||!active||!visit||query.isFetching)return;
    lock.current=true;setBusy(true);
    try{const pos=await getBrowserLocation();const result=await end({data:{token,visit_id:visit.id,latitude:pos?.coords.latitude??null,longitude:pos?.coords.longitude??null,accuracy_m:pos?.coords.accuracy??null,notes:notes.trim()||null,signature_data_url:signature}});
      toast.success(result.alreadyCompleted?"Visit was already checked out.":"Checkout recorded.");setNotes("");setSignature(null);}
    catch(e){toast.error(e instanceof Error?e.message:"Unable to confirm checkout.");}
    finally{await query.refetch();lock.current=false;setBusy(false);}
  }
  async function onFiles(files:FileList|null){
    if(lock.current||!files?.length||!visit||!active||query.isFetching)return;
    lock.current=true;setBusy(true);
    let count=0;
    try{
      if(files.length>8)throw new Error("Select up to eight files at a time.");
      const pos=await getBrowserLocation();
      for(const file of Array.from(files)){
        if(file.size<=0||file.size>VISIT_UPLOAD_LIMIT)throw new Error("Each file must be between 1 byte and 50 MB.");
        const photo=["image/jpeg","image/png","image/webp"].includes(file.type),videoExt=videoExtensions[file.type];
        if(!photo&&!videoExt)throw new Error("Use JPEG, PNG, WebP, MP4, MOV or WebM files.");
        let lat=pos?.coords.latitude,lng=pos?.coords.longitude,accuracy=pos?.coords.accuracy,when=new Date(),hasExifGps=false;
        let blob:Blob=file,mime=file.type,ext:VisitMediaExtension=videoExt??"jpg",overlay=false;
        if(photo){
          try{const exif=await exifr.parse(file,{gps:true,exif:true});if(Number.isFinite(exif?.latitude)&&Number.isFinite(exif?.longitude)&&Math.abs(exif.latitude)<=90&&Math.abs(exif.longitude)<=180){lat=exif.latitude;lng=exif.longitude;accuracy=undefined;hasExifGps=true;}if(exif?.DateTimeOriginal){const parsed=new Date(exif.DateTimeOriginal);if(Number.isFinite(parsed.getTime()))when=parsed;}}catch{/* use recorded device evidence */}
          blob=await watermarkImage(file,{lat,lng,when});mime="image/jpeg";ext="jpg";overlay=true;
        }
        if(blob.size<=0||blob.size>VISIT_UPLOAD_LIMIT)throw new Error("Processed media exceeds the file limit.");
        const upload=await requestUpload({data:{token,visit_id:visit.id,ext}});
        const result=await supabase.storage.from("job-media").uploadToSignedUrl(upload.path,upload.token,blob,{contentType:mime,upsert:false});
        if(result.error)throw new Error("Upload could not be confirmed.");
        await record({data:{token,visit_id:visit.id,stage,kind:photo?"photo":"video",storage_path:upload.path,mime_type:mime,file_size:blob.size,captured_at:when.toISOString(),latitude:lat??null,longitude:lng??null,accuracy_m:accuracy??null,has_exif_gps:hasExifGps,has_overlay:overlay}});
        count++;
      }
      toast.success(count+" evidence file(s) recorded.");
    }catch(e){toast.error((count?count+" file(s) recorded before interruption. ":"")+(e instanceof Error?e.message:"Unable to confirm upload."));}
    finally{if(fileRef.current)fileRef.current.value="";await query.refetch();lock.current=false;setBusy(false);}
  }

  return <main className="min-h-[100dvh] bg-background px-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-8"><div className="mx-auto max-w-4xl space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-primary">Gabley • Field services</p><h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Contractor visit</h1></div><Badge variant="outline" className="gap-1"><ShieldCheck className="h-4 w-4" aria-hidden="true"/>Private link</Badge></header>
    {query.isPending?<Card><CardContent className="flex items-center gap-2 p-5" role="status"><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true"/>Verifying link…</CardContent></Card>:!data?<Card><CardContent className="space-y-3 p-5" role="alert"><h2 className="font-semibold">Visit link unavailable</h2><p className="text-sm text-muted-foreground">The link may have expired, been revoked, require reissuing or be temporarily unavailable. Ask the agency to confirm.</p><Button variant="outline" className="min-h-11" onClick={()=>void query.refetch()}>Retry</Button></CardContent></Card>:<>
    <Card><CardContent className="space-y-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs text-muted-foreground">{data.agency.name}</p><h2 className="break-words text-lg font-semibold">{data.work_order.title}</h2></div><Button type="button" variant="outline" className="min-h-11 gap-2" disabled={busy||query.isFetching} onClick={()=>void query.refetch()}><RefreshCw className="h-4 w-4" aria-hidden="true"/>Refresh</Button></div>
      {data.work_order.description&&<p className="whitespace-pre-wrap break-words text-sm">{data.work_order.description}</p>}
      {data.property&&<p className="flex gap-2 break-words text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true"/>{[data.property.address,data.property.city,data.property.postcode].filter(Boolean).join(", ")||data.property.title}</p>}
      <div className="grid gap-2 border-t pt-3 sm:grid-cols-2 text-xs text-muted-foreground"><p>Contractor: {data.contractor_name||"Not recorded"}</p><p>Expires: {time(data.expires_at)}</p><p>Appointment: {time(data.work_order.scheduled_for)}</p>{visit?.checkIn&&<p>Check-in: {time(visit.checkIn)}</p>}</div>
    </CardContent></Card>
    {visit?.status==="completed"?<Card><CardContent className="space-y-2 p-6 text-center" role="status"><CheckCircle2 className="mx-auto h-10 w-10 text-primary" aria-hidden="true"/><h2 className="text-lg font-semibold">Visit checkout recorded</h2><p className="text-sm text-muted-foreground">{time(visit.checkOut)}. Before: {data.counts.before}; after: {data.counts.after} recorded files. The agency can review this visit separately from the repair status. No notification or payment is implied.</p></CardContent></Card>:!visit?<Card><CardContent className="space-y-3 p-4 sm:p-6"><h2 className="font-semibold">1. Check in</h2><p className="text-sm text-muted-foreground">Allow location access. Location and time are recorded as reported evidence, not a guarantee of identity or presence.</p><Button className="min-h-12 w-full gap-2 sm:w-auto" disabled={busy||query.isFetching} onClick={()=>void checkIn()}>{busy?<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>:<LogIn className="h-4 w-4" aria-hidden="true"/>}Check in with location</Button></CardContent></Card>:active?<div className="grid min-w-0 gap-4 md:grid-cols-2">
      <Card><CardContent className="space-y-4 p-4 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">2. Capture evidence</h2><Badge variant="outline">Checked in</Badge></div><div className="grid grid-cols-2 gap-2">{(["before","after"] as const).map(value=><Button key={value} type="button" variant={stage===value?"default":"outline"} aria-pressed={stage===value} disabled={busy||query.isFetching} className="min-h-11 capitalize" onClick={()=>setStage(value)}>{value} ({data.counts[value]})</Button>)}</div><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" capture="environment" multiple className="hidden" onChange={e=>void onFiles(e.target.files)}/><Button type="button" disabled={busy||query.isFetching} className="min-h-12 w-full gap-2" onClick={()=>fileRef.current?.click()}><Camera className="h-4 w-4" aria-hidden="true"/>Capture {stage} evidence</Button><p className="text-xs text-muted-foreground">Photos include reported capture time and available location. Up to 8 files per selection, 50 MB per file. Counts are confirmed database records, not local selections. Capture only relevant evidence with permission.</p></CardContent></Card>
      <Card><CardContent className="space-y-4 p-4 sm:p-6"><h2 className="font-semibold">3. Check out</h2><div className="space-y-1"><Label htmlFor="visit-notes">Work completed / follow-up notes</Label><Textarea id="visit-notes" rows={4} maxLength={4000} disabled={busy} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Describe the work and anything requiring review."/></div><div className="space-y-1"><p className="text-sm font-medium">Optional visit signature</p><fieldset disabled={busy}><SignaturePad onChange={setSignature}/></fieldset><p className="text-xs text-muted-foreground">A signature is visit evidence, not an agreement to charges.</p></div><Button className="min-h-12 w-full gap-2" disabled={busy||query.isFetching} onClick={()=>void checkOut()}>{busy?<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>:<LogOut className="h-4 w-4" aria-hidden="true"/>}Save checkout</Button></CardContent></Card>
    </div>:<p role="alert" className="text-sm">Visit status requires agency review.</p>}
    </>}
  </div></main>;
}
