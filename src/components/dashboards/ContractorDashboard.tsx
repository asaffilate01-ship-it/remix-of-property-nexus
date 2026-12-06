import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {Input} from "@/components/ui/input";
import { DashboardLoadState } from "./DashboardLoadState";
import { maintenanceReview, maintenanceReviewSummary, compareMaintenanceJobs, maintenanceReviewLabels } from "@/lib/maintenance-review";
import { collectPages } from "@/lib/portfolio-summary";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Wrench, Clock, CheckCircle2, Sparkles, ArrowRight, Calendar, Eye } from "lucide-react";

type Job = { id: string; title: string; status: string; priority: string; scheduled_for: string | null; created_at: string; contact_id: string | null };

export function ContractorDashboard({ name }: { name: string }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [reviewTime,setReviewTime]=useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [tab,setTab]=useState("overview");
  const [jobFilter,setJobFilter]=useState<"active"|"attention"|"scheduled"|"completed"|"all">("active");
  const [term,setTerm]=useState("");
  const [limit,setLimit]=useState(20);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const { data: u, error: authError } = await supabase.auth.getUser();
        if (authError || !u.user) throw new Error("Account unavailable");
        // Use explicitly linked contact identities, not matching email text.
        const {data:linked,error:linkError}=await supabase.rpc("current_user_contact_ids");
        if(linkError||!linked)throw new Error("Assigned contacts unavailable");
        const ids=[...new Set(linked)];
        const groups=await Promise.all(Array.from({length:Math.ceil(ids.length/50)},(_,i)=>collectPages((from,to)=>supabase.from("work_orders")
          .select("id,title,status,priority,scheduled_for,created_at,contact_id")
          .in("contact_id",ids.slice(i*50,(i+1)*50))
          .order("id").range(from,to))));
        if(active){setJobs([...new Map(groups.flat().map(j=>[j.id,j])).values()]);setReviewTime(Date.now());}
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reload]);

  if (loading || error) return <DashboardLoadState loading={loading} retry={() => setReload(value => value + 1)} />;

  const summary=maintenanceReviewSummary(jobs,reviewTime);
  const open=summary.active,scheduled=summary.scheduled;
  const ordered=[...jobs].sort((a,b)=>compareMaintenanceJobs(a,b,reviewTime));
  const done = jobs.filter((j) => j.status === "completed").length;
  const filtered=ordered.filter(j=>{const r=maintenanceReview(j,reviewTime);return (jobFilter==="all"||jobFilter==="active"&&r.active||jobFilter==="attention"&&r.attention||jobFilter==="scheduled"&&r.scheduled||jobFilter==="completed"&&j.status==="completed")&&j.title.toLocaleLowerCase("en-GB").includes(term.trim().toLocaleLowerCase("en-GB"));});
  const filters=[{id:"active",label:"Open",count:open},{id:"attention",label:"Review",count:summary.attention},{id:"scheduled",label:"Upcoming",count:scheduled},{id:"completed",label:"Completed",count:done},{id:"all",label:"All",count:jobs.length}] as const;
  function showJobs(value:typeof jobFilter){setJobFilter(value);setTerm("");setLimit(20);setTab("schedule");}

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/10 via-background to-accent/10 p-6 sm:p-8 shadow-card">
        <div className="inline-flex items-center gap-2 rounded-full border bg-card/70 backdrop-blur px-3 py-1 text-xs font-medium mb-3">
          <Sparkles className="h-3 w-3 text-accent" /> Trades portal
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Hi{name ? `, ${name.split(" ")[0]}` : ""}.</h1>
        <p className="text-muted-foreground mt-1">Your assigned jobs and schedule.</p><Button variant="outline" className="mt-4 min-h-11" onClick={()=>setReload(n=>n+1)}>Refresh jobs</Button>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 bg-muted/50 sm:inline-flex sm:w-auto h-auto min-h-11">
          <TabsTrigger value="overview" className="gap-1.5 min-h-10"><Eye className="h-3.5 w-3.5" /> Overview</TabsTrigger>
          <TabsTrigger value="schedule" className="gap-1.5 min-h-10"><Calendar className="h-3.5 w-3.5" /> Schedule</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="border-0 shadow-card">
              <CardContent className="p-5">
                <Wrench className="h-5 w-5 mb-2 text-accent" />
                <div className="text-2xl font-bold">{open}</div>
                <div className="text-xs text-muted-foreground">Open jobs</div>
              </CardContent>
            </Card>
            <Card className="border-0 shadow-card">
              <CardContent className="p-5">
                <Clock className="h-5 w-5 mb-2 text-accent" />
                <div className="text-2xl font-bold">{scheduled}</div>
                <div className="text-xs text-muted-foreground">Scheduled</div>
              </CardContent>
            </Card>
            <Card className="border-0 shadow-card">
              <CardContent className="p-5">
                <CheckCircle2 className="h-5 w-5 mb-2 text-success" />
                <div className="text-2xl font-bold">{done}</div>
                <div className="text-xs text-muted-foreground">Completed</div>
              </CardContent>
            </Card>
            <Card className="border-0 shadow-card"><CardContent className="p-5"><Clock className="h-5 w-5 mb-2 text-accent"/><div className="text-2xl font-bold">{summary.attention}</div><div className="text-xs text-muted-foreground">Jobs to review</div></CardContent></Card>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Quick job queues">{filters.map(f=><Button key={f.id} variant="outline" className="min-h-11 justify-start gap-2" onClick={()=>showJobs(f.id)}>{f.label} ({f.count})</Button>)}</div>
          <p className="text-xs text-muted-foreground">Recorded priorities and past appointments require review, not proof of missed visits or legal deadline breaches.</p>
        </TabsContent>

        <TabsContent value="schedule" className="space-y-4">
          <Card className="border-0 shadow-card">
            <CardContent className="space-y-3 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Your jobs</h2>
                <Button asChild variant="ghost" size="sm"><Link to="/work-orders">All work orders <ArrowRight className="ml-1 h-3 w-3" /></Link></Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><Input aria-label="Search assigned jobs" placeholder="Search job title" className="min-h-11" maxLength={120} value={term} onChange={e=>{setTerm(e.target.value);setLimit(20);}}/><select aria-label="Filter assigned jobs" value={jobFilter} onChange={e=>{setJobFilter(e.target.value as typeof jobFilter);setLimit(20);}} className="min-h-11 rounded-md border bg-background px-3 text-sm">{filters.map(f=><option key={f.id} value={f.id}>{f.label} ({f.count})</option>)}</select></div>
              <p role="status" className="text-xs text-muted-foreground">Showing {Math.min(filtered.length,limit)} of {filtered.length} matching assigned jobs.</p>
              {filtered.length === 0 ? (
                <div className="text-sm text-muted-foreground py-8 text-center">No assigned jobs match this selection.</div>
              ) : (
                <div className="divide-y">
                  {filtered.slice(0,limit).map((j) => (
                    <div key={j.id} className="py-3 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <Link to="/work-orders/$id" params={{id:j.id}} className="font-medium break-words hover:underline">{j.title}</Link>
                        <div className="text-xs text-muted-foreground">{j.scheduled_for ? new Date(j.scheduled_for).toLocaleString("en-GB",{timeZone:"Europe/London"})+" UK time" : "Unscheduled"}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">{j.priority}</Badge>
                        <Badge>{j.status}</Badge>{maintenanceReviewLabels(maintenanceReview(j,reviewTime)).map(label=><Badge key={label} variant="outline">{label}</Badge>)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {filtered.length>limit&&<Button type="button" variant="outline" className="min-h-11 w-full" onClick={()=>setLimit(n=>n+20)}>Show more jobs</Button>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
