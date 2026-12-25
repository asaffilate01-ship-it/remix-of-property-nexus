import test from "node:test";
import assert from "node:assert/strict";
import {submitClaim} from "../integration/omniqora/worker.mjs";
import {isPropertyReviewEvent} from "../integration/omniqora/property-review.mjs";
const id=n=>"12345678-1234-4123-8123-123456789ab"+n;
const claim={reviewId:id("1"),agencyId:id("2"),mappingId:id("3"),leaseToken:id("4"),tenantId:id("5"),occurredAt:"2026-12-25T18:30:00.000Z"};
const binding={active:true,authorised:true,agencyId:claim.agencyId,mappingId:claim.mappingId,tenantId:id("5"),productKey:"gabley",origin:"https://example.com",token:"fixture_key."+"a".repeat(32)};
const receiptId=id("6");
test("only enabled, scoped, approved claim can send a metadata-only event",async()=>{
 let calls=0,acks=0;
 const ports={claim,enabled:true,resolveBinding:async()=>binding,verifyLease:async()=>true,acknowledge:async x=>{acks++;assert.equal(x.leaseToken,claim.leaseToken);assert.equal(x.tenantId,claim.tenantId);assert.equal(x.agencyId,claim.agencyId);return true;},fetchImpl:async (url,init)=>{calls++;const {event}=JSON.parse(init.body);assert.ok(isPropertyReviewEvent(event));assert.equal(event.tenantId,binding.tenantId);assert.equal(url.pathname,"/api/platform/runtime");return Response.json({id:receiptId,reviewStatus:"received_not_processed"},{status:201});}};
 assert.deepEqual(await submitClaim({...ports,enabled:false}),{status:"disabled"});
 for(const mismatch of [{...binding,agencyId:id("9")},{...binding,active:false},{...binding,authorised:false},{...binding,mappingId:id("9")},{...binding,tenantId:id("9")}])assert.equal((await submitClaim({...ports,resolveBinding:async()=>mismatch})).status,"mapping_unavailable");
 assert.equal((await submitClaim({...ports,verifyLease:async()=>false})).status,"stale_claim");
 assert.equal(calls,0);assert.equal(acks,0);
 assert.deepEqual(await submitClaim(ports),{status:"received",receiptId});assert.equal(calls,1);assert.equal(acks,1);
});
test("invalid receipt, network failure or stale source lease never record received",async()=>{
 let acks=0;
 const ports={claim,enabled:true,resolveBinding:async()=>binding,verifyLease:async()=>true,acknowledge:async()=>{acks++;return false;}};
 for(const fetchImpl of [async()=>Response.json({id:receiptId},{status:201}),async()=>{throw Error("offline");}])assert.equal((await submitClaim({...ports,fetchImpl})).status,"unconfirmed");
 assert.equal(acks,0);
 assert.equal((await submitClaim({...ports,fetchImpl:async()=>Response.json({id:receiptId,reviewStatus:"received_not_processed"},{status:200})})).status,"unconfirmed");
 assert.equal(acks,1);
});


test("invalid claims and resolver failures never send a request",async()=>{
 const ports={enabled:true,claim,resolveBinding:async()=>{throw Error("unavailable")},verifyLease:async()=>true,acknowledge:async()=>{throw Error("must not ack")},fetchImpl:async()=>{throw Error("must not send")}};
 assert.equal((await submitClaim(ports)).status,"mapping_unavailable");
 assert.equal((await submitClaim({...ports,claim:{...claim,tenantId:"bad"}})).status,"invalid_claim");
});
