import { createHash, timingSafeEqual } from "node:crypto";

type ServiceGrant = { agencyId: string; opportunityId: string; caseRef: string; tokenSha256: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = /^[0-9a-f]{64}$/;

/** Configuration is server-only and fails closed. Tokens are provisioned per reviewed record. */
export function resolveDomurevaGrant(header: string | null, raw: string | undefined): ServiceGrant | null {
  if (!raw || raw.length > 100_000 || !header?.startsWith("Bearer ")) return null;
  const token = header.slice(7);
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(token)) return null;
  try {
    const grants: unknown = JSON.parse(raw);
    if (!Array.isArray(grants) || grants.length === 0 || grants.length > 200) return null;
    const seen = new Set<string>();
    const scopes = new Set<string>();
    let matched: ServiceGrant | null = null;
    const actual = createHash("sha256").update(token).digest();
    for (const grant of grants) {
      if (!grant || typeof grant !== "object" || Array.isArray(grant) ||
          Object.keys(grant).sort().join(",") !== "agencyId,caseRef,opportunityId,tokenSha256" ||
          typeof grant.agencyId !== "string" || !uuid.test(grant.agencyId) ||
          typeof grant.opportunityId !== "string" || !uuid.test(grant.opportunityId) ||
          typeof grant.caseRef !== "string" || !grant.caseRef.trim() || grant.caseRef.length > 200 ||
          typeof grant.tokenSha256 !== "string" || !digest.test(grant.tokenSha256) ||
          seen.has(grant.tokenSha256)) return null;
      const scope = grant.agencyId.toLowerCase() + ":" + grant.opportunityId.toLowerCase();
      if (scopes.has(scope)) return null;
      scopes.add(scope);
      seen.add(grant.tokenSha256);
      if (timingSafeEqual(actual, Buffer.from(grant.tokenSha256, "hex"))) matched = grant;
    }
    return matched;
  } catch {
    return null;
  }
}

export function matchesDomurevaGrant(grant: ServiceGrant, input: {
  agencyId: string; opportunityId: string; domurevaCaseRef: string;
}): boolean {
  return grant.agencyId.toLowerCase() === input.agencyId.toLowerCase() &&
    grant.opportunityId.toLowerCase() === input.opportunityId.toLowerCase() &&
    grant.caseRef === input.domurevaCaseRef;
}
