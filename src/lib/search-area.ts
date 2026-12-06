/** Shared geometry for marketplace browsing, saved areas and email matching.
 * Coordinate values are public listing/search coordinates, not a user location
 * reading. Never infer a missing coordinate or widen an invalid saved shape.
 */
export type AreaPoint={lat:number;lng:number};
export type AreaBounds={north:number;south:number;east:number;west:number};
export type SearchArea={kind:"viewport";bounds:AreaBounds}|{kind:"polygon";points:AreaPoint[]};
export const MAX_SEARCH_AREA_POINTS=64;
const coordinate=(v:unknown,max:number):v is number=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=max;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const keys=(o:Record<string,unknown>,expected:string[])=>Object.keys(o).length===expected.length&&expected.every(k=>Object.prototype.hasOwnProperty.call(o,k));
const round=(n:number)=>Math.round(n*1e6)/1e6;
export function validAreaBounds(v:unknown):v is AreaBounds{
 return object(v)&&keys(v,["north","south","east","west"])&&coordinate(v.north,90)&&coordinate(v.south,90)&&coordinate(v.east,180)&&coordinate(v.west,180)&&v.north>v.south&&v.east!==v.west&&!(v.west===180&&v.east===-180);
}
export function validAreaPoint(v:unknown):v is AreaPoint{
 return object(v)&&keys(v,["lat","lng"])&&coordinate(v.lat,90)&&coordinate(v.lng,180);
}
export function validAreaPolygon(value:unknown):value is AreaPoint[]{
 if(!Array.isArray(value)||value.length<3||value.length>MAX_SEARCH_AREA_POINTS||!value.every(validAreaPoint))return false;
 const pts=value as AreaPoint[];
 if(new Set(pts.map(p=>p.lat+","+p.lng)).size!==pts.length)return false;
 const lngs=pts.map(p=>p.lng);
 if(Math.max(...lngs)-Math.min(...lngs)>180)return false;
 // Translate before computing signed area to avoid cancellation near Greenwich.
 const origin=pts[0];let twice=0;
 for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];twice+=(a.lng-origin.lng)*(b.lat-origin.lat)-(b.lng-origin.lng)*(a.lat-origin.lat);}
 if(Math.abs(twice)<1e-12)return false;
 // Reject non-simple boundaries. Non-adjacent edges may not intersect/touch.
 const cross=(a:AreaPoint,b:AreaPoint,c:AreaPoint)=>(b.lng-a.lng)*(c.lat-a.lat)-(b.lat-a.lat)*(c.lng-a.lng);
 const on=(a:AreaPoint,b:AreaPoint,c:AreaPoint)=>Math.abs(cross(a,b,c))<=1e-12&&c.lng>=Math.min(a.lng,b.lng)-1e-10&&c.lng<=Math.max(a.lng,b.lng)+1e-10&&c.lat>=Math.min(a.lat,b.lat)-1e-10&&c.lat<=Math.max(a.lat,b.lat)+1e-10;
 for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){
  if(j===i+1||(i===0&&j===pts.length-1))continue;
  const a=pts[i],b=pts[(i+1)%pts.length],c=pts[j],d=pts[(j+1)%pts.length];
  const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
  if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(x*y<0&&z*w<0))return false;
 }
 return true;
}
export function isSearchArea(value:unknown):value is SearchArea{
 if(!object(value))return false;
 return value.kind==="viewport"?keys(value,["kind","bounds"])&&validAreaBounds(value.bounds):value.kind==="polygon"?keys(value,["kind","points"])&&validAreaPolygon(value.points):false;
}
export function createSearchArea(value:SearchArea):SearchArea{
 if(!isSearchArea(value))throw new Error("Draw a valid boundary with 3–64 distinct points or choose a map area.");
 const area:SearchArea=value.kind==="viewport"?{kind:"viewport",bounds:{north:round(value.bounds.north),south:round(value.bounds.south),east:round(value.bounds.east),west:round(value.bounds.west)}}:{kind:"polygon",points:value.points.map(p=>({lat:round(p.lat),lng:round(p.lng)}))};
 if(!isSearchArea(area))throw new Error("This area is too small or overlaps itself. Draw it again.");
 return area;
}
/** Takes an already validated area. Includes its boundary, rejects unknown coordinates. */
export function searchAreaContains(area:SearchArea,lat:unknown,lng:unknown):boolean{
 if(!coordinate(lat,90)||!coordinate(lng,180))return false;
 if(area.kind==="viewport"){const b=area.bounds;return lat>=b.south&&lat<=b.north&&(b.west<=b.east?lng>=b.west&&lng<=b.east:lng>=b.west||lng<=b.east);}
 const pts=area.points;
 let inside=false;
 for(let i=0,j=pts.length-1;i<pts.length;j=i++){
  const a=pts[j],b=pts[i];
  const cross=(b.lng-a.lng)*(lat-a.lat)-(b.lat-a.lat)*(lng-a.lng);
  if(Math.abs(cross)<=1e-12&&lng>=Math.min(a.lng,b.lng)-1e-10&&lng<=Math.max(a.lng,b.lng)+1e-10&&lat>=Math.min(a.lat,b.lat)-1e-10&&lat<=Math.max(a.lat,b.lat)+1e-10)return true;
  if((a.lat>lat)!==(b.lat>lat)&&lng<(b.lng-a.lng)*(lat-a.lat)/(b.lat-a.lat)+a.lng)inside=!inside;
 }
 return inside;
}
