export const MARKETPLACE_PAGE_SIZE=24;
export const MARKETPLACE_MAX_PAGE=100;
export const REFINED_CANDIDATE_LIMIT=1000;

export function marketplacePageWindow(page:number,size=MARKETPLACE_PAGE_SIZE){
  if(!Number.isSafeInteger(page)||page<1||page>MARKETPLACE_MAX_PAGE||!Number.isSafeInteger(size)||size<1||size>120)throw new Error("Invalid results page.");
  const from=(page-1)*size;
  return {from,to:from+size-1,size,page};
}
export function marketplacePageInfo(input:{page:number;size:number;matches:number;limited:boolean;scanned:boolean}){
  const {from,size,page}=marketplacePageWindow(input.page,input.size);
  if(!Number.isSafeInteger(input.matches)||input.matches<0)throw new Error("Unable to verify result count.");
  const remaining=Math.max(0,input.matches-from);
  return {page,pageSize:size,matchedCount:input.matches,limited:input.limited||input.matches>MARKETPLACE_MAX_PAGE*size,scanned:input.scanned,
    first:remaining?from+1:0,last:remaining?from+Math.min(remaining,size):0,
    hasPrevious:page>1,hasNext:page<MARKETPLACE_MAX_PAGE&&remaining>size};
}
