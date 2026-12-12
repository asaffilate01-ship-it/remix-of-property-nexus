import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { resolveDomurevaGrant, matchesDomurevaGrant } from "../src/lib/partner-grant.server.ts";

const token = "a".repeat(43);
const grant = { agencyId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  opportunityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", caseRef: "reviewed-case",
  tokenSha256: createHash("sha256").update(token).digest("hex") };
const auth = "Bearer " + token;
const input = { agencyId: grant.agencyId, opportunityId: grant.opportunityId, domurevaCaseRef: grant.caseRef };

test("DOMUREVA grant is disabled without explicit scope and rejects invalid configuration", () => {
  for (const raw of [undefined, "", "not json", "[]", JSON.stringify([grant, grant]), JSON.stringify([{...grant, tokenSha256: token}]), JSON.stringify([{...grant, unexpected: true}])]) {
    assert.equal(resolveDomurevaGrant(auth, raw), null);
  }
  assert.equal(resolveDomurevaGrant("Bearer " + "b".repeat(43), JSON.stringify([grant])), null);
});

test("DOMUREVA credentials cannot authorize a different agency, opportunity or case", () => {
  const resolved = resolveDomurevaGrant(auth, JSON.stringify([grant]));
  assert.ok(resolved);
  assert.equal(matchesDomurevaGrant(resolved, input), true);
  assert.equal(matchesDomurevaGrant(resolved, {...input, agencyId: input.opportunityId}), false);
  assert.equal(matchesDomurevaGrant(resolved, {...input, opportunityId: input.agencyId}), false);
  assert.equal(matchesDomurevaGrant(resolved, {...input, domurevaCaseRef: "other"}), false);
});
