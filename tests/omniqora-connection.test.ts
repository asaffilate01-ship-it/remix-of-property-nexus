import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveOmniqoraConnection,parseOmniqoraReceipt,requestOmniqora,minimizeOmniqoraMatches,omniqoraRequestKey } from "../src/lib/omniqora-connection.server.ts";
const agency={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",omniqora_tenant_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"};
const env={OMNIQORA_INTELLIGENCE_ENABLED:"true",OMNIQORA_APPROVED_ORIGIN:"https://example.test",OMNIQORA_INTELLIGENCE_URL:"https://example.test/intelligence",OMNIQORA_SERVICE_GRANTS:JSON.stringify([{agencyId:agency.id,tenantId:agency.omniqora_tenant_id,token:"a".repeat(43)}])};
test("Omniqora requires an explicit activation, precise agency mapping and approved HTTPS origin",()=>{
 assert.ok(resolveOmniqoraConnection(env,agency));
 for(const bad of [{...env,OMNIQORA_INTELLIGENCE_ENABLED:"false"},{...env,OMNIQORA_SERVICE_GRANTS:"[]"},{...env,OMNIQORA_INTELLIGENCE_URL:"https://example.test.evil.test/intelligence"},{...env,OMNIQORA_INTELLIGENCE_URL:"https://user:pass@example.test/intelligence"},{...env,OMNIQORA_INTELLIGENCE_URL:"https://example.test/intelligence?secret=x"}]) assert.equal(resolveOmniqoraConnection(bad,agency),null);
 assert.equal(resolveOmniqoraConnection(env,{...agency,id:agency.omniqora_tenant_id}),null);
 assert.equal(resolveOmniqoraConnection(env,{...agency,omniqora_tenant_id:agency.id}),null);
});
test("receipts expose only bounded metadata and must match the requested run",()=>{
 assert.deepEqual(parseOmniqoraReceipt({runId:agency.id,status:"running",privateOutput:"secret"}),{runId:agency.id,status:"running"});
 assert.equal(parseOmniqoraReceipt({runId:agency.id,status:"invented"}).status,"unknown");
 assert.throws(()=>parseOmniqoraReceipt({runId:agency.id,status:"running"},agency.omniqora_tenant_id));
 assert.throws(()=>parseOmniqoraReceipt({runId:"bad",status:"running"}));
});
test("review data minimizes candidate fields and deterministic request keys separate scope",()=>{
 const rows=minimizeOmniqoraMatches([{score:70,reasons:["private"],investor_profiles:{id:agency.id,min_budget:100,max_budget:200,completion_days:null,accepts_refurbishment:true,accepts_council_scheme:false,areas:["private"],funding_status:"private"}}]);
 assert.deepEqual(rows,[{candidateIndex:1,score:70,investor_profiles:{min_budget:100,max_budget:200,completion_days:null,accepts_refurbishment:true,accepts_council_scheme:false}}]);
 assert.notEqual(omniqoraRequestKey("a","b","v","x"),omniqoraRequestKey("a","b","v","y"));
});
test("connector rejects redirects and oversized or mismatched receipts using a fake transport",async()=>{
 const c=resolveOmniqoraConnection(env,agency);assert.ok(c);
 const result=await requestOmniqora(c,{operation:"run.get"},"test",agency.id,async(_url,init)=>{
  assert.equal(init?.redirect,"error");assert.equal(new Headers(init?.headers).get("idempotency-key"),"test");
  return new Response(JSON.stringify({runId:agency.id,status:"completed",privateOutput:"ignored"}));
 });
 assert.deepEqual(result,{runId:agency.id,status:"completed"});
 await assert.rejects(requestOmniqora(c,{},undefined,undefined,async()=>new Response("x".repeat(262145))),/verify/);
 await assert.rejects(requestOmniqora(c,{},undefined,undefined,async()=>new Response("private provider error",{status:503})),/did not confirm/);
});
