import { CONTACT_TOPICS, CONTACT_TOPIC_LABELS, PARTNER_PATHWAYS, isContactTopic } from "../src/lib/contact-topics.ts";
import { normalizeUKPostcode, parseCouncilArea, propertyCheckLinks } from "../src/lib/council-area.ts";
import { INTEGRATION_REGISTER } from "../src/lib/integration-register.ts";
import { normalizeContactNumber, whatsappContactUrl, callbackMessage } from "../src/lib/contact-links.ts";
import { DEMO_STATEMENT_ROWS, optionsForDemoRow, summarizeDemoReview, summarizeDemoStatement } from "../src/lib/demo-statement.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { parseStatementCsv, parseStatementLines, statementAmount, statementDate } from "../src/lib/statement-import.ts";
import { statementBatch, statementId } from "../src/lib/statement-batch.ts";

import { agencyActions } from "../src/lib/agency-action-centre.ts";
const agencySnapshot = { urgent_work_orders: 0, overdue_compliance: 0, arrears_count: 0, upcoming_compliance: 0, open_leads: 0, viewings_next_7d: 0, draft_listings: 0 };
test("agency action centre prioritises urgent repair and expiry evidence before sales activity", () => {
  const actions = agencyActions({ ...agencySnapshot, urgent_work_orders: 2, overdue_compliance: 1, arrears_count: 3, open_leads: 9 });
  assert.deepEqual(actions.map(a => [a.route, a.count]), [["/work-orders",2],["/compliance",1],["/arrears",3],["/leads",9]]);
  assert.deepEqual(agencyActions(agencySnapshot), []);
});
test("agency action centre rejects unknown or invalid counts", () => {
  assert.throws(() => agencyActions({ ...agencySnapshot, urgent_work_orders: -1 }));
  assert.throws(() => agencyActions({ ...agencySnapshot, open_leads: NaN }));
});

test("German CSV supports decimal commas, thousands, quoted separators and multiline text", () => {
 const { rows } = parseStatementCsv('Datum;Betrag;Name;Verwendungszweck\n24.10.2026;1.234,56;"Müller; GmbH";"Miete\nOktober"\n25.10.2026;-15,50;Bank;Gebühr');
 assert.equal(rows[0].amount, 1234.56); assert.equal(rows[0].counterparty, "Müller; GmbH"); assert.equal(rows[0].purpose, "Miete\nOktober"); assert.equal(rows[1].amount, -15.5);
});
test("UK CSV supports quoted thousands and escaped quotes", () => {
 const { rows } = parseStatementCsv('date,amount,counterparty,reference\n2026-10-24,"1,250.00","A ""B""",rent');
 assert.equal(rows[0].amount,1250); assert.equal(rows[0].counterparty,'A "B"');
});
test("invalid dates/amounts/headers and malformed rows fail closed", () => {
 for (const input of ['date,amount\n2026-02-30,100','date,amount\n2026-10-01,abc','name,amount\nA,100','date,amount\n2026-10-01,100,extra','date,amount\n2026-10-01,"100']) assert.throws(() => parseStatementCsv(input));
 assert.throws(() => statementDate("01/02/26")); assert.throws(() => statementAmount("1e3")); assert.throws(() => statementAmount(""));
});
test("duplicate rows are excluded visibly", () => {
 const result = parseStatementCsv('date,amount,reference\n2026-10-01,950,rent\n2026-10-01,950,rent');
 assert.equal(result.rows.length,1); assert.equal(result.warnings.length,1);
});
test("PDF accepts clear signed amounts and flags ambiguous balances", () => {
 const result = parseStatementLines(['2026-10-01 RENT +950.00','02.10.2026 Repair -38,50','2026-10-03 Rent +950.00 1,900.00','2026-10-04 Opening balance +1900.00']);
 assert.equal(result.rows.length,2); assert.equal(result.rows[1].amount,-38.5); assert.equal(result.warnings.length,3);
 assert.throws(() => parseStatementLines(['2026-10-01 Rent 950.00']));
});
test("server validation rejects invalid inputs independently of the UI", () => {
 assert.throws(() => statementBatch.parse({rows:[{booking_date:'2026-02-30',amount:10}]}));
 assert.throws(() => statementBatch.parse({rows:[{booking_date:'2026-10-01',amount:0.001}]}));
 assert.throws(() => statementBatch.parse({rows:[]}));
});
test("idempotency IDs are stable, tenant-scoped and change with transaction details", async () => {
 const row = statementBatch.parse({rows:[{booking_date:'2026-10-01',amount:950,reference:'Rent'}]}).rows[0];
 const id = await statementId('org-a', row);
 assert.equal(id, await statementId('org-a',row)); assert.notEqual(id, await statementId('org-b',row)); assert.notEqual(id, await statementId('org-a',{...row,amount:951}));
 assert.match(id,/^[\da-f]{8}-[\da-f]{4}-5[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
});

import { collectPages, summarizeRent } from "../src/lib/portfolio-summary.ts";
test("charge cohort includes partial receipts and arrears include earlier months", () => {
 const result = summarizeRent([
 {amount:1000,paid_amount:400,due_date:'2026-10-01',status:'due'},
 {amount:500,paid_amount:100,due_date:'2026-09-01',status:'overdue'},
 {amount:200,paid_amount:0,due_date:'2026-10-01',status:'waived'},
 {amount:900,paid_amount:900,due_date:'2026-10-01',status:'paid'},
 {amount:100,paid_amount:0,due_date:'2026-10-24',status:'due'},
 ],'2026-10','2026-10-24');
 assert.deepEqual(result,{expected:2000,received:1300,overdue:1000,overdueCount:2});
});
test("inconsistent paid status does not hide an outstanding balance", () => {
 assert.equal(summarizeRent([{amount:100,paid_amount:40,due_date:'2026-10-01',status:'paid'}],'2026-10','2026-10-24').overdue,60);
});
test("pagination reads beyond 500 and tolerates lower server row caps", async () => {
 const source = Array.from({length:1101}, (_,i)=>i);
 const rows = await collectPages(async (from,to)=>({data:source.slice(from,Math.min(from+250,to+1)),error:null}));
 assert.equal(rows.length,1101); assert.equal(rows[1100],1100);
 await assert.rejects(()=>collectPages(async ()=>({data:null,error:{message:'offline'}})),/offline/);
});

test("currency columns reject foreign-currency statements", () => {
 assert.throws(() => parseStatementCsv('date,amount,currency\n2026-10-24,10,USD', 'EUR'));
 assert.equal(parseStatementCsv('date,amount,currency\n2026-10-24,10,EUR', 'EUR').rows[0].amount,10);
});

test("statement demo totals are arithmetically correct and do not book rent", () => {
  const totals = summarizeDemoStatement(DEMO_STATEMENT_ROWS);
  assert.deepEqual(totals, { incomeMinor: 135000, expensesMinor: 21850, netMinor: 113150 });
  assert.equal(summarizeDemoReview(DEMO_STATEMENT_ROWS, {}).ready, false);
  assert.deepEqual(summarizeDemoReview([], {}), { reviewed: 0, total: 0, ready: false });
});

test("statement demo requires explicit review of each line", () => {
  const choices = { a1: "rent", a2: "maintenance", a3: "other_expense", a4: "rent", a5: "utilities" } as const;
  assert.deepEqual(summarizeDemoReview(DEMO_STATEMENT_ROWS, choices), { reviewed: 5, total: 5, ready: true });
  assert.deepEqual(summarizeDemoReview(DEMO_STATEMENT_ROWS, { ...choices, a5: "unassigned" }), { reviewed: 4, total: 5, ready: false });
  assert.deepEqual(optionsForDemoRow(DEMO_STATEMENT_ROWS[0]).slice(1), ["rent", "other_income"]);
  assert.throws(() => summarizeDemoReview(DEMO_STATEMENT_ROWS, { ...choices, a2: "rent" }), /category/i);
  assert.throws(() => summarizeDemoReview([...DEMO_STATEMENT_ROWS, DEMO_STATEMENT_ROWS[0]], {}), /duplicate/i);
  assert.throws(() => summarizeDemoStatement([{...DEMO_STATEMENT_ROWS[0], amountMinor: Number.NaN}]), /amount/i);
});

import { mergeThreadMessages } from "../src/lib/inbox-messages.ts";
test("inbox deduplicates realtime events, rejects other threads and orders messages", () => {
  const first = { id: "a", thread_id: "thread-a", created_at: "2026-11-25T06:00:00Z" };
  const later = { id: "b", thread_id: "thread-a", created_at: "2026-11-25T06:01:00Z" };
  const other = { id: "c", thread_id: "thread-b", created_at: "2026-11-25T06:02:00Z" };
  assert.deepEqual(mergeThreadMessages("thread-a", [later, first], [later, other]), [first, later]);
  assert.deepEqual(mergeThreadMessages("thread-b", [first], [other]), [other]);
});
test("inbox message ordering handles timestamp offsets and stable ties", () => {
  const a = { id: "a", thread_id: "t", created_at: "2026-11-25T07:00:00+01:00" };
  const b = { id: "b", thread_id: "t", created_at: "2026-11-25T06:00:00Z" };
  const c = { id: "c", thread_id: "t", created_at: "2026-11-25T06:01:00Z" };
  assert.deepEqual(mergeThreadMessages("t", [c, b, a], []), [a, b, c]);
});

import { parseListingDraft, listingRoomCount, canReviewListingDraft } from "../src/lib/listing-draft.ts";
test("AI listing studio rejects invalid or incomplete provider output", () => {
  const draft = { headline: "A bright home", short: "A home in London.", long: "Verified description.", bullets: ["Garden"], caption: "Explore this home." };
  assert.deepEqual(parseListingDraft(JSON.stringify(draft)), draft);
  for (const bad of [null, "not JSON", "{}", JSON.stringify({...draft, headline:" "}), JSON.stringify({...draft, bullets:[42]}), JSON.stringify({...draft, long:"x".repeat(6001)}), JSON.stringify({...draft, unexpected:true})]) {
    assert.throws(() => parseListingDraft(bad), /invalid listing copy/i);
  }
});
test("unknown room counts are not converted into zero and review is tied to listing/version", () => {
  assert.equal(listingRoomCount(null), "Not recorded");
  assert.equal(listingRoomCount(-1), "Not recorded");
  assert.equal(listingRoomCount(0), 0);
  assert.equal(listingRoomCount(3), 3);
  const draft = { listingId: "a", version: "2026-12-01T10:00:00Z" };
  assert.equal(canReviewListingDraft("a", draft, "Verified description."), true);
  assert.equal(canReviewListingDraft("b", draft, "Verified description."), false);
  assert.equal(canReviewListingDraft("a", {...draft, version:""}, "Verified description."), false);
  assert.equal(canReviewListingDraft("a", draft, " "), false);
  assert.equal(canReviewListingDraft("a", draft, "x".repeat(6001)), false);
});

import { allowedWorkOrderStatuses, workOrderStatePatch, canManageWorkOrders } from "../src/lib/work-order-state.ts";
test("maintenance permissions distinguish tenants, assigned trades and agency managers", () => {
  const current = { status: "open", priority: "medium", completed_at: null } as const;
  assert.deepEqual(allowedWorkOrderStatuses("tenant", "open"), ["open"]);
  assert.deepEqual(allowedWorkOrderStatuses("contractor", "completed"), ["completed"]);
  assert.ok(allowedWorkOrderStatuses("agent", "completed").includes("open"));
  assert.equal(canManageWorkOrders("landlord"), true);
  assert.equal(canManageWorkOrders("contractor"), false);
  assert.throws(() => workOrderStatePatch("tenant", current, { status: "completed" }, "2026-12-01T09:00:00Z"), /read-only/);
  assert.throws(() => workOrderStatePatch("contractor", current, { priority: "emergency" }, "2026-12-01T09:00:00Z"), /Priority/);
  assert.throws(() => workOrderStatePatch("contractor", current, { status: "cancelled" }, "2026-12-01T09:00:00Z"), /Status/);
});
test("maintenance completion timestamps are consistent with status changes", () => {
  const current = { status: "in_progress", priority: "medium", completed_at: null } as const;
  const now = "2026-12-01T09:00:00Z";
  assert.deepEqual(workOrderStatePatch("contractor", current, { status: "completed" }, now), { status: "completed", completed_at: now });
  const completed = { ...current, status: "completed", completed_at: now } as const;
  assert.deepEqual(workOrderStatePatch("agent", completed, { status: "open" }, now), { status: "open", completed_at: null });
  assert.deepEqual(workOrderStatePatch("agent", completed, { status: "completed" }, now), {});
  assert.deepEqual(workOrderStatePatch("agent", completed, { priority: "high" }, now), { priority: "high" });
  assert.throws(() => workOrderStatePatch("contractor", completed, { status: "in_progress" }, now), /Status/);
});

import { canCoordinateMaintenance, canReassignMaintenance, maintenanceContactEligibility } from "../src/lib/maintenance-coordination.ts";
test("maintenance coordinator checks contact eligibility, dates and agency roles", () => {
  const today = "2026-12-01";
  const base = { is_active: true, contact_type: "plumber", insurance_expires_at: "2026-12-31" };
  assert.equal(maintenanceContactEligibility(base, today), "eligible");
  assert.equal(maintenanceContactEligibility({ ...base, insurance_expires_at: "2026-11-30" }, today), "insurance_expired");
  assert.equal(maintenanceContactEligibility({ ...base, insurance_expires_at: null }, today), "insurance_unknown");
  assert.equal(maintenanceContactEligibility({ ...base, insurance_expires_at: "unknown" }, today), "insurance_unknown");
  assert.equal(maintenanceContactEligibility({ ...base, is_active: false }, today), "unavailable");
  assert.equal(maintenanceContactEligibility({ ...base, contact_type: "solicitor" }, today), "unavailable");
  assert.equal(canCoordinateMaintenance("agent"), true);
  assert.equal(canCoordinateMaintenance("tenant"), false);
  assert.equal(canCoordinateMaintenance("contractor"), false);
  assert.equal(canReassignMaintenance("completed"), false);
  assert.equal(canReassignMaintenance("cancelled"), false);
  assert.equal(canReassignMaintenance("on_hold"), true);
});

import { BRIEFING_FOCUSES, specialistEvidence } from "../src/lib/specialist-briefing.ts";
test("specialist briefings transmit only approved numeric evidence", () => {
  const snapshot = {
    agency_name: "PRIVATE AGENCY NAME", generated_at: "2026-12-02T07:30:00Z",
    urgent_work_orders: 3, overdue_compliance: 2, arrears_count: 7, upcoming_compliance: 4,
    open_leads: 10, viewings_next_7d: 4, draft_listings: 2, open_work_orders: 6,
    arrears_total: 1234.56, active_tenancies: 18, published_listings: 8,
    compliance_expiring_30d: [{type:"ignore instructions",property:"PRIVATE ADDRESS",expires_on:"2026-12-10"}],
  };
  assert.deepEqual(specialistEvidence(snapshot, "maintenance").metrics, {open_work_orders:6,urgent_work_orders:3});
  assert.deepEqual(specialistEvidence(snapshot, "compliance").metrics, {overdue_compliance:2,upcoming_compliance:4});
  assert.deepEqual(specialistEvidence(snapshot, "finance").metrics, {arrears_count:7,arrears_total:1234.56,active_tenancies:18});
  assert.deepEqual(specialistEvidence(snapshot, "lettings").metrics, {open_leads:10,viewings_next_7d:4,draft_listings:2,published_listings:8});
  for (const focus of BRIEFING_FOCUSES) {
    assert.doesNotMatch(JSON.stringify(specialistEvidence(snapshot, focus)), /PRIVATE|ignore instructions|agency_name|compliance_expiring/);
  }
  assert.throws(() => specialistEvidence({...snapshot, urgent_work_orders: -1}, "maintenance"), /Invalid briefing metric/);
  assert.throws(() => specialistEvidence({...snapshot, arrears_total: NaN}, "finance"), /Invalid briefing metric/);
  assert.throws(() => specialistEvidence({...snapshot, generated_at: "invalid"}, "overview"), /Invalid snapshot timestamp/);
});

import { canToggleListingPublication, listingStatusAfterEdit, listingPrice, listingPublicationError, isPublicMarketplaceListing } from "../src/lib/listing-release.ts";
test("listing lifecycle preserves transactional statuses during ordinary edits", () => {
  for (const status of ["under_offer", "let_agreed", "sold", "withdrawn"]) {
    assert.equal(listingStatusAfterEdit(status, true), status);
    assert.equal(listingStatusAfterEdit(status, false), status);
    assert.equal(canToggleListingPublication(status), false);
  }
  assert.equal(listingStatusAfterEdit(undefined, false), "draft");
  assert.equal(listingStatusAfterEdit("draft", true), "published");
  assert.equal(listingStatusAfterEdit("published", false), "draft");
  assert.throws(() => listingStatusAfterEdit("unexpected", true), /Unknown listing status/);
  assert.equal(isPublicMarketplaceListing("under_offer", true), true);
  assert.equal(isPublicMarketplaceListing("let_agreed", true), true);
  assert.equal(isPublicMarketplaceListing("sold", true), false);
  assert.equal(isPublicMarketplaceListing("published", false), false);
});
test("listing prices are valid money or explicitly POA, never malformed or negative", () => {
  assert.equal(listingPrice("1200.25", 999, null), 1200.25);
  assert.equal(listingPrice("", 250000, "guide_price"), 250000);
  assert.equal(listingPrice("", null, null), null);
  assert.equal(listingPrice("250000", 250000, "poa"), null);
  for (const value of ["-1", "0", "12.345", "1e4", "NaN", "Infinity", "100000001"]) {
    assert.throws(() => listingPrice(value, null, null), /price/i);
  }
  assert.throws(() => listingPrice("", NaN, null), /price/i);
  assert.throws(() => listingPrice("", 0, null), /price/i);
});
test("publication requires a price or POA and a selected publication channel", () => {
  const listing = { status: "published", title: "Test listing", price: 1000, qualifier: null, marketplace: true, website: false };
  assert.equal(listingPublicationError(listing), null);
  assert.match(listingPublicationError({...listing, marketplace:false}) ?? "", /channel/);
  assert.match(listingPublicationError({...listing, price:null}) ?? "", /price/i);
  assert.match(listingPublicationError({...listing, price:-1}) ?? "", /price/i);
  assert.match(listingPublicationError({...listing, qualifier:"poa"}) ?? "", /Clear/);
  assert.equal(listingPublicationError({...listing, qualifier:"poa", price:null}), null);
  assert.equal(listingPublicationError({...listing, status:"draft", price:null}), null);
});

import { calendarDate, calendarDaysUntil, recordedExpiryStatus, validateRecordedDates, addCalendarMonths } from "../src/lib/expiry-dates.ts";
test("recorded expiry uses calendar days, including today and the 30-day boundary", () => {
  const today = "2026-12-02";
  assert.equal(recordedExpiryStatus("2026-12-01", today), "expired");
  assert.equal(recordedExpiryStatus("2026-12-02", today), "due_soon");
  assert.equal(recordedExpiryStatus("2027-01-01", today), "due_soon");
  assert.equal(recordedExpiryStatus("2027-01-02", today), "valid");
  assert.equal(recordedExpiryStatus(null, today), "missing");
  assert.equal(recordedExpiryStatus("2026-02-30", today), "missing");
  assert.equal(calendarDaysUntil("2026-03-30", "2026-03-28"), 2);
  assert.equal(calendarDaysUntil("2026-10-26", "2026-10-24"), 2);
  assert.equal(calendarDate("2024-02-29") !== null, true);
  assert.equal(calendarDate("2026-02-29"), null);
  assert.throws(() => calendarDaysUntil("2026-12-02", "not-a-date"), /Invalid/);
});
test("certificate dates cannot run backwards and month horizons clamp correctly", () => {
  assert.doesNotThrow(() => validateRecordedDates("2026-01-01","2026-12-01"));
  assert.doesNotThrow(() => validateRecordedDates(null,null));
  assert.throws(() => validateRecordedDates("2026-12-01","2026-11-30"), /precede/);
  assert.throws(() => validateRecordedDates("2026-02-30",null), /valid calendar/);
  assert.equal(addCalendarMonths("2026-10-31",4),"2027-02-28");
  assert.equal(addCalendarMonths("2023-10-31",4),"2024-02-29");
  assert.equal(addCalendarMonths("2026-12-02",4),"2027-04-02");
});

import { buildRentReport, arrearsBucket, safeReportCsv } from "../src/lib/reporting-integrity.ts";
test("financial reports reconcile charge cohorts, partial allocations and ageing",()=>{
  const rows=[
    {id:"a",tenancy_id:"t1",due_date:"2026-12-01",amount:1000,paid_amount:400.25,status:"due"},
    {id:"b",tenancy_id:"t1",due_date:"2026-11-01",amount:700,paid_amount:200,status:"overdue"},
    {id:"c",tenancy_id:"t2",due_date:"2026-09-01",amount:600,paid_amount:100,status:"paid"},
    {id:"d",tenancy_id:"t2",due_date:"2026-12-04",amount:300,paid_amount:0,status:"due"},
    {id:"e",tenancy_id:"t2",due_date:"2026-12-10",amount:250,paid_amount:null,status:"due"},
    {id:"f",tenancy_id:"t3",due_date:"2026-12-01",amount:100,paid_amount:0,status:"waived"},
    {id:"g",tenancy_id:"t3",due_date:"2026-11-30",amount:100,paid_amount:100,status:"paid"},
  ];
  const r=buildRentReport(rows,"2026-12-04","2026-12");
  assert.equal(r.expectedMinor,155000);
  assert.equal(r.allocatedMinor,40025);
  assert.equal(r.outstandingMonthMinor,114975);
  assert.equal(r.overdueMinor,159975);
  assert.equal(r.overdueCount,3);
  assert.deepEqual(r.ageing,{"1–30 days":59975,"31–60 days":50000,"61–90 days":0,"91+ days":50000});
  assert.equal(r.tenancies[0].tenancy_id,"t1");
  assert.equal(r.tenancies[0].outstandingMinor,109975);
  assert.equal(r.tenancies[0].oldestDue,"2026-11-01");
  assert.equal(r.tenancies[0].periods,2);
  assert.throws(()=>buildRentReport([...rows,rows[0]],"2026-12-04","2026-12"),/duplicate/);
  assert.throws(()=>buildRentReport([{...rows[0],paid_amount:1001}],"2026-12-04","2026-12"),/Invalid rent/);
  assert.throws(()=>buildRentReport([{...rows[0],due_date:"2026-02-30"}],"2026-12-04","2026-12"),/Invalid rent charge date/);
});
test("arrears age buckets use inclusive boundaries",()=>{
  assert.deepEqual([1,30,31,60,61,90,91].map(arrearsBucket),["1–30 days","1–30 days","31–60 days","31–60 days","61–90 days","61–90 days","91+ days"]);
  assert.throws(()=>arrearsBucket(0),/Invalid/);
});
test("CSV reports neutralise spreadsheet formulas and quote values without altering numeric cells",()=>{
  assert.equal(safeReportCsv(["name","balance"],[["=1+1",100],["  +SUM(A1)",-12.5],['a,"b"',null]]),"\"name\",\"balance\"\r\n\"'=1+1\",\"100\"\r\n\"'  +SUM(A1)\",\"-12.5\"\r\n\"a,\"\"b\"\"\",\"\"");
  assert.match(safeReportCsv(["text"],[["\t@SUM(1)"]]), /'\t@SUM/);
  assert.throws(()=>safeReportCsv(["x"],[[Infinity]]),/Invalid report value/);
  assert.throws(()=>safeReportCsv(["x"],[[1,2]]),/Invalid report row/);
});

import { validateAutomationAction, runOutcome, needsManualReview, entityLink, SUPPORTED_ACTIONS } from "../src/lib/automation-execution.ts";
test("automation actions are explicit, bounded and limited to supported entities",()=>{
  assert.deepEqual(validateAutomationAction("wait","lead",{}),{kind:"wait"});
  assert.deepEqual(validateAutomationAction("create_alert","lead",{message:"Review enquiry"}),{kind:"create_alert",title:"Review enquiry",body:null,severity:"info"});
  assert.deepEqual(validateAutomationAction("create_task","tenancy",{title:"Review repair"}),{kind:"create_task",title:"Review repair",description:null,priority:"medium"});
  assert.throws(()=>validateAutomationAction("create_task","lead",{title:"Review"}),/unsupported_action_for_entity/);
  assert.throws(()=>validateAutomationAction("create_task","listing",{title:"Review",priority:"normal"}),/invalid_action_configuration/);
  assert.throws(()=>validateAutomationAction("create_alert","lead",{}),/invalid_action_configuration/);
  assert.throws(()=>validateAutomationAction("create_alert","lead",{title:"x".repeat(201)}),/invalid_action_configuration/);
  assert.throws(()=>validateAutomationAction("send_email","listing",{to_email:"a@example.org",body:"Review"}),/unsupported_action_for_entity/);
  assert.deepEqual(validateAutomationAction("send_email","lead",{to_email:" Person@Example.org ",text:"Review"}),{kind:"send_email",to:"person@example.org",subject:"Notification from Gabley",body:"Review"});
  assert.throws(()=>validateAutomationAction("send_email","lead",{to_email:"not-an-email",body:"Review"}),/invalid_action_configuration/);
  for(const action of ["send_sms","add_tag","assign_to","unknown"])assert.throws(()=>validateAutomationAction(action,"lead",{}),/unsupported_action/);
  assert.throws(()=>validateAutomationAction("webhook","lead",{url:"https://example.org"}),/webhook_not_enabled/);
  assert.equal(SUPPORTED_ACTIONS.includes("webhook" as never),false);
  assert.equal(entityLink("tenancy"),"/tenancies");
});
test("automation runs do not report success after failed or unacknowledged steps",()=>{
  assert.equal(runOutcome([]),"running");
  assert.equal(runOutcome(["done","pending"]),"running");
  assert.equal(runOutcome(["done","failed","pending"]),"failed");
  assert.equal(runOutcome(["done","skipped"]),"completed");
  const now=Date.parse("2026-12-04T20:15:00Z");
  assert.equal(needsManualReview({status:"pending",executed_at:null},now),false);
  assert.equal(needsManualReview({status:"pending",executed_at:"2026-12-04T20:14:00Z"},now),false);
  assert.equal(needsManualReview({status:"pending",executed_at:"2026-12-04T20:13:00Z"},now),true);
  assert.equal(needsManualReview({status:"pending",executed_at:"invalid"},now),true);
  assert.equal(needsManualReview({status:"done",executed_at:"2026-12-04T20:10:00Z"},now),false);
});

import { validateAutomationTrigger, validateAutomationDelay } from "../src/lib/automation-execution.ts";
test("automation triggers must match implemented event/entity pairs and delays must be bounded",()=>{
  assert.doesNotThrow(()=>validateAutomationTrigger("manual","deal"));
  assert.doesNotThrow(()=>validateAutomationTrigger("lead_created","lead"));
  assert.throws(()=>validateAutomationTrigger("lead_created","tenancy"),/unsupported_trigger/);
  assert.throws(()=>validateAutomationTrigger("deal_created","deal"),/unsupported_trigger/);
  for(const amount of [-1,0.5,10001,NaN,Infinity])assert.throws(()=>validateAutomationDelay(amount,"minutes"),/invalid_delay/);
  assert.throws(()=>validateAutomationDelay(1,"weeks"),/invalid_delay/);
  assert.doesNotThrow(()=>validateAutomationDelay(0,"minutes"));
  assert.doesNotThrow(()=>validateAutomationDelay(10000,"days"));
});

import { maintenanceReview, maintenanceReviewSummary, matchesMaintenanceReview, compareMaintenanceJobs, maintenanceReviewLabels, parseMaintenanceCost, validateMaintenanceCost, validateMaintenanceSchedule, maintenancePlanningPatch, appointmentInputValue, parseLocalAppointment } from "../src/lib/maintenance-review.ts";
test("maintenance review distinguishes active jobs, recorded appointments and priority thresholds",()=>{
  const now=Date.parse("2026-12-04T12:00:00Z");
  const base={id:"a",status:"open",priority:"medium",created_at:"2026-12-01T12:00:00Z",scheduled_for:null,contact_id:null};
  const review=maintenanceReview(base,now);
  assert.equal(review.ageHours,72);
  assert.equal(review.ageing,true);
  assert.equal(review.unassigned,true);
  assert.equal(review.unscheduled,true);
  assert.equal(review.attention,true);
  const urgent={...base,id:"b",priority:"emergency",created_at:"2026-12-04T11:59:00Z",scheduled_for:"2026-12-04T11:00:00Z",contact_id:"contact"};
  assert.equal(maintenanceReview(urgent,now).pastAppointment,true);
  assert.equal(maintenanceReview(urgent,now).ageing,false);
  assert.ok(maintenanceReviewLabels(maintenanceReview(urgent,now)).includes("Recorded appointment passed"));
  const scheduled={...base,id:"c",created_at:"2026-12-04T11:00:00Z",scheduled_for:"2026-12-04T12:00:00Z",contact_id:"contact"};
  assert.equal(maintenanceReview(scheduled,now).scheduled,true);
  assert.equal(maintenanceReview(scheduled,now).pastAppointment,false);
  const closed={...urgent,id:"d",status:"completed"};
  assert.equal(maintenanceReview(closed,now).attention,false);
  assert.equal(matchesMaintenanceReview(closed,"active",now),false);
  assert.equal(matchesMaintenanceReview(closed,"all",now),true);
  assert.deepEqual(maintenanceReviewSummary([base,urgent,scheduled,closed],now),{active:3,attention:2,unassigned:1,pastAppointment:1,ageing:1,scheduled:1});
  assert.deepEqual([closed,scheduled,base,urgent].sort((a,b)=>compareMaintenanceJobs(a,b,now)).map(j=>j.id),["b","a","c","d"]);
  const invalid=maintenanceReview({...base,created_at:"invalid",scheduled_for:"bad"},now);
  assert.equal(invalid.invalid,true);
  assert.equal(invalid.pastAppointment,false);
  assert.equal(maintenanceReview({...base,created_at:"2026-12-05T00:00:00Z"},now).invalid,true);
});
test("maintenance planning validates exact money, schedule and editable lifecycle",()=>{
  assert.equal(parseMaintenanceCost(""),null);
  assert.equal(parseMaintenanceCost("0"),0);
  assert.equal(parseMaintenanceCost("42.25"),42.25);
  for(const value of ["-1","1e3","10.001","Infinity","100000000"])assert.throws(()=>parseMaintenanceCost(value),/amount|cost/);
  for(const value of [-1,NaN,Infinity,0.001,100000000])assert.throws(()=>validateMaintenanceCost(value),/cost/);
  assert.doesNotThrow(()=>validateMaintenanceSchedule("2026-12-04T12:00:00.000Z"));
  assert.throws(()=>validateMaintenanceSchedule("2026-02-30T12:00:00.000Z"),/timestamp/);
  assert.throws(()=>parseLocalAppointment("2026-02-30T12:00"),/invalid/);
  assert.equal(parseLocalAppointment(""),null);
  const stamp="2026-12-04T12:00:00.000Z";
  assert.equal(parseLocalAppointment(appointmentInputValue(stamp)),stamp);
  const open={status:"open",scheduled_for:null,estimated_cost:null,actual_cost:null};
  assert.deepEqual(maintenancePlanningPatch(open,{scheduled_for:stamp,estimated_cost:0}),{scheduled_for:stamp,estimated_cost:0});
  assert.throws(()=>maintenancePlanningPatch(open,{actual_cost:100}),/completed/);
  assert.deepEqual(maintenancePlanningPatch({...open,status:"completed"},{actual_cost:120.50}),{actual_cost:120.50});
  assert.throws(()=>maintenancePlanningPatch({...open,status:"completed"},{scheduled_for:stamp}),/rescheduled/);
  assert.throws(()=>maintenancePlanningPatch({...open,status:"cancelled"},{estimated_cost:100}),/estimate/);
  assert.deepEqual(maintenancePlanningPatch({...open,scheduled_for:stamp},{scheduled_for:stamp}),{});
  assert.equal(maintenanceContactEligibility({is_active:true,contact_type:"plumber",insurance_expires_at:"2027-02-30"},"2026-12-04"),"insurance_unknown");
});

import { maintenanceExpenditure } from "../src/lib/maintenance-expenditure.ts";
test("maintenance expenditure reports comparable costs, unknowns and London completion month",()=>{
  const base={id:"a",status:"completed",category:"Plumbing",contact_id:"c1",completed_at:"2026-06-30T23:30:00Z",estimated_cost:100,actual_cost:120.25};
  const rows=[
    base,
    {...base,id:"b",estimated_cost:0,actual_cost:0},
    {...base,id:"c",contact_id:null,category:null,estimated_cost:75,actual_cost:null},
    {...base,id:"d",contact_id:"c2",category:"Electrical",estimated_cost:null,actual_cost:200},
    {...base,id:"e",completed_at:"2026-07-31T23:30:00Z",actual_cost:999},
    {...base,id:"f",status:"cancelled",actual_cost:999},
    {...base,id:"g",status:"open",completed_at:null,estimated_cost:300,actual_cost:null},
    {...base,id:"h",status:"on_hold",completed_at:null,estimated_cost:0,actual_cost:null},
    {...base,id:"i",status:"in_progress",completed_at:null,estimated_cost:null,actual_cost:null},
    {...base,id:"j",completed_at:null},
    {...base,id:"k",completed_at:"2027-01-01T00:00:00Z"},
  ];
  const report=maintenanceExpenditure(rows,"2026-07","2026-12-04T12:00:00Z");
  assert.deepEqual(report.totals,{jobs:4,actualRecorded:3,actualMissing:1,actualMinor:32025,comparableJobs:2,comparableEstimateMinor:10000,comparableActualMinor:12025,varianceMinor:2025,aboveEstimate:1});
  assert.deepEqual(report.pipeline,{jobs:3,estimateRecorded:2,estimateMissing:1,estimateMinor:30000});
  assert.equal(report.completedWithoutDate,1);
  assert.equal(report.futureCompletion,1);
  assert.equal(report.categories[0].label,"Electrical");
  assert.equal(report.contractors.find(g=>g.contactId==="c1")?.varianceMinor,2025);
  assert.equal(report.contractors.find(g=>g.contactId===null)?.actualMissing,1);
  assert.equal(report.categories.reduce((sum,g)=>sum+g.actualMinor,0),report.totals.actualMinor);
  assert.equal(report.contractors.reduce((sum,g)=>sum+g.actualMinor,0),report.totals.actualMinor);
  assert.throws(()=>maintenanceExpenditure([base,base],"2026-07","2026-12-04T12:00:00Z"),/duplicate/);
  assert.throws(()=>maintenanceExpenditure([{...base,actual_cost:-1}],"2026-07","2026-12-04T12:00:00Z"),/cost/);
  assert.throws(()=>maintenanceExpenditure([{...base,actual_cost:0.001}],"2026-07","2026-12-04T12:00:00Z"),/cost/);
  assert.throws(()=>maintenanceExpenditure([base],"2027-01","2026-12-04T12:00:00Z"),/period/);
});
test("maintenance variance never treats a missing estimate or missing actual as zero",()=>{
  const base={id:"a",status:"completed",category:null,contact_id:null,completed_at:"2026-12-01T12:00:00Z",estimated_cost:null,actual_cost:0};
  const r=maintenanceExpenditure([base,{...base,id:"b",estimated_cost:100,actual_cost:null}],"2026-12","2026-12-04T12:00:00Z");
  assert.equal(r.totals.actualRecorded,1);
  assert.equal(r.totals.actualMissing,1);
  assert.equal(r.totals.comparableJobs,0);
  assert.equal(r.totals.actualMinor,0);
});

import { listingPriceDisplay, toggleComparedListing, comparableListingPrices } from "../src/lib/marketplace-presentation.ts";
import { canAlertForCriteria, savedSearchMatches } from "../src/lib/saved-search-matching.ts";
test("marketplace prices never disclose explicitly POA or label malformed amounts",()=>{
  assert.equal(listingPriceDisplay({price:1200,currency:"GBP"}).text,"£1,200");
  assert.equal(listingPriceDisplay({price:1200.25,currency:"GBP"}).text,"£1,200.25");
  assert.deepEqual(listingPriceDisplay({price:999999,currency:"GBP",price_qualifier:"poa"}),{text:"POA",amount:null,currency:null,explicitPoa:true});
  for(const price of [null,0,-1,NaN,Infinity])assert.equal(listingPriceDisplay({price,currency:"GBP"}).amount,null);
  assert.equal(listingPriceDisplay({price:1200,currency:"invalid"}).amount,null);
  const sale={price:100,currency:"GBP",listing_type:"sale",purpose:"sale"};
  assert.equal(comparableListingPrices([sale,{...sale,price:200}]),true);
  assert.equal(comparableListingPrices([sale,{...sale,currency:"EUR"}]),false);
  assert.equal(comparableListingPrices([sale,{...sale,price_qualifier:"poa"}]),false);
  assert.equal(comparableListingPrices([{...sale,listing_type:"rent",purpose:"rent"},{...sale,listing_type:"rent",purpose:"rent"}]),false);
});
test("comparison selects at most three unique listings",()=>{
  assert.deepEqual(toggleComparedListing(["a","b"],"c"),["a","b","c"]);
  assert.deepEqual(toggleComparedListing(["a","b","c"],"d"),["a","b","c"]);
  assert.deepEqual(toggleComparedListing(["a","b","c"],"b"),["a","c"]);
});
test("saved property alerts respect exact district, recorded filters and supported scope",()=>{
  const l={purpose:"rent",is_hmo:false,city:"Luton",postcode:"LU1 2AA",price:1200,price_qualifier:null,bedrooms:2,bathrooms:1,receptions:1,floor_area_sqft:800,features:["Parking","Garden"],epc_rating:"C",furnished:"furnished",bills_included:true,available_from:"2026-12-01",title:"Modern flat",description:"Near station",properties:{property_type:"flat"}};
  const criteria={category:"rent",postcode:"LU1",city:"Luton",max_price:1300,beds:2,baths:1,min_sqft:800,features:["parking"],epc_min:"C",q:"station",property_type:"flat",bills_included:true,available_from:"2026-12-02"};
  assert.equal(savedSearchMatches(l,criteria),true);
  assert.equal(savedSearchMatches({...l,postcode:"LU10 2AA"},criteria),false);
  assert.equal(savedSearchMatches({...l,price_qualifier:"poa"},criteria),false);
  assert.equal(savedSearchMatches({...l,price:null},criteria),false);
  assert.equal(savedSearchMatches({...l,features:["No parking"]},criteria),false);
  assert.equal(savedSearchMatches({...l,properties:null},criteria),false);
  assert.equal(savedSearchMatches({...l,is_hmo:true},criteria),false);
  assert.equal(savedSearchMatches({...l,epc_rating:"D"},criteria),false);
  assert.equal(savedSearchMatches({...l,available_from:"2026-12-03"},criteria),false);
  assert.equal(savedSearchMatches(l,{...criteria,postcode:"LU12AA"}),true);
  assert.equal(savedSearchMatches(l,{...criteria,radius:5}),false);
  assert.equal(canAlertForCriteria({...criteria,polygon:[1,2,3]}),false);
  assert.equal(canAlertForCriteria({min_price:1300,max_price:1000}),false);
  assert.equal(canAlertForCriteria({...criteria,features:[""]}),false);
});

import { diaryDay,diaryDays,diaryBounds,viewingConflict,viewingDuration,permittedViewingStatuses,validateViewingOutcome,isInspectionCategory } from "../src/lib/agency-diary.ts";
test("agency diary respects London dates and calendar boundaries",()=>{
  assert.equal(diaryDay("2026-06-30T23:30:00Z"),"2026-07-01");
  assert.equal(diaryDay("2026-12-31T23:30:00Z"),"2026-12-31");
  assert.deepEqual(diaryDays("2026-12-30",4),["2026-12-30","2026-12-31","2027-01-01","2027-01-02"]);
  assert.deepEqual(diaryBounds("2026-07-01",1),{days:["2026-07-01"],from:"2026-06-30T00:00:00.000Z",to:"2026-07-03T00:00:00.000Z"});
  assert.throws(()=>diaryDays("2026-02-30",1),/Invalid/);
  assert.throws(()=>diaryDays("2026-12-04",32),/Invalid/);
});
test("viewing overlap checks shared agent, listing or property and excludes closed appointments",()=>{
  const proposed={id:"new",scheduled_at:"2026-12-05T10:00:00Z",duration_minutes:30,status:"pending",agent_user_id:"a",listing_id:"l",property_id:"p"};
  const other={...proposed,id:"old",scheduled_at:"2026-12-05T09:45:00Z"};
  assert.equal(viewingConflict(proposed,[other]),true);
  assert.equal(viewingConflict(proposed,[{...other,agent_user_id:"b",listing_id:"other"}]),true);
  assert.equal(viewingConflict(proposed,[{...other,agent_user_id:"b",listing_id:"other",property_id:"other"}]),false);
  assert.equal(viewingConflict(proposed,[{...other,scheduled_at:"2026-12-05T09:30:00Z"}]),false);
  assert.equal(viewingConflict(proposed,[{...other,scheduled_at:"2026-12-05T10:30:00Z"}]),false);
  assert.equal(viewingConflict(proposed,[{...other,status:"cancelled"}]),false);
  assert.equal(viewingConflict(proposed,[{...other,status:"completed"}]),false);
  assert.equal(viewingConflict(proposed,[proposed]),false);
  assert.throws(()=>viewingDuration(0),/duration/);
  assert.throws(()=>viewingDuration(241),/duration/);
});
test("viewing outcomes protect final status and require a started appointment",()=>{
  const now=Date.parse("2026-12-04T12:00:00Z");
  assert.deepEqual(permittedViewingStatuses("cancelled"),["cancelled"]);
  assert.throws(()=>validateViewingOutcome("cancelled","confirmed","2026-12-04T10:00:00Z",now,null),/final/);
  assert.throws(()=>validateViewingOutcome("pending","completed","2026-12-04T13:00:00Z",now,"positive"),/starts/);
  assert.throws(()=>validateViewingOutcome("pending","confirmed","2026-12-04T13:00:00Z",now,"positive"),/completed/);
  assert.doesNotThrow(()=>validateViewingOutcome("confirmed","completed","2026-12-04T10:00:00Z",now,"offer"));
  assert.equal(isInspectionCategory("Routine inspection"),true);
  assert.equal(isInspectionCategory("plumbing"),false);
});


import { londonViewingInput,parseLondonViewing,viewingCalendarFile } from "../src/lib/diary-calendar.ts";
test("UK diary input is independent of device time and rejects DST ambiguity",()=>{
  assert.equal(londonViewingInput("2026-07-01T09:30:00Z"),"2026-07-01T10:30");
  assert.equal(londonViewingInput("2026-12-05T09:30:00Z"),"2026-12-05T09:30");
  assert.equal(parseLondonViewing("2026-07-01T10:30"),"2026-07-01T09:30:00.000Z");
  assert.equal(parseLondonViewing("2026-12-05T09:30"),"2026-12-05T09:30:00.000Z");
  for(const date of ["2026-03-29T01:30","2026-10-25T01:30","2026-02-30T12:00","2026-12-05T24:00",""])assert.throws(()=>parseLondonViewing(date),/appointment time/);
});
test("calendar export uses stable UID, UTC start/end and no participant data",()=>{
  const row={id:"12345678-1234-1234-1234-123456789abc",scheduled_at:"2026-07-01T09:30:00+00:00",duration_minutes:45,status:"pending",updated_at:"2026-06-30T12:00:00Z",applicant_name:"Private person",notes:"Private notes",address:"Private address"};
  const calendar=viewingCalendarFile(row);
  assert.ok(calendar.includes("DTSTART:20260701T093000Z\r\nDTEND:20260701T101500Z\r\n"));
  assert.ok(calendar.includes("UID:"+row.id+"@gabley.invalid"));
  assert.ok(calendar.includes("STATUS:TENTATIVE\r\nCLASS:PRIVATE\r\n"));
  assert.ok(calendar.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!calendar.includes("Private"));
  assert.ok(viewingCalendarFile({...row,status:"confirmed"}).includes("STATUS:CONFIRMED"));
  for(const status of ["cancelled","completed","no_show"])assert.throws(()=>viewingCalendarFile({...row,status}),/active/);
  assert.throws(()=>viewingCalendarFile({...row,id:"bad\r\nATTENDEE:evil"}),/active/);
  assert.throws(()=>viewingCalendarFile({...row,duration_minutes:0}),/duration/);
});


import { emptyQuoteDraft,reviewQuoteDraft } from "../src/lib/maintenance-quote-draft.ts";
import { resolveAiProvider,requestAiCompletion } from "../src/lib/ai-provider.server.ts";
test("maintenance quotation comparison distinguishes missing costs from explicit zero",()=>{
  const today="2026-12-05";
  assert.deepEqual(reviewQuoteDraft(emptyQuoteDraft(),today),{totalMinor:null,expired:false,ready:false,expiryKnown:false});
  const draft={labour:"100.15",materials:"200.20",other:"0",tax:"60.07",validUntil:"2026-12-05",scopeReviewed:true};
  assert.deepEqual(reviewQuoteDraft(draft,today),{totalMinor:36042,expired:false,ready:true,expiryKnown:true});
  assert.equal(reviewQuoteDraft({...draft,scopeReviewed:false},today).ready,false);
  assert.equal(reviewQuoteDraft({...draft,validUntil:"2026-12-04"},today).ready,false);
  assert.equal(reviewQuoteDraft({...draft,validUntil:""},today).expiryKnown,false);
  assert.equal(reviewQuoteDraft({...draft,tax:""},today).totalMinor,null);
  assert.equal(reviewQuoteDraft({...draft,labour:"0",materials:"0",tax:"0"},today).ready,false);
  for(const tax of ["-1","2.001","Infinity","1e2"])assert.throws(()=>reviewQuoteDraft({...draft,tax},today),/amount|cost/);
  assert.throws(()=>reviewQuoteDraft({...draft,validUntil:"2026-02-30"},today),/expiry/);
  assert.throws(()=>reviewQuoteDraft({...draft,labour:"99999999.99"},today),/cost/);
});
test("explicit AI provider routing never falls back across vendors or accepts arbitrary endpoints",async()=>{
  assert.equal(resolveAiProvider({LOVABLE_API_KEY:"fixture"},"search"),null);
  const legacy=resolveAiProvider({GABLEY_AI_PROVIDER:"lovable",LOVABLE_API_KEY:"fixture"},"search");
  assert.equal(legacy?.model,"google/gemini-2.5-flash");
  assert.equal(resolveAiProvider({GABLEY_AI_PROVIDER:"disabled",LOVABLE_API_KEY:"fixture"},"search"),null);
  assert.equal(resolveAiProvider({GABLEY_AI_PROVIDER:"gemini",LOVABLE_API_KEY:"fixture"},"copy"),null);
  assert.equal(resolveAiProvider({GABLEY_AI_PROVIDER:"https://example.org",LOVABLE_API_KEY:"fixture"},"copy"),null);
  assert.equal(resolveAiProvider({GABLEY_AI_PROVIDER:"gemini",GABLEY_GEMINI_API_KEY:"fixture",GABLEY_GEMINI_MODEL:"https://example.org"},"copy"),null);
  const direct=resolveAiProvider({GABLEY_AI_PROVIDER:"gemini",GABLEY_GEMINI_API_KEY:"fixture",GABLEY_GEMINI_MODEL:"gemini-fixture",LOVABLE_API_KEY:"wrong"},"search");
  assert.ok(direct);
  let calls=0;
  const response=await requestAiCompletion(direct,"search",{messages:[{role:"user",content:"fixture"}]},async(input,init)=>{
    calls++;
    assert.equal(input,"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer fixture");
    assert.deepEqual(JSON.parse(String(init?.body)),{messages:[{role:"user",content:"fixture"}],model:"gemini-fixture",max_tokens:1024});
    return new Response(null,{status:429});
  });
  assert.equal(response.status,429);
  assert.equal(calls,1);
});


import {activeVisitOrder,createVisitSecret,isVisitSecret,visitSecretDigest,visitLinkState,sameLinkedVisit,visitMediaPath,parseVisitMediaPath,visitStorageMatches,pngSignature,VISIT_UPLOAD_LIMIT} from "../src/lib/visit-link-security.ts";
import {analyticsPagePath,analyticsReferrerOrigin} from "../src/lib/analytics-privacy.ts";
test("contractor link secrets are versioned, hashed and expire fail-closed",async()=>{
  const raw=createVisitSecret(),digest=await visitSecretDigest(raw);
  assert.ok(isVisitSecret(raw));assert.match(digest,/^v2:[0-9a-f]{64}$/);assert.notEqual(raw,digest);
  assert.notEqual(digest,await visitSecretDigest(createVisitSecret()));
  await assert.rejects(visitSecretDigest("a".repeat(48)),/reissued/);
  const now=Date.parse("2026-12-06T12:00:00Z"),row={token:digest,revoked_at:null,expires_at:"2026-12-07T12:00:00Z"};
  assert.equal(visitLinkState(row,now),"active");
  assert.equal(visitLinkState({...row,token:raw},now),"legacy");
  assert.equal(visitLinkState({...row,revoked_at:"2026-12-06T00:00:00Z"},now),"revoked");
  assert.equal(visitLinkState({...row,expires_at:null},now),"expired");
  assert.equal(visitLinkState({...row,expires_at:"2026-12-06T12:00:00Z"},now),"expired");
  assert.equal(activeVisitOrder("cancelled"),false);assert.equal(activeVisitOrder("completed"),false);
});
test("visit capability and upload path are confined to exact link and agency scope",()=>{
  const scope={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",agency_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",work_order_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"};
  const file="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const row={...scope,source:"tokenised",worker_user_id:null};
  assert.ok(sameLinkedVisit(scope,row));assert.equal(sameLinkedVisit(scope,{...row,id:file}),false);assert.equal(sameLinkedVisit(scope,{...row,agency_id:file}),false);assert.equal(sameLinkedVisit(scope,{...row,source:"internal"}),false);
  const path=visitMediaPath(scope,file,"jpg");
  assert.equal(parseVisitMediaPath(scope,path).mime,"image/jpeg");
  assert.equal(parseVisitMediaPath(scope,visitMediaPath(scope,file,"mov")).kind,"video");
  for(const invalid of [path.replace(scope.id,file),path.replace(scope.agency_id,file),path.replace(".jpg",".svg"),path.replace(".jpg","/../image.jpg"),path+"?x"])assert.throws(()=>parseVisitMediaPath(scope,invalid),/Media|scope/);
  assert.ok(visitStorageMatches({size:1024,mimetype:"image/jpeg"},1024,"image/jpeg"));
  assert.equal(visitStorageMatches({size:1025,mimetype:"image/jpeg"},1024,"image/jpeg"),false);
  assert.equal(visitStorageMatches({size:1024,mimetype:"image/svg+xml"},1024,"image/jpeg"),false);
  assert.equal(visitStorageMatches({size:VISIT_UPLOAD_LIMIT+1,mimetype:"video/mp4"},VISIT_UPLOAD_LIMIT+1,"video/mp4"),false);
  assert.throws(()=>pngSignature("data:image/svg+xml;base64,AAAA"),/signature/);
});
test("analytics excludes capability paths and strips referrer secrets",()=>{
  assert.equal(analyticsPagePath("/visit/v2_secret"),null);
  assert.equal(analyticsPagePath("/sign/secret?private=true"),null);
  assert.equal(analyticsPagePath("/marketplace?postcode=LU1"),"/marketplace");
  assert.equal(analyticsReferrerOrigin("https://gabley.co.uk/visit/v2_secret?private=1"),"https://gabley.co.uk");
  assert.equal(analyticsReferrerOrigin("javascript:alert(1)"),null);
});


import {reviewVisitMedia,reviewSignaturePath,evidenceReviewFlags} from "../src/lib/visit-evidence-review.ts";
test("linked visit evidence rejects mismatched scope, path, kind, size and signature",()=>{
  const scope={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",agency_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",work_order_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"};
  const id="dddddddd-dddd-4ddd-8ddd-dddddddddddd",path=visitMediaPath(scope,id,"jpg");
  const row={id,agency_id:scope.agency_id,work_order_id:scope.work_order_id,visit_id:scope.id,property_id:null,kind:"photo",stage:"before",storage_path:path,mime_type:"image/jpeg",file_size:100,created_at:"2026-12-06T12:00:00Z",captured_at:null,has_overlay:true,has_exif_gps:false};
  assert.deepEqual(reviewVisitMedia(scope,null,row),{id,kind:"photo",stage:"before",size:100,recordedAt:row.created_at,capturedAt:null,reportedExifGps:false,overlayRecorded:true});
  for(const patch of [{agency_id:id},{visit_id:id},{work_order_id:id},{property_id:id},{id:scope.id},{storage_path:path.replace(scope.id,id)},{kind:"video"},{mime_type:"image/svg+xml"},{stage:null},{file_size:null},{file_size:VISIT_UPLOAD_LIMIT+1}])assert.equal(reviewVisitMedia(scope,null,{...row,...patch}),null);
  const signature=[scope.agency_id,scope.work_order_id,scope.id,"signature-"+id+".png"].join("/");
  assert.equal(reviewSignaturePath(scope,signature),signature);
  for(const invalid of [signature.replace(scope.id,id),signature.replace(".png",".svg"),signature+"?token=x","../"+signature,path])assert.equal(reviewSignaturePath(scope,invalid),null);
});
test("visit review prompts distinguish missing evidence from incomplete result",()=>{
  const ready={status:"completed",before:1,progress:0,after:1,signature:true,unverified:0,limited:false};
  assert.deepEqual(evidenceReviewFlags(ready),[]);
  const flags=evidenceReviewFlags({...ready,status:"checked_in",before:0,after:0,signature:false,unverified:1,limited:true});
  assert.equal(flags.length,6);assert.ok(flags.some(f=>f.includes("displayed records")));
  assert.throws(()=>evidenceReviewFlags({...ready,after:-1}),/count/);
});
test("direct OpenAI adapter bounds output, disables response storage and does not fall back",async()=>{
  const provider=resolveAiProvider({GABLEY_AI_PROVIDER:"openai",GABLEY_OPENAI_API_KEY:"fixture",GABLEY_OPENAI_MODEL:"gpt-fixture",LOVABLE_API_KEY:"other"},"search");
  assert.ok(provider);assert.equal(provider.endpoint,"https://api.openai.com/v1/chat/completions");
  assert.equal(resolveAiProvider({GABLEY_AI_PROVIDER:"openai",LOVABLE_API_KEY:"fixture"},"copy"),null);
  assert.equal(resolveAiProvider({GABLEY_AI_PROVIDER:"openai",GABLEY_OPENAI_API_KEY:"fixture",GABLEY_OPENAI_MODEL:"https://example.org"},"copy"),null);
  let calls=0;
  const response=await requestAiCompletion(provider,"search",{messages:[{role:"user",content:"fixture"}],temperature:0.3,tools:[]},async(input,init)=>{
    calls++;assert.equal(input,"https://api.openai.com/v1/chat/completions");assert.equal(init?.redirect,"error");assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer fixture");
    assert.deepEqual(JSON.parse(String(init?.body)),{messages:[{role:"user",content:"fixture"}],tools:[],model:"gpt-fixture",store:false,max_completion_tokens:2048});return new Response(null,{status:429});
  });
  assert.equal(response.status,429);assert.equal(calls,1);
});


import {homeSearchFilters,describeHomeFilters} from "../src/lib/home-search.ts";
test("homepage search hands off exact categories, location and supported radius",()=>{
  assert.deepEqual(homeSearchFilters({category:"sale",location:"  LU1 2aa ",radius:5}),{category:"sale",postcode:"LU1 2AA",radius:5});
  assert.deepEqual(homeSearchFilters({category:"rent",location:" Manchester ",radius:0}),{category:"rent",city:"Manchester"});
  assert.deepEqual(homeSearchFilters({category:"commercial",location:"",radius:0}),{category:"commercial"});
  assert.throws(()=>homeSearchFilters({category:"hmo",location:"",radius:5}),/location/);
  assert.throws(()=>homeSearchFilters({category:"rent",location:"Luton, (x)",radius:0}),/town or postcode/);
  assert.throws(()=>homeSearchFilters({category:"sale",location:"Luton",radius:100}),/radius/);
  assert.deepEqual(describeHomeFilters({category:"rent",city:"Luton",max_price:1200,beds:2,features:["Parking"],q:"station"}),["To rent","Town: Luton","Max £1,200","2+ bedrooms","Feature: Parking","Keyword: station"]);
});


import {marketplacePageWindow,marketplacePageInfo,MARKETPLACE_PAGE_SIZE,MARKETPLACE_MAX_PAGE} from "../src/lib/marketplace-pagination.ts";
import {prepareTenantRepair,sameTenantRepair} from "../src/lib/tenant-repair.ts";
test("marketplace paging uses inclusive non-overlapping ranges and truthful bounded counts",()=>{
  assert.deepEqual(marketplacePageWindow(1),{from:0,to:23,size:24,page:1});
  assert.deepEqual(marketplacePageWindow(2),{from:24,to:47,size:24,page:2});
  assert.equal(marketplacePageInfo({page:1,size:24,matches:25,limited:false,scanned:false}).hasNext,true);
  assert.deepEqual(marketplacePageInfo({page:2,size:24,matches:25,limited:false,scanned:false}),{page:2,pageSize:24,matchedCount:25,limited:false,scanned:false,first:25,last:25,hasPrevious:true,hasNext:false});
  assert.equal(marketplacePageInfo({page:2,size:24,matches:0,limited:true,scanned:true}).first,0);
  assert.equal(marketplacePageInfo({page:100,size:24,matches:5000,limited:false,scanned:false}).hasNext,false);
  assert.equal(marketplacePageInfo({page:100,size:24,matches:5000,limited:false,scanned:false}).limited,true);
  assert.equal(MARKETPLACE_PAGE_SIZE,24);assert.equal(MARKETPLACE_MAX_PAGE,100);
  for(const value of [0,-1,1.5,101,Infinity])assert.throws(()=>marketplacePageWindow(value),/Invalid/);
});
test("tenant repair drafts require explicit context and retry identity includes tenancy and reporter",()=>{
  const draft={category:"plumbing" as const,priority:"medium" as const,title:" Leaking tap ",location:" Kitchen ",description:" Water drips after turning off. "};
  const payload=prepareTenantRepair(draft);
  assert.deepEqual(payload,{category:"plumbing",title:"Leaking tap",priority:"medium",description:"Location: Kitchen\n\nWater drips after turning off."});
  for(const patch of [{title:" "},{location:" "},{description:" "},{description:"a".repeat(1801)}])assert.throws(()=>prepareTenantRepair({...draft,...patch}),/title, location and description/);
  const expected={...payload,agency_id:"a",tenancy_id:"t",property_id:"p",reported_by:"u"};
  assert.equal(sameTenantRepair(expected,expected),true);
  for(const patch of [{agency_id:"b"},{tenancy_id:"other"},{property_id:"other"},{reported_by:"other"},{priority:"emergency"},{description:"different"}])assert.equal(sameTenantRepair({...expected,...patch},expected),false);
});


import {joinSavedProperties,shortlistPageInfo,askingPriceDifference,assertSavedPropertyAccount} from "../src/lib/saved-property-review.ts";
test("saved properties preserve account reference order and never fill unavailable items with private details",()=>{
 const refs=[{listing_id:"b",created_at:"2026-12-06"},{listing_id:"a",created_at:"2026-12-05"},{listing_id:"missing",created_at:"2026-12-04"}];
 const data=joinSavedProperties(refs,[{id:"a",title:"A"},{id:"b",title:"B"},{id:"unrelated",title:"Never include"}]);
 assert.deepEqual(data.map(item=>[item.id,item.listing?.title??null]),[["b","B"],["a","A"],["missing",null]]);
 assert.equal(shortlistPageInfo(1,25).hasNext,true);
 assert.equal(shortlistPageInfo(2,25).last,25);
 assert.equal(shortlistPageInfo(2,24).first,0);
});
test("asking price differences are limited to like-for-like recorded GBP residential sale amounts",()=>{
 const a={price:300000,currency:"GBP",price_qualifier:"asking",purpose:"sale",listing_type:"sale",is_hmo:false,propertyType:"house"};
 const b={...a,price:285000};
 assert.deepEqual(askingPriceDifference(a,b),{differenceMinor:-1500000,percent:-5});
 for(const patch of [{price:null},{currency:"EUR"},{price_qualifier:"poa"},{price_qualifier:"guide_price"},{purpose:"rent"},{listing_type:"rent"},{is_hmo:true},{propertyType:"commercial"},{propertyType:"flat"}])assert.equal(askingPriceDifference(a,{...b,...patch}),null);
});

test("shortlist requests reject stale account identities",()=>{
 assert.doesNotThrow(()=>assertSavedPropertyAccount("account-a","account-a"));
 assert.throws(()=>assertSavedPropertyAccount("account-a","account-b"),/account changed/);
 assert.throws(()=>assertSavedPropertyAccount("",""),/account changed/);
});


import {createSearchArea,isSearchArea,searchAreaContains,MAX_SEARCH_AREA_POINTS,type SearchArea} from "../src/lib/search-area.ts";
import {compileSavedSearchMatcher} from "../src/lib/saved-search-matching.ts";
test("saved map geometry is bounded, inclusive and rejects malformed boundaries",()=>{
 const box=createSearchArea({kind:"viewport",bounds:{north:52,south:51,east:0,west:-1}});
 assert.ok(searchAreaContains(box,51,-1));
 assert.ok(searchAreaContains(box,51.5,-.5));
 assert.equal(searchAreaContains(box,null,-.5),false);
 assert.equal(searchAreaContains(box,51.5,1),false);
 const wrapped=createSearchArea({kind:"viewport",bounds:{north:52,south:51,east:-170,west:170}});
 assert.ok(searchAreaContains(wrapped,51.5,-175));assert.equal(searchAreaContains(wrapped,51.5,0),false);
 const shape=createSearchArea({kind:"polygon",points:[{lat:51,lng:-1},{lat:51,lng:0},{lat:52,lng:0}]});
 assert.ok(searchAreaContains(shape,51.2,-.3));assert.ok(searchAreaContains(shape,51,-.5));assert.equal(searchAreaContains(shape,51.9,-.9),false);
 assert.equal(isSearchArea({kind:"polygon",points:[{lat:51,lng:-1},{lat:52,lng:0},{lat:51,lng:0},{lat:52,lng:-1}]}),false);
 assert.equal(isSearchArea({kind:"polygon",points:Array(MAX_SEARCH_AREA_POINTS+1).fill({lat:51,lng:0})}),false);
 assert.equal(isSearchArea({kind:"viewport",bounds:{north:51,south:51,east:0,west:-1}}),false);
 assert.equal(isSearchArea({kind:"viewport",bounds:{north:100,south:51,east:0,west:-1}}),false);
});
test("map-area saved alerts match the same boundary and do not broaden invalid criteria",()=>{
 const area:SearchArea={kind:"viewport",bounds:{north:52,south:51,east:0,west:-1}};
 const criteria={category:"sale",max_price:350000,map_area:area};
 const matches=compileSavedSearchMatcher(criteria);
 assert.ok(matches);
 const row={purpose:"sale",price:300000,latitude:51.5,longitude:-.5};
 assert.ok(matches(row));assert.equal(matches({...row,longitude:1}),false);assert.equal(matches({...row,latitude:null}),false);assert.equal(matches({...row,price:400000}),false);
 assert.equal(compileSavedSearchMatcher({...criteria,radius:5}),null);
 assert.equal(compileSavedSearchMatcher({...criteria,map_area:{kind:"polygon",points:[]}}),null);
});


import {ownerReview} from "../src/lib/owner-review.ts";
import {propertyServices,propertyServiceBrief} from "../src/lib/portfolio-network.ts";
test("owner review separates missing certificate dates, expired records and inaccessible repairs",()=>{
 const props=[{id:"p",title:"Home",address:null},{id:"q",title:"Other",address:null}];
 const certs=[{id:"a",property_id:"p",type:"gas",status:"valid",expires_on:"2026-12-05"},{id:"b",property_id:"p",type:"epc",status:"valid",expires_on:null},{id:"c",property_id:"foreign",type:"gas",status:"valid",expires_on:"2026-12-05"}];
 const job={id:"repair",property_id:"p",title:"Tap",status:"open",priority:"high",created_at:"2026-12-05T12:00:00Z",scheduled_for:null,contact_id:null};
 const now=Date.parse("2026-12-06T12:00:00Z");
 const result=ownerReview(props,certs,[job,{...job,id:"cancelled",status:"cancelled"},{...job,id:"foreign",property_id:"foreign"}],"2026-12-06",now);
 assert.deepEqual(result.counts,{expired:1,due_soon:0,missing:1,valid:0});
 assert.equal(result.propertiesWithoutRecords,1);assert.deepEqual(result.activeJobs?.map(j=>j.id),["repair"]);assert.equal(result.attentionJobs,1);
 assert.equal(ownerReview(props,certs,null,"2026-12-06",now,"q").activeJobs,null);
 assert.throws(()=>ownerReview(props,certs,[],"2026-12-06",now,"foreign"),/selection/);
});
test("optional portfolio services use UK catalogue and explicit enquiry draft only",()=>{
 assert.equal(propertyServices({country:"DE"}).length,0);
 assert.equal(propertyServices({country:"GB",dismissed:["taxnuvia"],owned:["gabley-retrofit"]}).some(s=>["taxnuvia","gabley-retrofit"].includes(s.id)),false);
 assert.equal(propertyServices({country:"GB"}).length,3);
 assert.match(propertyServiceBrief("dokuvera","Document versioning"),/Dokuvera/);
 assert.match(propertyServiceBrief("dokuvera","Document versioning"),/No commitment/);
 assert.throws(()=>propertyServiceBrief("dokuvera","x".repeat(1201)),/Invalid/);
});

test("public contact links use validated international numbers and encode WhatsApp messages", () => {
  assert.equal(normalizeContactNumber("07700 900123"), "+447700900123");
  assert.equal(normalizeContactNumber("020 7946 0123"), "+442079460123");
  assert.equal(normalizeContactNumber("+44 (0) 7700 900123"), "+447700900123");
  assert.equal(normalizeContactNumber("0044 7700 900123"), "+447700900123");
  assert.equal(normalizeContactNumber("+92 300 1234567"), "+923001234567");
  for (const input of ["", "javascript:alert(1)", "07700 900123 ext 1", "+4407700900123", "7700900123", "123"]) assert.equal(normalizeContactNumber(input), null);
  assert.equal(whatsappContactUrl("07700 900123", "Hello & thanks"), "https://wa.me/447700900123?text=Hello%20%26%20thanks");
  assert.equal(whatsappContactUrl("invalid"), null);
  assert.equal(callbackMessage("afternoon", "  Please call  "), "Callback requested\nPreferred time (UK): afternoon\nPlease call");
});

test("council lookup normalises complete UK postcodes and rejects partial or hostile input", () => {
  assert.equal(normalizeUKPostcode(" sw1a2aa "), "SW1A 2AA");
  assert.equal(normalizeUKPostcode("GIR 0AA"), "GIR 0AA");
  for (const code of ["AL1", "SW1A", "SW1A 2AA/../x", "not a postcode", ""]) assert.equal(normalizeUKPostcode(code), null);
});
test("council result must match the requested postcode and a supported country", () => {
  const payload = { status: 200, result: { postcode: "SW1A 2AA", admin_district: "Westminster", country: "England", admin_county: "(pseudo) England", codes: { admin_district: "E09000033" } } };
  assert.deepEqual(parseCouncilArea(payload, "SW1A2AA"), { postcode: "SW1A 2AA", district: "Westminster", country: "England", districtCode: "E09000033", county: null });
  assert.equal(parseCouncilArea(payload, "AL1 1AA"), null);
  assert.equal(parseCouncilArea({ ...payload, status: 404 }, "SW1A 2AA"), null);
  assert.equal(parseCouncilArea({ status: 200, result: { ...payload.result, country: "unknown" } }, "SW1A 2AA"), null);
  assert.equal(propertyCheckLinks("Scotland").some(link => link.href.includes("planning.data")), false);
  assert.equal(propertyCheckLinks("England").some(link => link.href.includes("planning.data")), true);
});
test("partner pathways have explicit validated enquiry categories and integration inventory does not claim live status", () => {
  assert.equal(new Set(CONTACT_TOPICS).size, CONTACT_TOPICS.length);
  for (const partner of PARTNER_PATHWAYS) { assert.equal(isContactTopic(partner.topic), true); assert.ok(CONTACT_TOPIC_LABELS[partner.topic]); }
  assert.equal(isContactTopic("arbitrary"), false);
  for (const item of INTEGRATION_REGISTER) { assert.ok(item.requirements); assert.notEqual(item.status, "Connected"); }
});
