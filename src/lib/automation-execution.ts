export const AUTOMATION_ENTITIES = ["lead","listing","viewing","offer","tenancy","contact","deal"] as const;
export type AutomationEntity = typeof AUTOMATION_ENTITIES[number];
export const ENTITY_TABLES = {
  lead:"leads",listing:"listings",viewing:"viewings",offer:"offers",tenancy:"tenancies",contact:"contacts",deal:"deals",
} as const;
export const SUPPORTED_ACTIONS = ["wait","create_alert","create_task","send_email"] as const;
const LINK_BY_ENTITY: Record<AutomationEntity,string> = {
  lead:"/leads",listing:"/listings",viewing:"/viewings",offer:"/offers",tenancy:"/tenancies",contact:"/contacts",deal:"/pipeline",
};
export function entityLink(entity: AutomationEntity) {return LINK_BY_ENTITY[entity];}
function object(value: unknown): Record<string,unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_action_configuration");
  return value as Record<string,unknown>;
}
function required(value:unknown,max:number):string {
  if(typeof value!=="string" || !value.trim() || value.length>max)throw new Error("invalid_action_configuration");
  return value.trim();
}
function optional(value:unknown,max:number):string|null {
  return value==null||value===""?null:required(value,max);
}
export function validateAutomationAction(action: string, entity: AutomationEntity, configuration: unknown) {
  if (!AUTOMATION_ENTITIES.includes(entity)) throw new Error("invalid_entity");
  const cfg=object(configuration ?? {});
  switch(action) {
    case "wait": return {kind:"wait"} as const;
    case "create_alert": {
      const title=required(cfg.title??cfg.message,200);
      const severity=cfg.severity??"info";
      if(severity!=="info"&&severity!=="warning"&&severity!=="critical")throw new Error("invalid_action_configuration");
      return {kind:"create_alert",title,body:optional(cfg.body??cfg.description,2000),severity} as const;
    }
    case "create_task": {
      if(entity!=="tenancy"&&entity!=="listing")throw new Error("unsupported_action_for_entity");
      const priority=cfg.priority??"medium";
      if(priority!=="low"&&priority!=="medium"&&priority!=="high"&&priority!=="emergency")throw new Error("invalid_action_configuration");
      return {kind:"create_task",title:required(cfg.title,200),description:optional(cfg.description,4000),priority} as const;
    }
    case "send_email": {
      if(entity==="listing")throw new Error("unsupported_action_for_entity");
      const to=required(cfg.to_email,320).toLowerCase();
      if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to))throw new Error("invalid_action_configuration");
      return {kind:"send_email",to,subject:optional(cfg.subject,200)??"Notification from Gabley",body:required(cfg.text??cfg.body,10000)} as const;
    }
    case "webhook":throw new Error("webhook_not_enabled");
    default:throw new Error("unsupported_action");
  }
}
export type StepOutcome="pending"|"done"|"skipped"|"failed";
export function runOutcome(statuses:readonly StepOutcome[]):"running"|"completed"|"failed" {
  if(statuses.includes("failed"))return "failed";
  if(!statuses.length||statuses.includes("pending"))return "running";
  return "completed";
}
export function needsManualReview(step:{status:string;executed_at:string|null}, now:number, thresholdMs=120_000) {
  if(step.status!=="pending"||!step.executed_at)return false;
  const claimed=Date.parse(step.executed_at);
  return !Number.isFinite(claimed)||now-claimed>=thresholdMs;
}

/** Only triggers backed by the existing insert-trigger migration are advertised. */
export const AUTOMATION_TRIGGER_OPTIONS = [
  {event:"manual",entity:"lead",label:"Manual — lead"},
  {event:"manual",entity:"listing",label:"Manual — listing"},
  {event:"manual",entity:"viewing",label:"Manual — viewing"},
  {event:"manual",entity:"offer",label:"Manual — offer"},
  {event:"manual",entity:"tenancy",label:"Manual — tenancy"},
  {event:"manual",entity:"contact",label:"Manual — contact"},
  {event:"manual",entity:"deal",label:"Manual — deal"},
  {event:"lead_created",entity:"lead",label:"New enquiry"},
  {event:"listing_created",entity:"listing",label:"New listing"},
  {event:"viewing_booked",entity:"viewing",label:"New viewing"},
  {event:"offer_received",entity:"offer",label:"New offer"},
  {event:"tenancy_started",entity:"tenancy",label:"New tenancy record"},
  {event:"contact_created",entity:"contact",label:"New contact"},
] as const;

export function validateAutomationTrigger(event:string,entity:string) {
  if(!AUTOMATION_TRIGGER_OPTIONS.some(t=>t.event===event&&t.entity===entity))throw new Error("unsupported_trigger");
}
export function validateAutomationDelay(amount:number,unit:string){
  if(!Number.isSafeInteger(amount)||amount<0||amount>10000||!["minutes","hours","days"].includes(unit))throw new Error("invalid_delay");
}
