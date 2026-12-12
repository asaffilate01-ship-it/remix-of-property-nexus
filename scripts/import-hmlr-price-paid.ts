/**
 * HMLR Price Paid Data importer for a trusted server/runner.
 *
 * Example:
 *   npm run hmlr:import -- --file ./pp-2026.csv --release 2026-10-28 --dry-run
 *   npm run hmlr:import -- --file ./pp-2026.csv --release 2026-10-28 --confirm
 *
 * For a monthly update, use its official PUBLICATION date as --release.
 * For historical data, import earlier baseline files before subsequent
 * monthly updates. This script never scrapes portals or guesses source URLs.
 */
import { createReadStream, statSync } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { isGableyProductionProject } from "../src/lib/gabley-project.ts";
import { prepareHmlrImport, validateHmlrBatchReceipt, HMLR_ATTRIBUTION, type HmlrChange } from "../src/lib/hmlr-ingestion.ts";

const args = process.argv.slice(2);
function flag(key: string): string | null {
  const at = args.indexOf(key);
  if (at < 0) return null;
  return args[at+1] || null;
}
const file = flag("--file");
const release = flag("--release");
const confirm = args.includes("--confirm");
const dryRun = args.includes("--dry-run");
const maxRows = flag("--max-rows") ? Number(flag("--max-rows")) : 20_000_000;
if (!file || !release || !/^\d{4}-\d{2}-\d{2}$/.test(release) ||
  !Number.isInteger(maxRows) || maxRows < 1 || maxRows > 50_000_000 ||
  new Date(release+"T12:00:00Z").toISOString().slice(0,10) !== release ||
  confirm === dryRun) {
  throw new Error("Use --file <official-HMLR.csv> --release YYYY-MM-DD and either --dry-run or --confirm.");
}
if (statSync(file).size < 1) throw new Error("Empty Price Paid file");
if (!confirm && !dryRun) throw new Error("Import requires --confirm");

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dryRun && (!url || !key)) {
  throw new Error("SUPABASE_URL and a server-only SUPABASE_SERVICE_ROLE_KEY are required.");
}
if (!dryRun && !isGableyProductionProject(url)) {
  throw new Error("Confirmed import requires the approved Gabley hosted Supabase project.");
}
const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
if(release<"1995-01-01"||release>tomorrow) throw new Error("Invalid official release date");
if(!statSync(file).isFile()) throw new Error("Import source must be a regular file");

let source:ReturnType<typeof createReadStream>|undefined;
let folder:string|undefined;
let applied=0,ignored=0;
try {
  // Never submit partially validated source data to the production database.
  // The confirmed path stages normalized batches into a private temporary file.
  if(!dryRun) folder=await mkdtemp(join(tmpdir(),"gabley-hmlr-"));
  const spoolPath=folder?join(folder,"validated.ndjson"):null;
  const spool=spoolPath?await open(spoolPath,"ax",0o600):null;
  let summary:Awaited<ReturnType<typeof prepareHmlrImport>>;
  try {
    source=createReadStream(file,{highWaterMark:128*1024});
    summary=await prepareHmlrImport(source,release,maxRows,async batch=>{
      if(spool) await spool.appendFile(JSON.stringify(batch)+"\n","utf8");
    });
    if(spool) await spool.sync();
  } finally {await spool?.close();}
  console.log(JSON.stringify({sourceValidated:true,release,...summary}));
  if(!dryRun && spoolPath) {
    const supabase=createClient(url!,key!,{auth:{persistSession:false,autoRefreshToken:false}});
    const stream=createReadStream(spoolPath,{encoding:"utf8"});
    const reader=createInterface({input:stream,crlfDelay:Infinity});
    try {
      for await(const line of reader) {
        const batch=JSON.parse(line) as HmlrChange[];
        if(!Array.isArray(batch)||batch.length<1||batch.length>300) throw new Error("Invalid local staged batch");
        const {data,error}=await supabase.rpc("apply_deal_hmlr_changes" as never,{_release_on:release,_changes:batch} as never);
        if(error) throw new Error("Price Paid batch rejected");
        const receipt=validateHmlrBatchReceipt(data,batch.length);
        applied+=receipt.applied;ignored+=receipt.ignored;
      }
    } finally {reader.close();stream.destroy();}
    if(applied+ignored!==summary.valid) throw new Error("Import counts do not reconcile");
  }
  console.log(JSON.stringify({success:true,dryRun,release,...summary,applied,ignoredOlderRelease:ignored,licence:HMLR_ATTRIBUTION},null,2));
} catch(error) {
  console.error(JSON.stringify({success:false,dryRun,release,confirmedApplied:applied,confirmedIgnored:ignored,message:"Import not confirmed complete. A database batch error may leave earlier accepted batches; reconcile before rerunning."}));
  throw error;
} finally {source?.destroy();if(folder) await rm(folder,{recursive:true,force:true});}
