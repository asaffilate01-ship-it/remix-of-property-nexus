import assert from "node:assert/strict";
import { test } from "node:test";
import { INTEGRATION_REGISTER, filterIntegrationRegister } from "../src/lib/integration-register.ts";
import { PROPERTY_SERVICES, propertyServices, propertyServiceBrief } from "../src/lib/portfolio-network.ts";
test("catalogue and connection register are explicit about unverified services",()=>{
  assert.equal(filterIntegrationRegister("  ").length,INTEGRATION_REGISTER.length);
  assert.equal(filterIntegrationRegister("qUanTivara").length,1);
  assert.equal(filterIntegrationRegister("not-a-provider-xyz").length,0);
  assert.equal(new Set(INTEGRATION_REGISTER.map(x=>x.title)).size,INTEGRATION_REGISTER.length);
  assert.equal(new Set(PROPERTY_SERVICES.map(x=>x.id)).size,PROPERTY_SERVICES.length);
  assert.equal(propertyServices({country:"GB",limit:PROPERTY_SERVICES.length}).length,PROPERTY_SERVICES.length);
  assert.equal(propertyServices({country:"FR"}).length,0);
  for(const service of PROPERTY_SERVICES) assert.match(propertyServiceBrief(service.id,""),/No commitment or customer data transfer is authorised/);
  assert.match(filterIntegrationRegister("Craftvaro")[0].status,/Reviewed reference/);
});
