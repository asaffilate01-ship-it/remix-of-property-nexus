import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { collectPages } from "./portfolio-summary";
import { currentLondonDate, rentChargeOutstandingMinor } from "./tenant-rent";
import { statementMonthBounds } from "./owner-statement";
import { maintenanceExpenditure } from "./maintenance-expenditure";
import { buildRentReport, safeReportCsv } from "./reporting-integrity";

type Client = SupabaseClient<Database>;
async function reportingRole(db: Client, userId: string) {
  const [profile, roles] = await Promise.all([
    db.from("profiles").select("primary_role").eq("id",userId).maybeSingle(),
    db.from("user_roles").select("role").eq("user_id",userId),
  ]);
  if (profile.error || roles.error) throw new Error("Unable to verify report access.");
  if (profile.data?.primary_role === "admin" || roles.data?.some(r=>r.role==="admin")) {
    const {data,error}=await db.rpc("current_platform_admin_security_status").maybeSingle();
    if(error || !data?.is_authorized)throw new Error("Verify administrator access first.");
    return "admin" as const;
  }
  if(profile.data?.primary_role==="landlord")return "landlord" as const;
  if(profile.data?.primary_role!=="agent")throw new Error("Reporting is unavailable for this role.");
  return "agent" as const;
}
async function requireAgency(db:Client,userId:string,agencyId:string) {
  const role=await reportingRole(db,userId);
  if(role==="landlord")throw new Error("Agency reporting is unavailable for this role.");
  if(role!=="admin") {
    const {data,error}=await db.rpc("is_agency_member",{_agency:agencyId,_user:userId});
    // Agency owners may be represented separately from team membership.
    if(error)throw new Error("Unable to verify agency membership.");
    if(data!==true) {
      const owner=await db.from("agencies").select("id").eq("id",agencyId).eq("owner_id",userId).maybeSingle();
      if(owner.error||!owner.data)throw new Error("Agency unavailable.");
    }
  }
  const agency=await db.from("agencies").select("id,name").eq("id",agencyId).maybeSingle();
  if(agency.error||!agency.data)throw new Error("Agency unavailable.");
  return agency.data;
}
export const listReportAgencies=createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async({context})=>{
    const db=context.supabase,userId=context.userId;
    const role=await reportingRole(db,userId);
    if(role==="landlord")throw new Error("Agency reporting is unavailable for this role.");
    if(role==="admin") {
      return {role,agencies:await collectPages((from,to)=>db.from("agencies").select("id,name").order("name").order("id").range(from,to))};
    }
    const [owned,memberships]=await Promise.all([
      collectPages((from,to)=>db.from("agencies").select("id,name").eq("owner_id",userId).order("id").range(from,to)),
      collectPages((from,to)=>db.from("agency_members").select("agency_id").eq("user_id",userId).order("id").range(from,to)),
    ]);
    const ids=[...new Set(memberships.map(m=>m.agency_id))];
    const memberGroups=await Promise.all(Array.from({length:Math.ceil(ids.length/50)},(_,i)=>collectPages((from,to)=>db.from("agencies").select("id,name").in("id",ids.slice(i*50,(i+1)*50)).order("id").range(from,to))));
    const agencies=[...new Map([...owned,...memberGroups.flat()].map(a=>[a.id,a])).values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    return {role,agencies};
  });

function checkedCount(result:{count:number|null;error:unknown}) {
  if(result.error||result.count===null||!Number.isSafeInteger(result.count)||result.count<0)throw new Error("Unable to verify portfolio totals.");
  return result.count;
}
export const fetchPortfolioReport=createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .validator(z.object({agencyId:z.string().uuid(),month:z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)}).strict())
  .handler(async({data,context})=>{
    const db=context.supabase,id=data.agencyId;
    const agency=await requireAgency(db,context.userId,id);
    const now=new Date(),today=currentLondonDate(now);
    if(data.month>today.slice(0,7))throw new Error("Choose a current or earlier month.");
    const {dueTo}=statementMonthBounds(data.month);
    const until=today>dueTo?today:dueTo;
    const base={count:"exact" as const,head:true};
    const [properties,listings,tenancies,leads,workOrders,charges,propertyIds,tenancyIds,directExpiry]=await Promise.all([
      db.from("properties").select("id",base).eq("agency_id",id),
      db.from("listings").select("id",base).eq("agency_id",id).eq("status","published"),
      db.from("tenancies").select("id",base).eq("agency_id",id).eq("status","active"),
      db.from("leads").select("id",base).eq("agency_id",id).in("status",["new","contacted","qualified","viewing_booked","offer"]),
      db.from("work_orders").select("id",base).eq("agency_id",id).in("status",["open","in_progress","on_hold"]),
      collectPages((from,to)=>db.from("rent_schedule").select("id,tenancy_id,due_date,amount,paid_amount,status,tenancies!inner(agency_id)").eq("tenancies.agency_id",id).lt("due_date",until).order("id").range(from,to)),
      collectPages((from,to)=>db.from("properties").select("id").eq("agency_id",id).order("id").range(from,to)),
      collectPages((from,to)=>db.from("tenancies").select("id").eq("agency_id",id).order("id").range(from,to)),
      collectPages((from,to)=>db.from("compliance_records").select("id").eq("agency_id",id).lt("expires_on",today).order("id").range(from,to)),
    ]);
    const linkedIds=async(column:"property_id"|"tenancy_id",rows:{id:string}[])=>{
      const result:{id:string}[]=[];
      for(let i=0;i<rows.length;i+=50) {
        result.push(...await collectPages((from,to)=>db.from("compliance_records").select("id").in(column,rows.slice(i,i+50).map(r=>r.id)).is("agency_id",null).lt("expires_on",today).order("id").range(from,to)));
      }
      return result;
    };
    const [propertyExpiry,tenancyExpiry]=await Promise.all([linkedIds("property_id",propertyIds),linkedIds("tenancy_id",tenancyIds)]);
    const rent=buildRentReport(charges,today,data.month);
    const {tenancies: _detail, ...rentTotals}=rent;
    return {agency,month:data.month,today,generatedAt:now.toISOString(),
      counts:{properties:checkedCount(properties),listings:checkedCount(listings),tenancies:checkedCount(tenancies),leads:checkedCount(leads),workOrders:checkedCount(workOrders),pastExpiry:new Set([...directExpiry,...propertyExpiry,...tenancyExpiry].map(r=>r.id)).size},
      rent:rentTotals};
  });

// Separate query: a maintenance reporting failure must not hide rent reports.
export const fetchMaintenanceExpenditure=createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .validator(z.object({agencyId:z.string().uuid(),month:z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)}).strict())
  .handler(async({data,context})=>{
    const db=context.supabase,id=data.agencyId;
    const agency=await requireAgency(db,context.userId,id);
    const now=new Date(),asAt=now.toISOString();
    if(data.month>currentLondonDate(now).slice(0,7))throw new Error("Choose a current or earlier month.");
    const {workFrom,workTo}=statementMonthBounds(data.month);
    const columns="id,status,category,contact_id,completed_at,estimated_cost,actual_cost" as const;
    const [completed,active,missing,future]=await Promise.all([
      collectPages((from,to)=>db.from("work_orders").select(columns).eq("agency_id",id).eq("status","completed")
        .gte("completed_at",workFrom).lt("completed_at",workTo).lte("completed_at",asAt).order("id").range(from,to)),
      collectPages((from,to)=>db.from("work_orders").select(columns).eq("agency_id",id).in("status",["open","in_progress","on_hold"]).order("id").range(from,to)),
      db.from("work_orders").select("id",{count:"exact",head:true}).eq("agency_id",id).eq("status","completed").is("completed_at",null),
      db.from("work_orders").select("id",{count:"exact",head:true}).eq("agency_id",id).eq("status","completed").gt("completed_at",asAt),
    ]);
    const report=maintenanceExpenditure([...completed,...active],data.month,asAt);
    const ids=report.contractors.flatMap(row=>row.contactId?[row.contactId]:[]);
    const contacts:{id:string;full_name:string;company_name:string|null}[]=[];
    for(let index=0;index<ids.length;index+=50){
      const group=await collectPages((from,to)=>db.from("contacts").select("id,full_name,company_name").eq("agency_id",id)
        .in("id",ids.slice(index,index+50)).order("id").range(from,to));
      contacts.push(...group);
    }
    const names=new Map(contacts.map(contact=>[contact.id,[contact.full_name,contact.company_name].filter(Boolean).join(" · ")]));
    return {...report,agency,generatedAt:asAt,
      completedWithoutDate:checkedCount(missing)+report.completedWithoutDate,
      futureCompletion:checkedCount(future)+report.futureCompletion,
      contractors:report.contractors.map(row=>({...row,label:row.contactId?names.get(row.contactId)||"Contact unavailable":"Unassigned"})),
    };
  });

export const fetchArrearsReport=createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .validator(z.object({agencyId:z.string().uuid().optional()}).strict())
  .handler(async({data,context})=>{
    const db=context.supabase,userId=context.userId;
    const role=await reportingRole(db,userId);
    const today=currentLondonDate();
    let scope:string;
    let charges;
    if(role==="landlord") {
      if(data.agencyId)throw new Error("Select your own property portfolio.");
      scope="Owned property portfolio";
      charges=await collectPages((from,to)=>db.from("rent_schedule").select("id,tenancy_id,due_date,amount,paid_amount,status,tenancies!inner(tenant_name,properties!inner(owner_id,address,city))")
        .eq("tenancies.properties.owner_id",userId).lt("due_date",today).order("id").range(from,to));
    }else{
      if(!data.agencyId)throw new Error("Select an authorised agency.");
      const agency=await requireAgency(db,userId,data.agencyId);
      scope=agency.name;
      charges=await collectPages((from,to)=>db.from("rent_schedule").select("id,tenancy_id,due_date,amount,paid_amount,status,tenancies!inner(tenant_name,properties(address,city),agency_id)")
        .eq("tenancies.agency_id",data.agencyId!).lt("due_date",today).order("id").range(from,to));
    }
    const result=buildRentReport(charges,today,today.slice(0,7));
    const details=new Map(charges.map(r=>[r.tenancy_id,r.tenancies]));
    return {scope,today,totalMinor:result.overdueMinor,chargeCount:result.overdueCount,ageing:result.ageing,rows:result.tenancies.map(row=>{
      const t=details.get(row.tenancy_id);
      return {...row,tenant:t?.tenant_name||"Tenant",property:[t?.properties?.address,t?.properties?.city].filter(Boolean).join(", ")||"Property details unavailable"};
    })};
  });

const MAX_EXPORT_ROWS=5000;
async function collectExport<T>(fetchPage:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]> {
  const result:T[]=[];
  while(true){
    const page=await fetchPage(result.length,Math.min(result.length+499,MAX_EXPORT_ROWS));
    if(page.error||page.data===null)throw new Error("Unable to verify export rows.");
    if(!page.data.length)return result;
    result.push(...page.data);
    if(result.length>MAX_EXPORT_ROWS)throw new Error("Export exceeds the 5,000-row limit. Use a narrower report.");
  }
}
export const REPORT_EXPORTS=["properties","listings","tenancies","leads","work_orders","rent_schedule"] as const;
export const exportPortfolioReport=createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .validator(z.object({agencyId:z.string().uuid(),table:z.enum(REPORT_EXPORTS)}).strict())
  .handler(async({data,context})=>{
    const db=context.supabase,id=data.agencyId;
    await requireAgency(db,context.userId,id);
    const today=currentLondonDate();
    let csv="";
    let count=0;
    // Operational exports deliberately omit names of contacts/tenants, notes,
    // messages, identity documents, addresses, URLs and other raw data fields.
    switch(data.table) {
      case "properties": {
        const rows=await collectExport((from,to)=>db.from("properties").select("id,property_type,listing_purpose,city,bedrooms,bathrooms").eq("agency_id",id).order("id").range(from,to));
        count=rows.length;csv=safeReportCsv(["id","property_type","listing_purpose","city","bedrooms","bathrooms"],rows.map(r=>[r.id,r.property_type,r.listing_purpose,r.city,r.bedrooms,r.bathrooms]));break;
      }
      case "listings": {
        const rows=await collectExport((from,to)=>db.from("listings").select("id,property_id,listing_type,status,price,price_qualifier,currency").eq("agency_id",id).order("id").range(from,to));
        count=rows.length;csv=safeReportCsv(["id","property_id","listing_type","status","price","price_qualifier","currency"],rows.map(r=>[r.id,r.property_id,r.listing_type,r.status,r.price_qualifier==="poa"?null:r.price,r.price_qualifier,r.currency]));break;
      }
      case "tenancies": {
        const rows=await collectExport((from,to)=>db.from("tenancies").select("id,property_id,status,start_date,end_date,rent_amount,rent_frequency").eq("agency_id",id).order("id").range(from,to));
        count=rows.length;csv=safeReportCsv(["id","property_id","status","start_date","end_date","rent_amount","rent_frequency"],rows.map(r=>[r.id,r.property_id,r.status,r.start_date,r.end_date,r.rent_amount,r.rent_frequency]));break;
      }
      case "leads": {
        const rows=await collectExport((from,to)=>db.from("leads").select("id,listing_id,status,created_at").eq("agency_id",id).order("id").range(from,to));
        count=rows.length;csv=safeReportCsv(["id","listing_id","status","created_at"],rows.map(r=>[r.id,r.listing_id,r.status,r.created_at]));break;
      }
      case "work_orders": {
        const rows=await collectExport((from,to)=>db.from("work_orders").select("id,property_id,status,priority,estimated_cost,actual_cost,created_at,completed_at").eq("agency_id",id).order("id").range(from,to));
        count=rows.length;csv=safeReportCsv(["id","property_id","status","priority","estimated_cost","actual_cost","created_at","completed_at"],rows.map(r=>[r.id,r.property_id,r.status,r.priority,r.estimated_cost,r.actual_cost,r.created_at,r.completed_at]));break;
      }
      case "rent_schedule": {
        const rows=await collectExport((from,to)=>db.from("rent_schedule").select("id,tenancy_id,due_date,amount,paid_amount,status,tenancies!inner(agency_id)").eq("tenancies.agency_id",id).order("id").range(from,to));
        count=rows.length;csv=safeReportCsv(["id","tenancy_id","due_date","amount","allocated","outstanding","status"],rows.map(r=>[r.id,r.tenancy_id,r.due_date,r.amount,r.paid_amount??0,rentChargeOutstandingMinor(r)/100,r.status]));break;
      }
    }
    return {count,csv,filename:`gabley-${data.table}-${today}.csv`};
  });
