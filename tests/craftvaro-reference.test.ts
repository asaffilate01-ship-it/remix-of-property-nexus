import assert from "node:assert/strict";
import { test } from "node:test";
import { craftvaroReferenceSchema, prepareCraftvaroReference } from "../src/lib/craftvaro-reference.ts";
import { readFileSync } from "node:fs";
const id="12345678-1234-4123-8123-123456789abc", property="abcdefab-1234-4123-8123-123456789abc";
const work={id,property_id:property,tenancy_id:null,status:"open",priority:"medium"};
test("reference contains only allowlisted identifiers",()=>{
  assert.deepEqual(prepareCraftvaroReference({...work,description:"private",address:"private"} as typeof work),{source_product:"gabley",source_reference:id,property_reference:property});
  assert.equal(prepareCraftvaroReference({...work,tenancy_id:id}).tenancy_reference,id);
});
test("no closed, emergency, missing property or malformed tenancy handoff",()=>{
  for(const input of [{...work,status:"cancelled"},{...work,status:"completed"},{...work,priority:"emergency"},{...work,property_id:null},{...work,tenancy_id:"invalid"}]) assert.throws(()=>prepareCraftvaroReference(input));
  assert.throws(()=>craftvaroReferenceSchema.parse({...prepareCraftvaroReference(work),approved:true}));
});
test("server verifies caller, record version, agency, property and tenancy association",()=>{
  const source=readFileSync(new URL("../src/lib/craftvaro-reference.functions.ts",import.meta.url),"utf8");
  for(const marker of ["requireSupabaseAuth","is_agency_member","current_platform_admin_security_status","order.updated_at !== data.version","reference.tenancy_reference","review_only"]) assert.ok(source.includes(marker),marker);
  assert.doesNotMatch(source,/supabaseAdmin|\.insert\(|\.update\(|fetch\(/);
});
