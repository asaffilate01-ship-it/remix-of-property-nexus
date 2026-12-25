// Source worker core; no browser use, no direct DB/network access except
// the explicit server ports. A claim must be atomically leased and fenced.
import { createPropertyReviewEvent } from "./property-review.mjs";
import { createOmniqoraPlatformClient } from "./client.mjs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export async function submitClaim({ enabled, claim, resolveBinding, verifyLease, acknowledge, fetchImpl }) {
  if (enabled !== true) return { status:"disabled" };
  if (!claim || !uuid.test(claim.reviewId) || !uuid.test(claim.agencyId) || !uuid.test(claim.leaseToken) ||
      !uuid.test(claim.mappingId) || !uuid.test(claim.tenantId)) return { status:"invalid_claim" };
  // resolveBinding must recheck grant, current source permission, order revision
  // and lease. Never use a URL, token or tenant identifier from the queued event.
  let binding;
  try { binding=await resolveBinding(claim); } catch { return {status:"mapping_unavailable"}; }
  if (!binding || binding.active !== true || binding.agencyId !== claim.agencyId ||
      binding.mappingId !== claim.mappingId || binding.tenantId !== claim.tenantId ||
      binding.productKey !== "gabley" || binding.authorised !== true) return {status:"mapping_unavailable"};
  try {
    const event=createPropertyReviewEvent("gabley",{reviewId:claim.reviewId,reviewKind:"repair",revision:1,occurredAt:claim.occurredAt});
    if (await verifyLease(claim) !== true) return {status:"stale_claim"};
    const sdk=createOmniqoraPlatformClient({origin:binding.origin,token:binding.token,tenantId:binding.tenantId,productKey:"gabley",fetchImpl});
    const receipt=await sdk.event(event);
    if (!uuid.test(receipt.id) || receipt.reviewStatus!=="received_not_processed") return {status:"unconfirmed"};
    // Acknowledge only while the same lease token is valid. A false/failed
    // write is an unconfirmed result; retry the exact immutable event.
    if (await acknowledge({reviewId:claim.reviewId,leaseToken:claim.leaseToken,mappingId:claim.mappingId,agencyId:claim.agencyId,tenantId:claim.tenantId,receiptId:receipt.id}) !== true) return {status:"unconfirmed"};
    return {status:"received",receiptId:receipt.id};
  } catch { return {status:"unconfirmed"}; }
}

