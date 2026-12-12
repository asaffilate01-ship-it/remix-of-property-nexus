import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect,useState,useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { PageHeader } from "@/components/PageHeader";
import { IntegrationReadiness } from "@/components/IntegrationReadiness";
import { toast } from "sonner";
import { Copy, Globe, KeyRound, Loader2, RefreshCcw, Send, ShieldCheck } from "lucide-react";
import { PORTAL_LIST, PORTAL_META, feedUrl, type PortalId } from "@/lib/portals";
import { ESIGN_PROVIDER_META, ESIGN_PROVIDERS, REFERENCING_PROVIDER_META, REFERENCING_PROVIDERS } from "@/lib/providers";
import { listPortalChannels, listPortalEvents, rotateFeedToken, upsertPortalChannel } from "@/lib/portals.functions";
import { listProviderConnections, upsertProviderConnection } from "@/lib/providers.functions";

export const Route=createFileRoute("/_authenticated/portals")({
  head:()=>({meta:[{title:"Portal feeds & providers — Gabley"}]}),
  component:PortalRoute,
});
function PortalRoute(){
  const {user,role}=Route.useRouteContext();
  return <PortalsPage key={user.id+":"+role} userId={user.id}/>;
}
type Channel={id:string;portal:PortalId;enabled:boolean;auto_publish:boolean;branch_ref:string|null;network_ref:string|null;feed_token:string;last_feed_at:string|null;updated_at:string};

function PortalsPage({userId}:{userId:string}){
  const qc=useQueryClient();
  const list=useServerFn(listPortalChannels),loadEvents=useServerFn(listPortalEvents),loadProviders=useServerFn(listProviderConnections),saveProvider=useServerFn(upsertProviderConnection);
  const [choice,setChoice]=useState("");
  const [tab,setTab]=useState("portals");
  const workspace=useQuery({queryKey:["portal-workspace",userId],queryFn:()=>list({data:{}}),retry:false,staleTime:30_000});
  const agencies=workspace.isError?[]:workspace.data?.agencies??[];
  const agencyId=agencies.some(a=>a.id===choice)?choice:agencies.length===1?agencies[0].id:"";
  const channels=useQuery({queryKey:["portal-channels",userId,agencyId],queryFn:()=>list({data:{agencyId}}),enabled:!!agencyId,retry:false,staleTime:30_000});
  const events=useQuery({queryKey:["portal-events",userId,agencyId],queryFn:()=>loadEvents({data:{agencyId}}),enabled:!!agencyId&&tab==="activity",retry:false});
  const providers=useQuery({queryKey:["portal-providers",userId,agencyId],queryFn:()=>loadProviders({data:{agencyId}}),enabled:!!agencyId&&tab==="providers",retry:false});
  const channelRows=channels.isError?[]:channels.data?.channels??[];
  const byPortal=new Map(channelRows.map(c=>[c.portal,c]));
  const refresh=async()=>{await Promise.all([qc.invalidateQueries({queryKey:["portal-workspace",userId]}),qc.invalidateQueries({queryKey:["portal-channels",userId,agencyId]}),qc.invalidateQueries({queryKey:["portal-events",userId,agencyId]}),qc.invalidateQueries({queryKey:["portal-providers",userId,agencyId]})]);};
  const connections=providers.isError?[]:providers.data?.connections??[];
  const secrets=providers.data?.secrets??{};
  return <div className="space-y-6">
    <PageHeader title="Portals & providers" description="Manage reviewed agency feed channels and provider settings." actions={<Button variant="outline" className="min-h-11" disabled={workspace.isFetching||channels.isFetching} onClick={()=>void refresh()}><RefreshCcw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh</Button>}/>
    <IntegrationReadiness/>
    <Card><CardContent className="space-y-2 p-4 sm:p-6"><Label htmlFor="portal-agency">Agency workspace</Label><Select value={agencyId} onValueChange={setChoice} disabled={!agencies.length}><SelectTrigger id="portal-agency" className="min-h-11 w-full sm:max-w-md"><SelectValue placeholder="Select an authorised agency"/></SelectTrigger><SelectContent>{agencies.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground">Only agency owners and managers with an authorised agent or administrator account can manage these channels.</p></CardContent></Card>
    {workspace.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify your agency permissions.</p><Button onClick={()=>void workspace.refetch()}>Try again</Button></CardContent></Card>:workspace.isPending?<p role="status">Verifying workspaces…</p>:!agencyId?<p className="rounded-lg border p-4 text-sm text-muted-foreground">{agencies.length?"Choose an agency to continue.":"No manageable agency is available."}</p>:<Tabs key={agencyId} value={tab} onValueChange={setTab}>
      <TabsList className="grid h-auto min-h-11 w-full grid-cols-3 sm:w-auto sm:inline-flex"><TabsTrigger className="min-h-11" value="portals">Feeds</TabsTrigger><TabsTrigger className="min-h-11" value="providers">Providers</TabsTrigger><TabsTrigger className="min-h-11" value="activity">Activity</TabsTrigger></TabsList>
      <TabsContent value="portals" className="space-y-4 pt-4">
        <Card><CardContent className="space-y-2 p-4 text-sm"><p className="font-semibold">Local feed preparation, not confirmed external publication</p><p className="text-muted-foreground">Enable a channel, then explicitly queue eligible listings from <Link to="/listings" className="font-medium underline">Listings</Link>. Automatic and direct partner publishing require separate account binding and certification. A feed request does not prove a partner imported it.</p></CardContent></Card>
        {channels.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify agency channels.</p><Button onClick={()=>void channels.refetch()}>Try again</Button></CardContent></Card>:!channels.data?<p role="status">Loading channels…</p>:<div className="grid gap-4 xl:grid-cols-2">{PORTAL_LIST.map(meta=><PortalChannelCard key={agencyId+":"+meta.id+":"+(byPortal.get(meta.id)?.updated_at??"new")} portal={meta.id} channel={byPortal.get(meta.id)} agencyId={agencyId} origin={channels.data.origin} refresh={refresh}/>)}</div>}
      </TabsContent>
      <TabsContent value="providers" className="space-y-4 pt-4">
        {providers.isError?<Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify provider settings.</p><Button onClick={()=>void providers.refetch()}>Try again</Button></CardContent></Card>:!providers.data?<p role="status">Loading provider settings…</p>:<>
          <p className="text-sm text-muted-foreground">Settings and secret-presence checks are not evidence of a working connection. Use test mode until provider acceptance.</p>
          <ProviderCard title="Tenant referencing" icon={<ShieldCheck className="h-4 w-4 text-primary"/>} kind="referencing" providers={REFERENCING_PROVIDERS as readonly string[]} meta={REFERENCING_PROVIDER_META as Record<string,{name:string;blurb:string;secrets:string[]}>} connection={connections.find(c=>c.kind==="referencing")} secrets={secrets} onSave={async payload=>{await saveProvider({data:{agencyId,kind:"referencing",...payload}});toast.success("Provider settings saved");await refresh();}}/>
          <ProviderCard title="E-signature" icon={<KeyRound className="h-4 w-4 text-primary"/>} kind="esign" providers={ESIGN_PROVIDERS as readonly string[]} meta={ESIGN_PROVIDER_META as Record<string,{name:string;blurb:string;secrets:string[]}>} connection={connections.find(c=>c.kind==="esign")} secrets={secrets} onSave={async payload=>{await saveProvider({data:{agencyId,kind:"esign",...payload}});toast.success("Provider settings saved");await refresh();}}/>
        </>}
      </TabsContent>
      <TabsContent value="activity" className="pt-4"><Card><CardContent className="space-y-3 p-4 sm:p-6"><h2 className="font-semibold">Latest 50 local feed activity records</h2><p className="text-xs text-muted-foreground">Recorded activity is not external publication or removal confirmation.</p>{events.isError?<div role="alert" className="space-y-2"><p>Unable to verify feed activity.</p><Button onClick={()=>void events.refetch()}>Try again</Button></div>:!events.data?<p role="status">Loading activity…</p>:events.data.events.length===0?<p className="text-sm text-muted-foreground">No recorded activity in this agency.</p>:events.data.events.map(e=><div key={e.id} className="flex flex-wrap items-start justify-between gap-3 border-b py-3 last:border-b-0"><div><p className="font-medium">{PORTAL_META[e.portal_channels.portal].name}</p><p className="text-xs text-muted-foreground">{e.action} · {e.listing_id?.slice(0,8)??"Channel"} · {new Date(e.created_at).toLocaleString("en-GB",{timeZone:"Europe/London"})}</p></div><Badge variant={e.ok?"outline":"destructive"}>{e.ok?"Recorded":"Needs review"}</Badge></div>)}</CardContent></Card></TabsContent>
    </Tabs>}
  </div>;
}
function PortalChannelCard({portal,channel,agencyId,origin,refresh}:{portal:PortalId;channel?:Channel;agencyId:string;origin:string;refresh:()=>Promise<void>}){
  const meta=PORTAL_META[portal],save=useServerFn(upsertPortalChannel),rotate=useServerFn(rotateFeedToken);
  const [enabled,setEnabled]=useState(channel?.enabled??false),[branch,setBranch]=useState(channel?.branch_ref??""),[network,setNetwork]=useState(channel?.network_ref??"");
  const [busy,setBusy]=useState(false),[revealed,setRevealed]=useState(false);
  const lock=useRef(false);
  const run=async(fn:()=>Promise<unknown>,message:string)=>{
    if(lock.current)return;lock.current=true;setBusy(true);
    try{await fn();toast.success(message);await refresh();}
    catch{toast.error("Channel update could not be confirmed. Refresh and retry.");}
    finally{lock.current=false;setBusy(false);}
  };
  return <Card><CardContent className="space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="flex flex-wrap items-center gap-2 font-semibold"><Globe aria-hidden="true" className="h-4 w-4"/>{meta.name}<Badge variant="outline">{channel?.enabled?"Feed enabled":"Feed off"}</Badge></h2><p className="mt-1 text-sm text-muted-foreground">{meta.format.toUpperCase()} feed · partner acceptance unverified</p></div><Switch checked={enabled} onCheckedChange={setEnabled} disabled={busy} aria-label={"Enable "+meta.name+" feed"}/></div>
    <div className="space-y-1"><Label htmlFor={"branch-"+portal}>{meta.refLabel}</Label><Input id={"branch-"+portal} maxLength={120} value={branch} onChange={e=>setBranch(e.target.value)} disabled={busy}/><p className="text-xs text-muted-foreground">{meta.refHint}</p></div>
    {portal==="rightmove"&&<div className="space-y-1"><Label htmlFor={"network-"+portal}>Network ID</Label><Input id={"network-"+portal} maxLength={120} value={network} onChange={e=>setNetwork(e.target.value)} disabled={busy}/></div>}
    <Button className="min-h-11" disabled={busy||(enabled&&portal!=="gabley_site"&&!branch.trim())} onClick={()=>void run(()=>save({data:{agencyId,portal,enabled,auto_publish:false,branch_ref:branch||null,network_ref:network||null}}),"Channel settings saved")}>Save feed settings</Button>
    {channel?.auto_publish&&<p className="text-xs text-muted-foreground">Legacy auto-publish is recorded as enabled. Saving this configuration turns it off. Review existing queued listings.</p>}
    {channel&&<div className="space-y-2 rounded-lg border p-3"><p className="text-sm font-medium">Private feed access</p><p className="text-xs text-muted-foreground">Treat the URL like a password. Share only with the intended recipient. Last requested: {channel.last_feed_at?new Date(channel.last_feed_at).toLocaleString("en-GB",{timeZone:"Europe/London"}):"Not recorded"}.</p>
      {revealed&&<code className="block break-all text-xs">{feedUrl(origin,channel.feed_token,portal)}</code>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" onClick={()=>setRevealed(v=>!v)}>{revealed?"Hide URL":"Reveal URL"}</Button>{revealed&&<Button variant="outline" className="min-h-11" onClick={async()=>{try{await navigator.clipboard.writeText(feedUrl(origin,channel.feed_token,portal));toast.success("Private URL copied");}catch{toast.error("Unable to copy.");}}}><Copy className="mr-2 h-4 w-4" aria-hidden="true"/>Copy</Button>}<Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>{if(confirm("Rotate this private URL? Existing feed links will stop working."))void run(()=>rotate({data:{channel_id:channel.id}}),"Feed token rotated");}}>Rotate URL</Button></div>
    </div>}
  </CardContent></Card>;
}
function ProviderCard({
  title,
  icon,
  kind,
  providers,
  meta,
  connection,
  secrets,
  onSave,
}: {
  title: string;
  icon: React.ReactNode;
  kind: "referencing" | "esign";
  providers: readonly string[];
  meta: Record<string, { name: string; blurb: string; secrets: string[] }>;
  connection: any;
  secrets: Record<string, boolean>;
  onSave: (payload: { provider: string; enabled: boolean; api_url?: string | null; account_ref?: string | null; test_mode: boolean }) => Promise<void>;
}) {
  const [provider, setProvider] = useState<string>(connection?.provider ?? providers[0]);
  const [enabled, setEnabled] = useState<boolean>(connection?.enabled ?? false);
  const [accountRef, setAccountRef] = useState<string>(connection?.config?.account_ref ?? "");
  const [testMode, setTestMode] = useState<boolean>(connection?.config?.test_mode ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!connection) return;
    setProvider(connection.provider);
    setEnabled(connection.enabled);
    setAccountRef(connection.config?.account_ref ?? "");
    setTestMode(connection.config?.test_mode ?? true);
  }, [connection]);

  const required = meta[provider]?.secrets ?? [];
  const missing = required.filter((s) => !secrets[s]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">{icon}{title}</CardTitle>
        <Switch checked={enabled} onCheckedChange={setEnabled} aria-label={`Enable ${title}`} />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Provider</Label>
            <Select value={provider} onValueChange={setProvider}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p} value={p}>{meta[p]?.name ?? p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{meta[provider]?.blurb}</p>
          </div>
          <div className="space-y-1.5">
            <Label>Account reference (optional)</Label>
            <Input value={accountRef} onChange={(e) => setAccountRef(e.target.value)} placeholder="Your account or branch reference" />
          </div>
        </div>

        <p className="text-xs text-muted-foreground">Custom endpoints require server-operator approval. Configured keys do not establish a verified partner connection.</p>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div>
            <p className="text-sm font-medium">Sandbox / test mode</p>
            <p className="text-xs text-muted-foreground">Keep on until you have completed provider certification.</p>
          </div>
          <Switch checked={testMode} onCheckedChange={setTestMode} aria-label="Test mode" />
        </div>

        {required.length > 0 && (
          <>
            <Separator />
            <div className="space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Required secrets</p>
              <div className="flex flex-wrap gap-2">
                {required.map((s) => (
                  <Badge key={s} variant={secrets[s] ? "secondary" : "destructive"}>{s}{secrets[s] ? " ✓" : " missing"}</Badge>
                ))}
              </div>
              {missing.length > 0 && (
                <p className="text-xs text-muted-foreground">Add the missing keys in Cloud settings before switching off test mode.</p>
              )}
            </div>
          </>
        )}

        <Button
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave({ provider, enabled, api_url: null, account_ref: accountRef || null, test_mode: testMode });
            } catch (e: any) {
              toast.error("Unable to save provider settings.");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          Save connection
        </Button>
      </CardContent>
    </Card>
  );
}
