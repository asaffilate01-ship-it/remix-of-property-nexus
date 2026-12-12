import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GABLEY_PROJECT_REF, GABLEY_PROJECT_ORIGIN, isGableyProductionProject } from "../src/lib/gabley-project.ts";

test("production project pin agrees with the tracked Supabase config", () => {
  const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
  assert.equal(config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1], GABLEY_PROJECT_REF);
  assert.ok(isGableyProductionProject(GABLEY_PROJECT_ORIGIN));
  assert.ok(isGableyProductionProject(GABLEY_PROJECT_ORIGIN + "/"));
});

test("production writes reject foreign projects, credentials and alternate URLs", () => {
  for (const value of [undefined, "", "https://other.supabase.co", "https://ebzinvoxundsdubczqfg.supabase.co",
    GABLEY_PROJECT_ORIGIN + ".example.org", GABLEY_PROJECT_ORIGIN + "/rest/v1",
    GABLEY_PROJECT_ORIGIN + "?key=1", GABLEY_PROJECT_ORIGIN + "#other",
    GABLEY_PROJECT_ORIGIN.replace("https:", "http:"),
    GABLEY_PROJECT_ORIGIN.replace("https://", "https://user:pass@"),
    GABLEY_PROJECT_ORIGIN + ":8443"]) {
    assert.equal(isGableyProductionProject(value), false);
  }
});
