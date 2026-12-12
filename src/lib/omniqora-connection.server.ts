import { createHash } from "node:crypto";
import { z } from "zod";
import { readBoundedRequest } from "./bounded-request.server.ts";

const uuid=z.string().uuid();
const grant=z.object({agencyId:uuid,tenantId:uuid,token:z.string().min(32).max(512).regex(/^[A-Za-z0-9._~-]+$/)}).strict();
type Environment=Record<string,string|undefined>;
export type ConnectionScope={id:string;omniqora_tenant_id:string|null};
export function resolveOmniqoraConnection(env:Environment,agency:ConnectionScope) {
  if(env.OMNIQORA_INTELLIGENCE_ENABLED!=="true" || !agency.omniqora_tenant_id) return null;
  try {
    const raw=env.OMNIQORA_SERVICE_GRANTS;
    if(!raw || raw.length>100_000) return null;
    const grants=z.array(grant).min(1).max(100).parse(JSON.parse(raw));
    if(new Set(grants.map(g=>g.agencyId.toLowerCase())).size!==grants.length ||
      new Set(grants.map(g=>g.tenantId.toLowerCase())).size!==grants.length ||
      new Set(grants.map(g=>g.token)).size!==grants.length) return null;
    const match=grants.find(g=>g.agencyId.toLowerCase()===agency.id.toLowerCase() &&
      g.tenantId.toLowerCase()===agency.omniqora_tenant_id!.toLowerCase());
    if(!match) return null;
    const url=new URL(env.OMNIQORA_INTELLIGENCE_URL??"");
    const origin=new URL(env.OMNIQORA_APPROVED_ORIGIN??"");
    if(url.protocol!=="https:" || url.username || url.password || url.hash || url.search ||
      origin.protocol!=="https:" || origin.username || origin.password || origin.pathname!=="/" ||
      origin.search || origin.hash || url.origin!==origin.origin || (url.port && url.port!=="443")) return null;
    return {url:url.toString(),token:match.token,tenantId:match.tenantId};
  } catch {return null;}
}

const statuses=["queued","pending","running","completed","succeeded","failed","cancelled","canceled","blocked","awaiting_approval","requires_approval"] as const;
const receipt=z.object({runId:uuid,status:z.string().min(1).max(100)}).strip();
export function parseOmniqoraReceipt(value:unknown,expectedId?:string) {
  const result=receipt.safeParse(value);
  if(!result.success || (expectedId && result.data.runId.toLowerCase()!==expectedId.toLowerCase())) throw new Error("Unable to verify Omniqora run receipt");
  const status=statuses.find(s=>s===result.data.status)??"unknown";
  return {runId:result.data.runId,status};
}

export function omniqoraRequestKey(agencyId:string,opportunityId:string,version:string,serviceKey:string) {
  return createHash("sha256").update(JSON.stringify([agencyId,opportunityId,version,serviceKey])).digest("hex");
}

/** Never return arbitrary provider error or output bodies to the browser. */
export async function requestOmniqora(
  connection:NonNullable<ReturnType<typeof resolveOmniqoraConnection>>,
  payload:Record<string,unknown>, key?:string, expectedId?:string, transport:typeof fetch=fetch,
) {
  const raw=JSON.stringify(payload);
  if(new TextEncoder().encode(raw).byteLength>131072) throw new Error("Omniqora request exceeds approved size");
  const headers:Record<string,string>={authorization:"Bearer "+connection.token,"content-type":"application/json"};
  if(key) headers["idempotency-key"]=key;
  const response=await transport(connection.url,{method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(30000),body:raw});
  if(!response.ok) throw new Error("Omniqora did not confirm the request");
  let parsed:unknown;
  try {parsed=JSON.parse(await readBoundedRequest(response,262144));}
  catch {throw new Error("Unable to verify Omniqora response");}
  return parseOmniqoraReceipt(parsed,expectedId);
}

const amount=z.coerce.number().finite().min(0).max(100_000_000);
const candidate=z.object({score:z.coerce.number().min(0).max(100),investor_profiles:z.object({
  min_budget:amount,max_budget:amount,completion_days:z.number().int().min(1).max(365).nullable(),
  accepts_refurbishment:z.boolean(),accepts_council_scheme:z.boolean()
}).strip()}).strip();
export function minimizeOmniqoraMatches(values:unknown[]) {
  return values.slice(0,25).flatMap((value,index)=>{
    const parsed=candidate.safeParse(value);
    if(!parsed.success || parsed.data.investor_profiles.min_budget>parsed.data.investor_profiles.max_budget) return [];
    return [{candidateIndex:index+1,score:parsed.data.score,investor_profiles:parsed.data.investor_profiles}];
  });
}
