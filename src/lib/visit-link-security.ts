export const VISIT_UPLOAD_LIMIT = 50 * 1024 * 1024;
export const VISIT_MEDIA_EXTENSIONS = ["jpg", "mp4", "mov", "webm"] as const;
export type VisitMediaExtension = typeof VISIT_MEDIA_EXTENSIONS[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RAW = /^v2_[0-9a-f]{48}$/;
const DIGEST = /^v2:[0-9a-f]{64}$/;
const MIME:Record<VisitMediaExtension,string> = {jpg:"image/jpeg",mp4:"video/mp4",mov:"video/quicktime",webm:"video/webm"};

export function isVisitSecret(value:unknown):value is string { return typeof value==="string"&&RAW.test(value); }
export function isVisitDigest(value:unknown):boolean { return typeof value==="string"&&DIGEST.test(value); }
export function createVisitSecret():string {
  const bytes=crypto.getRandomValues(new Uint8Array(24));
  return "v2_"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
export async function visitSecretDigest(secret:string):Promise<string> {
  if(!isVisitSecret(secret))throw new Error("This link is invalid or needs to be reissued.");
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
  return "v2:"+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
export function activeVisitOrder(status:string):boolean {return ["open","in_progress","on_hold"].includes(status);}
export function visitLinkState(row:{token:string;revoked_at:string|null;expires_at:string|null},now=Date.now()){
  if(row.revoked_at)return "revoked";
  if(!isVisitDigest(row.token))return "legacy";
  if(!row.expires_at||!Number.isFinite(Date.parse(row.expires_at))||Date.parse(row.expires_at)<=now)return "expired";
  return "active";
}
type VisitScope={id:string;agency_id:string;work_order_id:string};
export function sameLinkedVisit(scope:VisitScope,visit:VisitScope&{source:string;worker_user_id:string|null}):boolean{
  return scope.id===visit.id&&scope.agency_id===visit.agency_id&&scope.work_order_id===visit.work_order_id&&visit.source==="tokenised"&&visit.worker_user_id===null;
}
export function visitMediaPath(scope:VisitScope,id:string,ext:VisitMediaExtension):string{
  if(![scope.id,scope.agency_id,scope.work_order_id,id].every(v=>UUID.test(v))||!VISIT_MEDIA_EXTENSIONS.includes(ext))throw new Error("Invalid media scope.");
  return [scope.agency_id,scope.work_order_id,scope.id,id+"."+ext].join("/");
}
export function parseVisitMediaPath(scope:VisitScope,path:string){
  const parts=path.split("/");
  const file=parts[3]??"";
  const [id,ext,...extra]=file.split(".");
  if(parts.length!==4||extra.length||!UUID.test(id)||!VISIT_MEDIA_EXTENSIONS.includes(ext as VisitMediaExtension)||path!==visitMediaPath(scope,id,ext as VisitMediaExtension))throw new Error("Media does not belong to this visit.");
  const extension=ext as VisitMediaExtension;
  return {id,filename:file,folder:parts.slice(0,3).join("/"),mime:MIME[extension],kind:extension==="jpg"?"photo" as const:"video" as const};
}
export function visitStorageMatches(meta:{size?:unknown;mimetype?:unknown}|null|undefined,size:number,mime:string):boolean{
  return Number.isSafeInteger(size)&&size>0&&size<=VISIT_UPLOAD_LIMIT&&typeof meta?.size==="number"&&meta.size===size&&meta.mimetype===mime;
}
export function pngSignature(value:string):Uint8Array{
  const match=/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match||value.length>500_000)throw new Error("Invalid signature image.");
  let bytes:Uint8Array;
  try{bytes=Uint8Array.from(atob(match[1]),c=>c.charCodeAt(0));}catch{throw new Error("Invalid signature image.");}
  if(bytes.length<24||![137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))throw new Error("Invalid signature image.");
  return bytes;
}
