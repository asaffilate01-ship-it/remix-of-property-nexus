import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
const cli=new URL("../scripts/import-hmlr-price-paid.ts",import.meta.url);
const date="2025-12-01";
const good=['{TEST-1}','275000','2025-04-20 00:00','LU1 2AA','T','N','F','10','','Test Lane','','LUTON','LUTON','BEDFORDSHIRE','A'].map(value=>JSON.stringify(value)).join(",");
function run(file:string,mode:string[],env:Record<string,string>={}) {
  return spawnSync(process.execPath,["--experimental-strip-types",decodeURIComponent(cli.pathname),"--file",file,"--release",date,...mode],{
    encoding:"utf8",timeout:30_000,env:{...process.env,SUPABASE_URL:"",SUPABASE_SERVICE_ROLE_KEY:"",...env},
  });
}
test("HMLR CLI dry run validates source and reports zero applied writes",()=>{
  const folder=mkdtempSync(join(tmpdir(),"gabley-cli-fixture-"));
  try {
    const file=join(folder,"synthetic.csv");writeFileSync(file,good+"\n");
    const result=run(file,["--dry-run"]);
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/"sourceValidated":true/);
    assert.match(result.stdout,/"valid": 1/);
    assert.match(result.stdout,/"applied": 0/);
    assert.equal(run(file,["--confirm","--dry-run"]).status,1);
    const wrong=run(file,["--confirm"],{SUPABASE_URL:"https://unrelated.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture-not-a-real-key"});
    assert.notEqual(wrong.status,0);assert.match(wrong.stderr,/approved Gabley hosted Supabase project/);
    writeFileSync(file,good+"\n\"unterminated");
    const malformed=run(file,["--dry-run"]);assert.notEqual(malformed.status,0);assert.doesNotMatch(malformed.stdout,/"success": true/);
  } finally {rmSync(folder,{recursive:true,force:true});}
});
