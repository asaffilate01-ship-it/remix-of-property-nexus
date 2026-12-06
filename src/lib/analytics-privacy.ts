/** Capability routes are excluded even when analytics consent is granted. */
export function analyticsPagePath(path:string):string|null{
  const pathname=path.split(/[?#]/,1)[0];
  if(!pathname.startsWith("/")||pathname.startsWith("//")||/^\/(?:visit|sign)(?:\/|$)/i.test(pathname))return null;
  return pathname;
}
export function analyticsReferrerOrigin(value:string):string|null{
  if(!value)return null;
  try{const url=new URL(value);return ["https:","http:"].includes(url.protocol)?url.origin:null;}catch{return null;}
}
