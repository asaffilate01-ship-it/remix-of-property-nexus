import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PublicHeader } from "@/components/PublicHeader";
import { PublicFooter } from "@/components/PublicFooter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trash2, Search, Bookmark, MapPin, Cloud } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/use-auth";
import { canAlertForCriteria } from "@/lib/saved-search-matching";
import {isSearchArea} from "@/lib/search-area";
import { listSavedSearches, deleteSavedSearch, updateSavedSearch, saveSearch as saveSearchFn } from "@/lib/saved-searches.functions";

export const Route = createFileRoute("/saved-searches")({
  head: () => ({ meta: [{ title: "Saved property searches | Gabley" }, {name:"robots",content:"noindex,nofollow"}, { name: "description", content: "Save property searches and quickly re-run your favourite filters across devices." }] }),
  component: SavedSearchesPage,
});

type LocalSaved = { when: string; search: Record<string, unknown>; q?: string; city?: string; id?: string; alert?: { email: boolean; push: boolean; frequency: "instant" | "daily" | "weekly" } };
type RemoteSaved = {
  id: string;
  name: string | null;
  criteria: Record<string, unknown>;
  alert_email: boolean;
  alert_push: boolean;
  frequency: "instant" | "daily" | "weekly";
  created_at: string;
  polygon?:unknown;
};

function SavedSearchesPage() {
  const { user, loading } = useAuth();
  const fetchList = useServerFn(listSavedSearches);
  const remove = useServerFn(deleteSavedSearch);
  const save = useServerFn(saveSearchFn);
  const update = useServerFn(updateSavedSearch);

  const [remote, setRemote] = useState<RemoteSaved[]>([]);
  const [local, setLocal] = useState<LocalSaved[]>([]);
  const [busy, setBusy] = useState(false);
  const [remoteOwner,setRemoteOwner]=useState<string|null>(null);
  const [remoteLoading,setRemoteLoading]=useState(false);
  const [remoteError,setRemoteError]=useState(false);
  const [reload,setReload]=useState(0);
  const userId=user?.id??null;

  // Load local fallback always (so signed-out users see history)
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("gabley:saved-searches") ?? "[]") as LocalSaved[];
      setLocal(raw.map((r, i) => ({ ...r, id: r.id ?? String(i), alert: r.alert ?? { email: false, push: false, frequency: "daily" } })));
    } catch { /* noop */ }
  }, []);

  // Load remote when signed in
  useEffect(() => {
    let active=true;
    setRemote([]);setRemoteOwner(null);setRemoteError(false);
    if(!userId){setRemoteLoading(false);return;}
    setRemoteLoading(true);
    void fetchList({}).then(result=>{if(active){setRemote(result.items as RemoteSaved[]);setRemoteOwner(userId);}}).catch(()=>{if(active)setRemoteError(true);}).finally(()=>{if(active)setRemoteLoading(false);});
    return()=>{active=false;};
  }, [userId,reload]);

  // One-time migration: push local entries into DB
  const migrateLocal = async () => {
    if (!user || local.length === 0) return;
    setBusy(true);
    try {
      for (const it of local) {
        await save({ data: {
          name: it.q || it.city || "Imported search",
          criteria: it.search ?? {},
          alert_email: false,
          alert_push: false,
          frequency: it.alert?.frequency ?? "daily",
        } });
      }
      localStorage.removeItem("gabley:saved-searches");
      setLocal([]);
      setReload(n=>n+1);
      toast.success(`Synced ${local.length} search${local.length === 1 ? "" : "es"} to your account`);
    } catch {
      toast.error("Couldn't sync");
    } finally { setBusy(false); }
  };

  const removeRemote = async (id: string) => {
    if(busy||remoteOwner!==userId)return;
    setBusy(true);
    try { await remove({ data: { id } }); toast.success("Removed"); setReload(n=>n+1); } catch { toast.error("Delete failed. The saved search has not been removed from this view."); } finally{setBusy(false);}
  };

  const removeLocal = (id: string) => {
    const next = local.filter((i) => i.id !== id);
    setLocal(next);
    localStorage.setItem("gabley:saved-searches", JSON.stringify(next));
    toast.success("Removed");
  };

  const updateAlert=async(it:RemoteSaved,enabled:boolean,frequency:RemoteSaved["frequency"]=it.frequency)=>{
    if(busy||remoteOwner!==userId)return;
    setBusy(true);
    try{await update({data:{id:it.id,alert_email:enabled,alert_push:false,frequency}});toast.success(enabled?"Email alert settings saved":"Email alerts turned off");setReload(n=>n+1);}
    catch{toast.error("Alert settings could not be saved.");}
    finally{setBusy(false);}
  };
  const items=user?(remoteOwner===userId?remote:[]):local;
  const checking=loading||!!userId&&(remoteLoading||remoteOwner!==userId&&!remoteError);
  const empty = !checking && !remoteError && items.length === 0;

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main id="main-content" className="flex-1">
        <section className="brand-gradient">
          <div className="container mx-auto px-4 py-10 md:py-14 text-white">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs backdrop-blur mb-3"><Bookmark className="h-3 w-3" /> Pick up where you left off</div>
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">Saved searches</h1>
            <p className="text-white/85 mt-2 max-w-2xl">Keep useful property filters in one place and re-run them in a tap.</p><Button asChild variant="secondary" className="mt-3 min-h-11"><Link to="/saved-properties">View saved properties</Link></Button>
            {!user && !loading && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-md bg-white/10 px-3 py-2 text-sm backdrop-blur">
                <Cloud className="h-4 w-4" /> Sign in to sync your searches across devices.
                <Button asChild size="sm" variant="secondary" className="ml-2"><Link to="/auth">Sign in</Link></Button>
              </div>
            )}
          </div>
        </section>

        <section className="container mx-auto px-4 py-8 md:py-10">
          {user && local.length > 0 && (
            <Card className="mb-4 border-primary/30 bg-primary/5">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="text-sm">You have {local.length} search{local.length === 1 ? "" : "es"} saved on this device. Sync them to your account?</div>
                <Button size="sm" onClick={migrateLocal} disabled={busy}>{busy ? "Syncing…" : "Sync now"}</Button>
              </CardContent>
            </Card>
          )}

          {checking?<Card role="status"><CardContent className="p-6">Loading saved searches…</CardContent></Card>:remoteError&&userId?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify your saved searches.</p><Button onClick={()=>setReload(n=>n+1)}>Try again</Button></CardContent></Card>:empty ? (
            <Card className="border-dashed">
              <CardContent className="p-10 text-center">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-muted flex items-center justify-center mb-3"><Search className="h-6 w-6 text-muted-foreground" /></div>
                <p className="font-medium">No saved searches yet</p>
                <p className="text-sm text-muted-foreground mt-1">Browse the marketplace, tweak filters, then tap <span className="font-medium">Save</span> to start.</p>
                <Button asChild className="mt-4"><Link to="/marketplace">Go to marketplace</Link></Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {user
                ? (remoteOwner===userId?remote:[]).map((it) => (
                    <SavedCard
                      key={it.id}
                      title={it.name || labelFor(it.criteria) || "All listings"}
                      chips={chipsFor(it.criteria)}
                      criteria={it.criteria}
                      legacyArea={it.polygon!=null}
                      when={it.created_at}
                      emailAlert={it.alert_email}
                      frequency={it.frequency}
                      onRemove={() => void removeRemote(it.id)}
                      alertSupported={!it.polygon&&canAlertForCriteria(it.criteria)}
                      onAlert={(enabled,frequency)=>void updateAlert(it,enabled,frequency)}
                      busy={busy}
                    />
                  ))
                : local.map((it) => (
                    <SavedCard
                      key={it.id}
                      title={it.q || it.city || (it.search?.map_area?"Map-area search":"All listings")}
                      chips={chipsFor((it.search ?? {}) as Record<string, unknown>)}
                      criteria={(it.search ?? {}) as Record<string, unknown>}
                      when={it.when}
                      onRemove={() => removeLocal(it.id!)}
                    />
                  ))}
            </div>
          )}
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}

function SavedCard(props: {
  title: string;
  chips: string[];
  criteria: Record<string, unknown>;
  when: string;
  emailAlert?: boolean;
  frequency?: "instant" | "daily" | "weekly";
  onRemove: () => void;
  alertSupported?:boolean;
  legacyArea?:boolean;
  busy?:boolean;
  onAlert?:(enabled:boolean,frequency:"instant"|"daily"|"weekly")=>void;
}) {
  const { title, chips, criteria, when, emailAlert, frequency, onRemove, alertSupported, onAlert, busy,legacyArea } = props;
  const validArea=!legacyArea&&(criteria.map_area==null||isSearchArea(criteria.map_area));
  return (
    <Card className="border-0 shadow-card">
      <CardContent className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="font-semibold break-words">{title}</span>
              {(criteria.city as string) && <span className="inline-flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{String(criteria.city)}</span>}
              {emailAlert && <Badge variant="outline" className="capitalize text-[11px]">{frequency === "instant" ? "frequent" : frequency ?? "daily"} email</Badge>}
            </div>
            {chips.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {chips.map((c, i) => <Badge key={i} variant="secondary" className="capitalize text-[11px]">{c}</Badge>)}
              </div>
            )}
            <div className="text-[11px] text-muted-foreground mt-2">Saved {new Date(when).toLocaleDateString()}</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {validArea?<Button asChild size="sm" variant="outline" className="min-h-11"><Link to="/marketplace" search={criteria as never}>Re-run</Link></Button>:<span className="text-xs text-muted-foreground">Boundary needs redrawing; re-run unavailable.</span>}
            <Button size="icon" variant="ghost" className="h-11 w-11" disabled={busy} aria-label={"Remove "+title} onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>
        {onAlert&&<div className="mt-4 space-y-2 border-t pt-3"><p className="text-xs text-muted-foreground">{alertSupported?"Email alerts are optional; actual delivery depends on the configured scheduled worker.":"Email alerts are not available for this radius, legacy boundary or unsupported criteria."}</p><div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" className="min-h-11" disabled={busy||(!alertSupported&&!emailAlert)} onClick={()=>onAlert(!emailAlert,frequency??"daily")}>{emailAlert?"Turn email alerts off":"Enable email alerts"}</Button>{alertSupported&&emailAlert&&<select aria-label="Email alert frequency" className="min-h-11 rounded-md border bg-background px-3 text-sm" value={frequency??"daily"} disabled={busy} onChange={e=>onAlert(true,e.target.value as "instant"|"daily"|"weekly")}><option value="instant">Frequent</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select>}</div></div>}
      </CardContent>
    </Card>
  );
}

function chipsFor(s: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (s.category && s.category !== "all") out.push(String(s.category));
  if(isSearchArea(s.map_area))out.push(s.map_area.kind==="polygon"?"Drawn area · "+s.map_area.points.length+" points":"Map viewport");
  if (s.min_price) out.push(`from £${Number(s.min_price).toLocaleString()}`);
  if (s.max_price) out.push(`to £${Number(s.max_price).toLocaleString()}`);
  if (s.beds) out.push(`${s.beds}+ beds`);
  if (s.baths) out.push(`${s.baths}+ baths`);
  if (s.bills_included) out.push("bills included");
  if (s.furnished) out.push(String(s.furnished));
  return out;
}
function labelFor(s: Record<string, unknown>): string {
  return (s.q as string) || (s.city as string) || "";
}
