import assert from "node:assert/strict";
import { test } from "node:test";
import { readBoundedRequest } from "../src/lib/bounded-request.server.ts";
test("request size is limited by bytes and declared length", async () => {
  assert.equal(await readBoundedRequest(new Request("https://test.invalid",{method:"POST",body:"£"}),2),"£");
  await assert.rejects(readBoundedRequest(new Request("https://test.invalid",{method:"POST",body:"£"}),1),/too large/);
  await assert.rejects(readBoundedRequest(new Request("https://test.invalid",{method:"POST",headers:{"content-length":"9999"},body:"a"}),10),/too large/);
  await assert.rejects(readBoundedRequest(new Request("https://test.invalid"),10),/Missing/);
});
