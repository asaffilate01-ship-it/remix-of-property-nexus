import { parseVisitMediaPath, VISIT_UPLOAD_LIMIT } from "./visit-link-security.ts";
type Scope={id:string;agency_id:string;work_order_id:string};
type MediaRow={id:string;agency_id:string;work_order_id:string|null;visit_id:string|null;property_id:string|null;kind:string;stage:string|null;storage_path:string;mime_type:string|null;file_size:number|null;created_at:string;captured_at:string|null;has_overlay:boolean;has_exif_gps:boolean};
export function reviewVisitMedia(scope:Scope,propertyId:string|null,row:MediaRow){
  if(row.agency_id!==scope.agency_id||row.work_order_id!==scope.work_order_id||row.visit_id!==scope.id||row.property_id!==propertyId)return null;
  if(row.stage!=="before"&&row.stage!=="progress"&&row.stage!=="after")return null;
  try{
    const file=parseVisitMediaPath(scope,row.storage_path);
    if(file.id!==row.id||file.kind!==row.kind||file.mime!==row.mime_type||!Number.isSafeInteger(row.file_size)||row.file_size===null||row.file_size<=0||row.file_size>VISIT_UPLOAD_LIMIT)return null;
    return {id:row.id,kind:file.kind,stage:row.stage,size:row.file_size,recordedAt:row.created_at,capturedAt:row.captured_at,reportedExifGps:row.has_exif_gps,overlayRecorded:row.has_overlay};
  }catch{return null;}
}
/** Path is derived from a scoped visit row, never accepted from the browser. */
export function reviewSignaturePath(scope:Scope,path:string|null):string|null{
  if(!path)return null;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const parts=path.split("/");
  const file=parts[3]??"";
  if(parts.length!==4||parts[0]!==scope.agency_id||parts[1]!==scope.work_order_id||parts[2]!==scope.id||![scope.agency_id,scope.work_order_id,scope.id].every(v=>uuid.test(v))||!file.startsWith("signature-")||!file.endsWith(".png")||!uuid.test(file.slice(10,-4)))return null;
  return path;
}
export function evidenceReviewFlags(input:{status:string;before:number;progress:number;after:number;signature:boolean;unverified:number;limited:boolean}){
  const flags:string[]=[];
  for(const count of [input.before,input.progress,input.after,input.unverified])if(!Number.isSafeInteger(count)||count<0)throw new Error("Invalid evidence count.");
  if(input.status!=="completed")flags.push("Visit checkout not recorded.");
  if(!input.before)flags.push(input.limited?"No before evidence in the displayed records.":"No before evidence recorded in this result.");
  if(!input.after)flags.push(input.limited?"No after evidence in the displayed records.":"No after evidence recorded in this result.");
  if(!input.signature)flags.push("No reviewable signature recorded.");
  if(input.unverified)flags.push("Some records need agency review before preview.");
  if(input.limited)flags.push("More evidence may exist beyond this result.");
  return flags;
}
