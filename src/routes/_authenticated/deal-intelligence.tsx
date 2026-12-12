import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { dealEconomics } from "@/lib/deal-economics";
import {
  BrainCircuit,
  Building2,
  Handshake,
  Landmark,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createDealOpportunity,
  introduceMatch,
  listDealOpportunities,
  listOpportunityMatches,
  refreshOpportunityMatches,
  setDealCommercialReadiness,
  startDealIntelligence,
  getDealIntelligenceRun,
} from "@/lib/deal-intelligence.functions";

export const Route = createFileRoute("/_authenticated/deal-intelligence")({
  head: () => ({ meta: [{ title: "Deal intelligence — Gabley" }] }),
  component: DealIntelligencePage,
});

type Row = {
  id: string;
  updated_at: string;
  title: string;
  postcode: string | null;
  purchase_price: number;
  conservative_exit_value: number;
  works_cost: number;
  other_costs: number;
  investor_profit_target: number;
  proposed_fee: number;
  fee_payer: "buyer" | "seller" | "split";
  fee_vat_treatment: "inclusive" | "exclusive" | "not_applicable";
  fee_disclosed: boolean;
  fee_disclosure_reference: string | null;
  seller_authority_confirmed: boolean;
  seller_authority_reference: string | null;
  status: string;
  ai_run_id: string | null;
  domureva_case_ref: string | null;
  analysis: any;
};

type Match = {
  id: string;
  score: number;
  reasons: string[];
  status: string;
  buyer_terms_accepted: boolean;
  investor_profiles?: {
    investor_ref?: string;
    max_budget?: number;
    funding_status?: string;
  } | null;
};

const initial = {
  title: "",
  postcode: "",
  purchasePrice: "",
  conservativeExitValue: "",
  worksCost: "0",
  otherCosts: "0",
  investorProfitTarget: "0",
  proposedFee: "0",
};

function DealIntelligencePage() {
  const list = useServerFn(listDealOpportunities);
  const create = useServerFn(createDealOpportunity);
  const start = useServerFn(startDealIntelligence);
  const getRun = useServerFn(getDealIntelligenceRun);
  const actionLock=useRef(false);
  const refreshMatches = useServerFn(refreshOpportunityMatches);
  const readMatches = useServerFn(listOpportunityMatches);
  const saveReadiness = useServerFn(setDealCommercialReadiness);
  const introduce = useServerFn(introduceMatch);

  const [rows, setRows] = useState<Row[]>([]);
  const [matches, setMatches] = useState<Record<string, Match[]>>({});
  const [connected, setConnected] = useState(false);
  const [loadState,setLoadState]=useState<"loading"|"ready"|"error">("loading");
  const [review,setReview]=useState<{row:Row;serviceKey:"omniqora.deal-detective"|"omniqora.property-match"}|null>(null);
  const [approved,setApproved]=useState(false);
  const [runStatuses,setRunStatuses]=useState<Record<string,string>>({});
  const [open, setOpen] = useState(false);
  const [commercial, setCommercial] = useState<Row | null>(null);
  const [introducing, setIntroducing] = useState<{ matchId: string; investorRef: string } | null>(
    null,
  );
  const [buyerTermsReference, setBuyerTermsReference] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState(initial);
  const [terms, setTerms] = useState({
    proposedFee: "0",
    feePayer: "buyer" as Row["fee_payer"],
    vatTreatment: "inclusive" as Row["fee_vat_treatment"],
    feeDisclosed: false,
    feeDisclosureReference: "",
    sellerAuthorityConfirmed: false,
    sellerAuthorityReference: "",
  });

  const load = async () => {
    setLoadState("loading");
    try {
      const output = await list();
      setRows((output.rows ?? []) as Row[]);
      setConnected(output.omniqoraConnected);
      setLoadState("ready");
    } catch {
      setRows([]);setMatches({});setConnected(false);setLoadState("error");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    setBusy("create");
    try {
      await create({
        data: {
          title: form.title,
          postcode: form.postcode || null,
          purchasePrice: Number(form.purchasePrice),
          conservativeExitValue: Number(form.conservativeExitValue),
          worksCost: Number(form.worksCost),
          otherCosts: Number(form.otherCosts),
          investorProfitTarget: Number(form.investorProfitTarget),
          proposedFee: Number(form.proposedFee),
        },
      });
      setOpen(false);
      setForm(initial);
      toast.success("Deal opportunity created");
      await load();
    } catch (error: any) {
      toast.error(String(error?.message ?? error));
    } finally {
      setBusy(null);
    }
  };

  const analyse = async () => {
    if(!review || !approved || actionLock.current) return;
    const {row,serviceKey}=review;
    actionLock.current=true;setBusy(`${serviceKey}:${row.id}`);
    try {
      const output=await start({data:{opportunityId:row.id,serviceKey,version:row.updated_at,reviewed:true}});
      toast.success("Run receipt recorded: "+output.status);
      setReview(null);setApproved(false);await load();
    } catch(error:any) {
      toast.error(String(error?.message??"Request could not be verified"));setReview(null);setApproved(false);await load();
    } finally {actionLock.current=false;setBusy(null);}
  };

  const refreshRun=async(row:Row)=>{
    if(!row.ai_run_id || actionLock.current) return;
    actionLock.current=true;setBusy("run:"+row.id);
    try {
      const result=await getRun({data:{opportunityId:row.id,runId:row.ai_run_id}});
      setRunStatuses(old=>({...old,[result.runId]:result.status}));
    } catch {toast.error("Run status could not be verified.");}
    finally {actionLock.current=false;setBusy(null);}
  };

  const findBuyers = async (id: string) => {
    setBusy(`match:${id}`);
    try {
      const result = await refreshMatches({ data: { opportunityId: id } });
      const full = await readMatches({ data: { opportunityId: id } });
      setMatches((current) => ({ ...current, [id]: full as Match[] }));
      toast.success(
        result.matches.length
          ? `Found ${result.matches.length} matching investor mandate(s)`
          : "No matching investor mandates yet",
      );
    } catch (error: any) {
      toast.error(String(error?.message ?? error));
    } finally {
      setBusy(null);
    }
  };

  const openCommercial = (row: Row) => {
    setCommercial(row);
    setTerms({
      proposedFee: Number(row.proposed_fee ?? 0).toString(),
      feePayer: row.fee_payer ?? "buyer",
      vatTreatment: row.fee_vat_treatment ?? "inclusive",
      feeDisclosed: row.fee_disclosed,
      feeDisclosureReference: row.fee_disclosure_reference ?? "",
      sellerAuthorityConfirmed: row.seller_authority_confirmed,
      sellerAuthorityReference: row.seller_authority_reference ?? "",
    });
  };

  const saveCommercial = async () => {
    if (!commercial) return;
    setBusy(`terms:${commercial.id}`);
    try {
      await saveReadiness({
        data: {
          opportunityId: commercial.id,
          proposedFee: Number(terms.proposedFee || 0),
          feePayer: terms.feePayer,
          vatTreatment: terms.vatTreatment,
          feeDisclosed: terms.feeDisclosed,
          feeDisclosureReference: terms.feeDisclosureReference || null,
          sellerAuthorityConfirmed: terms.sellerAuthorityConfirmed,
          sellerAuthorityReference: terms.sellerAuthorityReference || null,
        },
      });
      toast.success("Commercial readiness updated");
      setCommercial(null);
      await load();
    } catch (error: any) {
      toast.error(String(error?.message ?? error));
    } finally {
      setBusy(null);
    }
  };

  const completeIntroduction = async () => {
    if (!introducing || !buyerTermsReference.trim()) return;
    setBusy(`introduce:${introducing.matchId}`);
    try {
      await introduce({
        data: {
          matchId: introducing.matchId,
          buyerTermsAccepted: true,
          buyerTermsReference: buyerTermsReference.trim(),
        },
      });
      toast.success("Buyer introduction recorded");
      setIntroducing(null);
      setBuyerTermsReference("");
      const refreshed = await Promise.all(
        rows.map(async (row) => [
          row.id,
          (await readMatches({ data: { opportunityId: row.id } })) as Match[],
        ] as const),
      );
      setMatches(Object.fromEntries(refreshed));
    } catch (error: any) {
      toast.error(String(error?.message ?? error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deal intelligence"
        description="Underwrite seller opportunities, investigate discounts, match investors and attach reviewed DOMUREVA regeneration funding."
        actions={
          <Button className="min-h-11" disabled={loadState!=="ready" || busy!==null} onClick={() => setOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            New opportunity
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="border-0 shadow-card">
          <CardContent className="p-4">
            <BrainCircuit className="h-5 w-5 mb-2" />
            <div className="text-sm font-medium">Omniqora intelligence</div>
            <Badge variant="outline" className="mt-2">
              {connected ? "Approved configuration; connection unverified" : "Not activated for this agency"}
            </Badge>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-card">
          <CardContent className="p-4">
            <Landmark className="h-5 w-5 mb-2" />
            <div className="text-sm font-medium">DOMUREVA funding</div>
            <div className="text-xs text-muted-foreground mt-2">
              Only reviewed assessments are accepted.
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-card">
          <CardContent className="p-4">
            <Building2 className="h-5 w-5 mb-2" />
            <div className="text-sm font-medium">Gabley system of record</div>
            <div className="text-xs text-muted-foreground mt-2">
              Seller, buyer, disclosed fee and transaction remain here.
            </div>
          </CardContent>
        </Card>
      </div>

      {loadState==="loading" && <p role="status" className="rounded-lg border p-4 text-sm">Loading authorised opportunities…</p>}
      {loadState==="error" && <Card role="alert"><CardContent className="space-y-3 p-4"><p>Unable to verify your deal workspace.</p><Button type="button" variant="outline" className="min-h-11" onClick={()=>void load()}>Retry</Button></CardContent></Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        {rows.map((row) => {
          let economics:ReturnType<typeof dealEconomics>|null=null;
          try { economics=dealEconomics({purchasePrice:Number(row.purchase_price),conservativeExitValue:Number(row.conservative_exit_value),worksCost:Number(row.works_cost),otherCosts:Number(row.other_costs),investorProfitTarget:Number(row.investor_profit_target),proposedFee:Number(row.proposed_fee)}); } catch { /* No invented values for invalid records. */ }
          const domureva = row.analysis?.domureva;
          const rowMatches = matches[row.id] ?? [];
          const ready = row.fee_disclosed && row.seller_authority_confirmed;
          return (
            <Card key={row.id} className="border-0 shadow-card">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{row.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.postcode || "No postcode"} · {row.status}
                    </div>
                  </div>
                  <Badge variant="secondary">
                    £{Number(row.purchase_price).toLocaleString()}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm">
                  <Metric
                    label="Conservative exit"
                    value={`£${Number(row.conservative_exit_value).toLocaleString()}`}
                  />
                  <Metric
                    label="Fee headroom"
                    value={economics ? economics.feeHeadroom.toLocaleString("en-GB",{style:"currency",currency:"GBP"}) : "Review required"}
                  />
                  <Metric
                    label="Proposed fee"
                    value={`£${Number(row.proposed_fee).toLocaleString()}`}
                  />
                  <Metric
                    label="Investor buffer"
                    value={economics ? economics.investorBufferAfterFee.toLocaleString("en-GB",{style:"currency",currency:"GBP"}) : "Review required"}
                  />
                </div>

                {economics && !economics.viableAtProposedFee && <p className="rounded-md border p-3 text-sm">The entered figures do not meet the investor profit target. Review assumptions before progressing.</p>}
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={row.seller_authority_confirmed ? "secondary" : "outline"}>
                    <Handshake className="mr-1 h-3 w-3" />
                    seller authority {row.seller_authority_confirmed ? "recorded" : "missing"}
                  </Badge>
                  <Badge variant={row.fee_disclosed ? "secondary" : "outline"}>
                    <ShieldCheck className="mr-1 h-3 w-3" />
                    fee {row.fee_disclosed ? "disclosed" : "not disclosed"}
                  </Badge>
                  {row.domureva_case_ref && (
                    <Badge variant="secondary">
                      <Landmark className="mr-1 h-3 w-3" />
                      DOMUREVA
                    </Badge>
                  )}
                </div>

                {domureva && (
                  <div className="rounded-md border p-3 text-xs">
                    <div className="font-medium">DOMUREVA: {domureva.eligibility}</div>
                    <div className="text-muted-foreground">
                      {domureva.schemes?.length ?? 0} reviewed scheme(s) · case {domureva.caseRef}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => openCommercial(row)}>
                    Commercial terms
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => findBuyers(row.id)}
                    disabled={busy === `match:${row.id}`}
                  >
                    {busy === `match:${row.id}` ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Users className="mr-2 h-4 w-4" />
                    )}
                    Find buyers
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {setReview({row,serviceKey:"omniqora.deal-detective"});setApproved(false);}}
                    className="min-h-11" disabled={!connected || busy!==null}
                  >
                    {busy === `omniqora.deal-detective:${row.id}` ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="mr-2 h-4 w-4" />
                    )}
                    Deal Detective
                  </Button>
                  {rowMatches.length > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {setReview({row,serviceKey:"omniqora.property-match"});setApproved(false);}}
                      className="min-h-11" disabled={!connected || busy!==null}
                    >
                      <BrainCircuit className="mr-2 h-4 w-4" />
                      AI match review
                    </Button>
                  )}
                </div>

                {row.ai_run_id && <section className="space-y-2 rounded-lg border p-3"><p className="text-sm font-medium">Recorded intelligence run</p><p className="break-all text-xs text-muted-foreground">{row.ai_run_id}</p><p role="status" className="text-sm">{runStatuses[row.ai_run_id] ?? "Current provider status not checked"}</p><Button type="button" variant="outline" className="min-h-11" disabled={!connected || busy!==null} onClick={()=>void refreshRun(row)}>Check status</Button></section>}
                {rowMatches.length > 0 && (
                  <div className="space-y-2 border-t pt-3">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Investor matches
                    </div>
                    {rowMatches.slice(0, 5).map((match) => (
                      <div
                        key={match.id}
                        className="flex items-center justify-between gap-3 rounded-md border p-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium">
                            {match.investor_profiles?.investor_ref || "Investor"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {Number(match.score).toFixed(0)}% ·{" "}
                            {(match.reasons ?? []).slice(0, 3).join(", ")}
                          </div>
                        </div>
                        {match.status === "introduced" ? (
                          <Badge>introduced</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!ready}
                            title={
                              ready
                                ? "Record buyer terms and introduction"
                                : "Record seller authority and fee disclosure first"
                            }
                            onClick={() =>
                              setIntroducing({
                                matchId: match.id,
                                investorRef:
                                  match.investor_profiles?.investor_ref || "Investor",
                              })
                            }
                          >
                            Introduce
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
        {loadState==="ready" && rows.length === 0 && (
          <Card className="border-dashed">
            <CardContent className="p-10 text-center text-sm text-muted-foreground">
              No deal opportunities yet.
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={Boolean(review)} onOpenChange={value=>{if(!value&&!busy){setReview(null);setApproved(false);}}}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Review intelligence request</DialogTitle></DialogHeader>
          <p className="text-sm">Send a reviewed opportunity reference and numeric deal assumptions to the approved Omniqora service. The request does not include the property title, address, postcode, document links, buyer names or contact details.</p>
          {review?.serviceKey==="omniqora.property-match" && <p className="text-sm">This request also includes up to 25 candidate scores, budget ranges, completion periods and refurbishment preferences without investor identifiers.</p>}
          <p className="text-sm text-muted-foreground">Results are advisory; no offer, introduction, payment or decision is authorised.</p>
          <label className="flex min-h-11 items-center gap-3 text-sm"><Checkbox checked={approved} onCheckedChange={value=>setApproved(value===true)} disabled={busy!==null}/>I have reviewed these data categories and authorise this request.</label>
          <DialogFooter><Button type="button" variant="outline" className="min-h-11" disabled={busy!==null} onClick={()=>{setReview(null);setApproved(false);}}>Cancel</Button><Button type="button" className="min-h-11" disabled={!approved||busy!==null||!connected} onClick={()=>void analyse()}>{busy?"Requesting…":"Request review"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New deal opportunity</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["title", "Title"],
              ["postcode", "Postcode"],
              ["purchasePrice", "Seller / purchase price"],
              ["conservativeExitValue", "Conservative exit value"],
              ["worksCost", "Works"],
              ["otherCosts", "Other costs"],
              ["investorProfitTarget", "Investor profit target"],
              ["proposedFee", "Proposed fee"],
            ].map(([key, label]) => (
              <div key={key} className={key === "title" || key === "postcode" ? "col-span-2" : ""}>
                <Label>{label}</Label>
                <Input
                  type={["title", "postcode"].includes(key) ? "text" : "number"}
                  value={(form as any)[key]}
                  onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button
              onClick={save}
              disabled={
                busy === "create" ||
                !form.title ||
                !form.purchasePrice ||
                !form.conservativeExitValue
              }
            >
              {busy === "create" ? "Saving…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(commercial)} onOpenChange={(value) => !value && setCommercial(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Commercial readiness</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Record the fee structure, the disclosure evidence and seller authority before any
            buyer introduction. References should point to your signed agreement/document record.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Proposed fee</Label>
              <Input
                type="number"
                value={terms.proposedFee}
                onChange={(event) => setTerms({ ...terms, proposedFee: event.target.value })}
              />
            </div>
            <div>
              <Label>Fee payer</Label>
              <Select
                value={terms.feePayer}
                onValueChange={(feePayer) =>
                  setTerms({ ...terms, feePayer: feePayer as Row["fee_payer"] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="buyer">Buyer</SelectItem>
                  <SelectItem value="seller">Seller</SelectItem>
                  <SelectItem value="split">Split</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>VAT treatment</Label>
              <Select
                value={terms.vatTreatment}
                onValueChange={(vatTreatment) =>
                  setTerms({
                    ...terms,
                    vatTreatment: vatTreatment as Row["fee_vat_treatment"],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="inclusive">Inclusive</SelectItem>
                  <SelectItem value="exclusive">Plus VAT / exclusive</SelectItem>
                  <SelectItem value="not_applicable">Not applicable</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <Checkbox
                checked={terms.sellerAuthorityConfirmed}
                onCheckedChange={(checked) =>
                  setTerms({ ...terms, sellerAuthorityConfirmed: checked === true })
                }
              />
              Seller authority / engagement is signed and verified
            </label>
            <div className="col-span-2">
              <Label>Seller authority evidence reference</Label>
              <Input
                placeholder="Document ID, e-sign envelope or matter reference"
                value={terms.sellerAuthorityReference}
                onChange={(event) =>
                  setTerms({ ...terms, sellerAuthorityReference: event.target.value })
                }
              />
            </div>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <Checkbox
                checked={terms.feeDisclosed}
                onCheckedChange={(checked) =>
                  setTerms({ ...terms, feeDisclosed: checked === true })
                }
              />
              Fee and payer have been disclosed in the signed terms
            </label>
            <div className="col-span-2">
              <Label>Fee disclosure evidence reference</Label>
              <Input
                placeholder="Signed sourcing/agency agreement reference"
                value={terms.feeDisclosureReference}
                onChange={(event) =>
                  setTerms({ ...terms, feeDisclosureReference: event.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={saveCommercial}
              disabled={Boolean(commercial && busy === `terms:${commercial.id}`)}
            >
              Save readiness
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(introducing)}
        onOpenChange={(value) => {
          if (!value) {
            setIntroducing(null);
            setBuyerTermsReference("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record buyer introduction</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {introducing?.investorRef}. The database will reject the introduction unless seller
            authority and fee disclosure have already been evidenced.
          </p>
          <div>
            <Label>Buyer terms / engagement evidence reference</Label>
            <Input
              value={buyerTermsReference}
              onChange={(event) => setBuyerTermsReference(event.target.value)}
              placeholder="Signed buyer sourcing agreement or e-sign envelope reference"
            />
          </div>
          <DialogFooter>
            <Button
              onClick={completeIntroduction}
              disabled={
                !buyerTermsReference.trim() ||
                Boolean(introducing && busy === `introduce:${introducing.matchId}`)
              }
            >
              Record introduction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-muted-foreground">{label}</span>
      <div className="font-medium">{value}</div>
    </div>
  );
}
