export const TENANT_REPAIR_CATEGORIES=["plumbing","heating","electrical","damp_mould","appliance","doors_windows","structure","other"] as const;
export type TenantRepairCategory=typeof TENANT_REPAIR_CATEGORIES[number];
export const TENANT_REPAIR_LABELS:Record<TenantRepairCategory,string>={plumbing:"Plumbing / leak",heating:"Heating / hot water",electrical:"Electrical",damp_mould:"Damp or mould",appliance:"Appliance",doors_windows:"Doors / windows",structure:"Building / structure",other:"Other"};
export const TENANT_REPAIR_PRIORITIES=["low","medium","high","emergency"] as const;
export type TenantRepairPriority=typeof TENANT_REPAIR_PRIORITIES[number];
export function prepareTenantRepair(input:{category:TenantRepairCategory;title:string;location:string;description:string;priority:TenantRepairPriority}){
  if(!TENANT_REPAIR_CATEGORIES.includes(input.category)||!TENANT_REPAIR_PRIORITIES.includes(input.priority))throw new Error("Choose a repair category and priority.");
  const title=input.title.trim(),location=input.location.trim(),description=input.description.trim();
  if(!title||title.length>160||!location||location.length>120||!description||description.length>1800)throw new Error("Enter a title, location and description within the displayed limits.");
  return {category:input.category,title,priority:input.priority,description:"Location: "+location+"\n\n"+description};
}
export function sameTenantRepair(row:{reported_by:string|null;agency_id:string;tenancy_id:string|null;property_id:string|null;title:string;description:string|null;category:string|null;priority:string},expected:{reported_by:string;agency_id:string;tenancy_id:string;property_id:string|null;title:string;description:string;category:string;priority:string}){
  return row.reported_by===expected.reported_by&&row.agency_id===expected.agency_id&&row.tenancy_id===expected.tenancy_id&&row.property_id===expected.property_id&&row.title===expected.title&&row.description===expected.description&&row.category===expected.category&&row.priority===expected.priority;
}
