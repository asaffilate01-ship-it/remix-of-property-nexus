import {agencyActions,type AgencyAction,type AgencyActionSnapshot} from "./agency-action-centre.ts";
import {BRIEFING_DEFINITIONS,type BriefingFocus} from "./specialist-briefing.ts";

const definitions=[
 ["urgent_work_orders","High-priority repairs"],["overdue_compliance","Past recorded expiry"],
 ["arrears_count","Overdue rent charges"],["upcoming_compliance","Upcoming certificate checks"],
 ["open_leads","Active enquiries"],["viewings_next_7d","Upcoming viewings"],["draft_listings","Draft listings"],
] as const;
type WorklistCode=typeof definitions[number][0];
export type WorklistItem=AgencyAction&{code:WorklistCode};
export type AgencyWorklist={generatedAt:string;focus:BriefingFocus;mode:"rules"|"ai_ordered";items:WorklistItem[]};
const rank:Record<AgencyAction["priority"],number>={high:0,review:1,routine:2};

export function verifiedWorklist(snapshot:AgencyActionSnapshot&{generated_at:string},focus:BriefingFocus):AgencyWorklist{
 const definition=BRIEFING_DEFINITIONS[focus];
 if(!definition||!Number.isFinite(Date.parse(snapshot.generated_at)))throw new Error("Unable to verify worklist evidence.");
 const items=agencyActions(snapshot).filter(a=>focus==="overview"||definition.routes.includes(a.route)).map(action=>{
  const code=definitions.find(([,title])=>title===action.title)?.[0];
  if(!code||snapshot[code]!==action.count)throw new Error("Unrecognised worklist action.");
  return {...action,code};
 });
 return {generatedAt:new Date(snapshot.generated_at).toISOString(),focus,mode:"rules",items};
}
/** Only validated numeric aggregates and allowed action codes go to a model.
 * No names, agency IDs, free text, document contents or ability to execute actions. */
export function worklistModelEvidence(plan:AgencyWorklist){
 return {generated_at:plan.generatedAt,focus:plan.focus,actions:plan.items.map(({code,count,priority})=>({code,count,priority}))};
}
export function reviewModelOrder(plan:AgencyWorklist,raw:unknown):AgencyWorklist{
 if(typeof raw!=="string"||raw.length>4000)return plan;
 try{
  const parsed=JSON.parse(raw);
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)||Object.keys(parsed).length!==1||!Array.isArray(parsed.order)||parsed.order.length!==plan.items.length)return plan;
  if(parsed.order.some((code:unknown)=>typeof code!=="string")||new Set(parsed.order).size!==plan.items.length)return plan;
  const byCode=new Map(plan.items.map(item=>[item.code,item]));
  const ordered=parsed.order.map((code:WorklistCode)=>byCode.get(code));
  if(ordered.some((item:WorklistItem|undefined)=>!item))return plan;
  const items=ordered as WorklistItem[];
  // Model is allowed to reorder within a priority class only. It cannot drop
  // tasks, change counts/links, invent a task, or downgrade a high priority.
  if(items.some((item,index)=>index>0&&rank[items[index-1].priority]>rank[item.priority]))return plan;
  return {...plan,mode:"ai_ordered",items};
 }catch{return plan;}
}
