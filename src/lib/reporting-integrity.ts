import { rentChargeOutstandingMinor } from "./tenant-rent.ts";
import { calendarDaysUntil, calendarDate } from "./expiry-dates.ts";

export type ReportingCharge = { id:string; tenancy_id:string; due_date:string; amount:number; paid_amount:number|null; status:string };
export type ArrearsBucket = "1–30 days" | "31–60 days" | "61–90 days" | "91+ days";
export const ARREARS_BUCKETS: readonly ArrearsBucket[] = ["1–30 days","31–60 days","61–90 days","91+ days"];
export function arrearsBucket(days: number): ArrearsBucket {
  if (!Number.isInteger(days) || days < 1) throw new Error("Invalid arrears age");
  return days <= 30 ? "1–30 days" : days <= 60 ? "31–60 days" : days <= 90 ? "61–90 days" : "91+ days";
}

function safeAdd(a:number,b:number) {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw new Error("Financial total exceeds safe range");
  return sum;
}
export function buildRentReport(charges: readonly ReportingCharge[], today:string, month:string) {
  if (calendarDate(today) === null || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Invalid reporting period");
  let expected=0,allocated=0,overdue=0,overdueCount=0;
  const ageing = Object.fromEntries(ARREARS_BUCKETS.map(b=>[b,0])) as Record<ArrearsBucket,number>;
  const byTenancy = new Map<string,{tenancy_id:string; outstandingMinor:number; oldestDue:string; periods:number}>();
  const seen = new Set<string>();
  for (const charge of charges) {
    if (!charge.id || seen.has(charge.id) || !charge.tenancy_id) throw new Error("Invalid or duplicate charge");
    seen.add(charge.id);
    const days = calendarDaysUntil(charge.due_date,today);
    if (days === null) throw new Error("Invalid rent charge date");
    const outstanding=rentChargeOutstandingMinor(charge);
    if (charge.status === "waived") continue;
    if (charge.due_date.startsWith(month+"-")) {
      const amount=Math.round(charge.amount*100);
      expected=safeAdd(expected,amount);
      allocated=safeAdd(allocated,amount-outstanding);
    }
    if (days >= 0 || !outstanding) continue;
    overdue=safeAdd(overdue,outstanding); overdueCount++;
    const bucket=arrearsBucket(-days);
    ageing[bucket]=safeAdd(ageing[bucket],outstanding);
    const row=byTenancy.get(charge.tenancy_id) ?? {tenancy_id:charge.tenancy_id,outstandingMinor:0,oldestDue:charge.due_date,periods:0};
    row.outstandingMinor=safeAdd(row.outstandingMinor,outstanding);
    row.periods++;
    if(charge.due_date<row.oldestDue)row.oldestDue=charge.due_date;
    byTenancy.set(charge.tenancy_id,row);
  }
  return {
    expectedMinor:expected, allocatedMinor:allocated, outstandingMonthMinor:expected-allocated,
    overdueMinor:overdue, overdueCount, ageing,
    tenancies:[...byTenancy.values()].sort((a,b)=>b.outstandingMinor-a.outstandingMinor || a.tenancy_id.localeCompare(b.tenancy_id)),
  };
}

export type CsvCell = string | number | boolean | null | undefined;
/** Explicit columns, quoted cells, and neutralised formula-like text for spreadsheet exports. */
export function safeReportCsv(columns: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  if (!columns.length || new Set(columns).size!==columns.length) throw new Error("Invalid report columns");
  const cell=(v:CsvCell)=>{
    if(typeof v==="number" && !Number.isFinite(v))throw new Error("Invalid report value");
    let s=v==null?"":String(v);
    if(typeof v==="string" && (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  return [columns.map(cell).join(","),...rows.map(row=>{
    if(row.length!==columns.length)throw new Error("Invalid report row");
    return row.map(cell).join(",");
  })].join("\r\n");
}
