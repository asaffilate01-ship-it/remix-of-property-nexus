import {useRef,useState} from "react";
import {useLocation,useNavigate} from "@tanstack/react-router";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {Heart} from "lucide-react";
import {toast} from "sonner";
import {useAuth} from "@/lib/use-auth";
import {getSavedPropertyState,setSavedProperty} from "@/lib/public.functions";

type Props={listingId:string;listingTitle?:string;variant?:"default"|"outline"|"ghost";size?:"sm"|"default"|"icon"};
export function SaveListingButton({listingId,listingTitle,variant="outline",size="default"}:Props){
  const navigate=useNavigate(),location=useLocation(),qc=useQueryClient(),auth=useAuth();
  const read=useServerFn(getSavedPropertyState),write=useServerFn(setSavedProperty);
  const uid=auth.user?.id??null;
  const key=["saved-property-state",uid,listingId] as const;
  const query=useQuery({queryKey:key,queryFn:()=>{if(!uid)throw new Error("Sign in required.");return read({data:{listing_id:listingId,expected_user_id:uid}});},enabled:!!uid&&!auth.loading,staleTime:30_000,retry:false});
  const saved=!!uid&&!query.isError&&query.data?.saved===true;
  const [busy,setBusy]=useState(false),lock=useRef(false);
  async function toggle(){
    if(lock.current||auth.loading)return;
    if(!uid){void navigate({to:"/auth",search:{redirect:location.href}});return;}
    if(query.isError){await query.refetch();return;}
    if(!query.data||query.isFetching)return;
    lock.current=true;setBusy(true);
    try{
      const result=await write({data:{listing_id:listingId,saved:!saved,expected_user_id:uid}});
      qc.setQueryData(key,result);
      toast.success(result.saved?"Property saved":"Removed from shortlist");
    }catch{toast.error("Could not confirm your shortlist change. Try again.");}
    finally{
      await Promise.all([qc.invalidateQueries({queryKey:key}),qc.invalidateQueries({queryKey:["saved-properties",uid]})]);
      lock.current=false;setBusy(false);
    }
  }
  return <Button type="button" variant={variant} size={size} onClick={()=>void toggle()} disabled={busy||auth.loading||!!uid&&!query.isError&&(!query.data||query.isFetching)}
    aria-pressed={saved} aria-label={query.isError?"Retry checking saved property":saved?"Remove "+(listingTitle??"property")+" from shortlist":"Save "+(listingTitle??"property")}
    className={size==="icon"?"h-11 w-11 rounded-full":"min-h-11"}><Heart aria-hidden="true" className={"h-4 w-4 "+(size!=="icon"?"mr-1.5":"")} fill={saved?"currentColor":"none"}/>{size!=="icon"&&(query.isError?"Retry":saved?"Saved":"Save")}</Button>;
}
