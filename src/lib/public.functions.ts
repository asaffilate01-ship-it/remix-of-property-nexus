import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CONTACT_TOPICS, CONTACT_TOPIC_LABELS } from "./contact-topics";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {validAreaBounds,validAreaPolygon,searchAreaContains} from "@/lib/search-area";
import { joinSavedProperties,shortlistPageInfo,assertSavedPropertyAccount } from "@/lib/saved-property-review";
import { extractListingPhotoPath } from "@/lib/listing-photos";
import { safeExternalUrl } from "@/lib/url-safety";
import { literalMarketplaceTerm, hasMarketplaceFeatures } from "@/lib/ai-property-search";
import { MARKETPLACE_PAGE_SIZE,MARKETPLACE_MAX_PAGE,REFINED_CANDIDATE_LIMIT,marketplacePageWindow,marketplacePageInfo } from "@/lib/marketplace-pagination";

const categorySchema = z.enum(["all", "sale", "rent", "hmo", "commercial"]).optional();
const sortSchema = z.enum(["newest", "price_asc", "price_desc", "beds_desc", "distance"]).optional();
const propertyTypeSchema = z.enum(["house", "flat", "bungalow", "studio", "room", "commercial", "land", "any"]).optional();

// Geocode a UK postcode (full or outcode) or town via postcodes.io (no key, free).
async function geocodeUK(q: string): Promise<{ lat: number; lng: number; label: string } | null> {
  const trimmed = q.trim();
  if (!trimmed) return null;
  const looksLikePostcode = /^(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?(?:\s?\d[A-Z]{2})?)$/i.test(trimmed);
  try {
    if (looksLikePostcode) {
      const compact = trimmed.replace(/\s+/g, "").toUpperCase();
      // Full postcode lookup
      let r = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(compact)}`,{signal:AbortSignal.timeout(3000)});
      if (r.ok) {
        const j = await r.json();
        if (j?.result) return { lat: j.result.latitude, lng: j.result.longitude, label: j.result.postcode };
      }
      // Outcode fallback (e.g. "N1", "SW1A")
      r = await fetch(`https://api.postcodes.io/outcodes/${encodeURIComponent(compact)}`,{signal:AbortSignal.timeout(3000)});
      if (r.ok) {
        const j = await r.json();
        if (j?.result) return { lat: j.result.latitude, lng: j.result.longitude, label: j.result.outcode };
      }
    }
    // Town / city lookup
    const r = await fetch(`https://api.postcodes.io/places?q=${encodeURIComponent(trimmed)}&limit=1`,{signal:AbortSignal.timeout(3000)});
    if (r.ok) {
      const j = await r.json();
      if (j?.result?.[0]) return { lat: j.result[0].latitude, lng: j.result[0].longitude, label: j.result[0].name_1 };
    }
  } catch {
    // network errors — fall through to null and let the SQL filter cover it
  }
  return null;
}

function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function getRoomRents(rooms: unknown): number[] {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .map((room) => {
      if (!room || typeof room !== "object") return null;
      const value = Number((room as { rent_pcm?: unknown }).rent_pcm);
      return Number.isFinite(value) && value > 0 ? value : null;
    })
    .filter((value): value is number => value != null);
}

function withDisplayPrice<T extends { is_hmo?: boolean | null; price: number | null; price_qualifier?: string | null; rooms?: unknown }>(listing: T): T {
  if (listing.price_qualifier === "poa") return { ...listing, price: null };
  if (!listing.is_hmo || listing.price != null) return listing;
  const roomRents = getRoomRents(listing.rooms);
  if (!roomRents.length) return listing;
  const minRent = Math.min(...roomRents);
  const hasRange = roomRents.some((rent) => rent !== minRent);
  return {
    ...listing,
    price: minRent,
    price_qualifier: listing.price_qualifier ?? (hasRange ? "from" : null),
  };
}

async function signListingPhotoValue(supabaseAdmin: any, value: string | null | undefined, expires = 3600): Promise<string | null> {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return safeExternalUrl(value);
  const path = extractListingPhotoPath(value);
  if (!path) return null;

  try {
    const { data, error } = await supabaseAdmin.storage.from("listing-photos").createSignedUrl(path, expires);
    if (error || !data?.signedUrl) return value;
    return data.signedUrl;
  } catch {
    return value;
  }
}

async function signListingPhotos(
  supabaseAdmin: any,
  photos: unknown,
): Promise<Array<string | { url: string; room: string | null }>> {
  if (!Array.isArray(photos)) return [];

  return Promise.all(
    photos.map(async (photo) => {
      if (typeof photo === "string") {
        return (await signListingPhotoValue(supabaseAdmin, photo)) ?? "";
      }
      if (photo && typeof photo === "object" && "url" in photo) {
        const current = String((photo as { url: unknown }).url ?? "");
        return {
          url: (await signListingPhotoValue(supabaseAdmin, current)) ?? "",
          room: typeof (photo as { room?: unknown }).room === "string" ? (photo as { room?: string }).room ?? null : null,
        };
      }
      return "";
    }),
  ).then((items) => items.filter((item) => item !== ""));
}

export const fetchListings = createServerFn({ method: "GET" })
  .validator(z.object({
    page: z.number().int().min(1).max(MARKETPLACE_MAX_PAGE).optional(),
    q: z.string().trim().max(300).optional(),
    category: categorySchema,
    city: z.string().trim().max(80).optional(),
    postcode: z.string().max(20).optional(),
    radius_miles: z.number().min(0).max(100).optional(),
    property_type: propertyTypeSchema,
    features: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    epc_min: z.enum(["A", "B", "C", "D", "E"]).optional(),
    tenure: z.enum(["freehold", "leasehold", "share_of_freehold"]).optional(),
    min_price: z.number().finite().min(0).max(100_000_000).optional(),
    max_price: z.number().finite().min(0).max(100_000_000).optional(),
    beds: z.number().int().min(0).max(100).optional(),
    baths: z.number().int().min(0).max(100).optional(),
    receptions: z.number().int().min(0).max(100).optional(),
    min_sqft: z.number().finite().min(0).max(10_000_000).optional(),
    bills_included: z.boolean().optional(),
    furnished: z.string().optional(),
    available_from: z.string().optional(),
    sort: sortSchema,
    agency_id: z.string().uuid().optional(),
    bbox: z
      .object({ north: z.number().min(-90).max(90), south: z.number().min(-90).max(90), east: z.number().min(-180).max(180), west: z.number().min(-180).max(180) }).refine(validAreaBounds,"Invalid map bounds")
      .optional(),
    polygon: z
      .array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }))
      .min(3)
      .max(64)
      .refine(validAreaPolygon,"Invalid drawn area")
      .optional(),
  }).refine(v=>v.min_price===undefined||v.max_price===undefined||v.min_price<=v.max_price,"Minimum price exceeds maximum price").refine(v=>!(v.bbox&&v.polygon),"Choose one map area").optional())
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const {enforceRateLimit}=await import("./rate-limit.server");
    await enforceRateLimit("marketplace_search",120,600,undefined,true);
    const page=data?.page??1,size=data?.page===undefined?120:MARKETPLACE_PAGE_SIZE;
    const window=marketplacePageWindow(page,size);
    const cat=data?.category??"all";
    // Exact feature/geometry and embedded property checks still require a bounded candidate scan.
    const scan=!!(data?.features?.length||data?.bbox||data?.polygon?.length||((data?.radius_miles??0)>0&&(data?.city||data?.postcode))||cat==="commercial"||(data?.property_type&&data.property_type!=="any"));

    // Resolve search centroid from postcode or town
    let centroid: { lat: number; lng: number; label: string } | null = null;
    const radius = data?.radius_miles ?? 0;
    if (data?.postcode && radius > 0) centroid = await geocodeUK(data.postcode);
    else if (data?.city && radius > 0) centroid = await geocodeUK(data.city);
    if (radius>0&&(data?.postcode||data?.city)&&!centroid)throw new Error("Unable to resolve this location. Try without a radius.");

    let query = supabaseAdmin.from("listings")
      .select("id, slug, title, listing_type, purpose, price, price_qualifier, currency, bedrooms, bathrooms, receptions, city, postcode, latitude, longitude, cover_image, is_hmo, features, epc_rating, tenure, floor_area_sqft, status, agency_id, created_at, view_count, verified, photos_verified, last_verified_at, rooms, properties(property_type)",{count:"exact"})
      .in("status", ["published", "under_offer", "let_agreed"])
      .eq("marketplace_publish", true);
    if (cat === "sale") query = query.eq("purpose", "sale");
    else if (cat === "rent") query = query.eq("purpose", "rent").eq("is_hmo", false);
    else if (cat === "hmo") query = query.eq("is_hmo", true);
    else if (cat === "commercial") query = query.eq("properties.property_type", "commercial");

    if (data?.property_type && data.property_type !== "any") query = query.eq("properties.property_type", data.property_type);
    if (data?.city && !centroid) query = query.ilike("city", `%${literalMarketplaceTerm(data.city)}%`);
    if (data?.postcode && !centroid) {
      const compact=data.postcode.replace(/\s+/g,"").toUpperCase();
      if(!/^(?:GIR0AA|[A-Z]{1,2}\d[A-Z\d]?(?:\d[A-Z]{2})?)$/.test(compact))throw new Error("Enter a valid postcode or district.");
      if(/\d[A-Z]{2}$/.test(compact)){
        const spaced=compact.slice(0,-3)+" "+compact.slice(-3);
        query=query.or(`postcode.ilike.${spaced},postcode.ilike.${compact}`);
      }else{
        // Match a district boundary, not a prefix: LU1 is not LU10.
        query=query.ilike("postcode",`${compact} %`);
      }
    }
    if (data?.q) {
      const term = literalMarketplaceTerm(data.q);
      query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%,postcode.ilike.%${term}%,address.ilike.%${term}%`);
    }
    if (data?.min_price!==undefined) query = query.gte("price", data.min_price);
    if (data?.max_price!==undefined) query = query.lte("price", data.max_price);
    if(data?.min_price!==undefined||data?.max_price!==undefined)query=query.or("price_qualifier.is.null,price_qualifier.neq.poa");
    if (data?.beds) query = query.gte("bedrooms", data.beds);
    if (data?.baths) query = query.gte("bathrooms", data.baths);
    if (data?.receptions) query = query.gte("receptions", data.receptions);
    if (data?.min_sqft) query = query.gte("floor_area_sqft", data.min_sqft);
    if (data?.tenure) query = query.eq("tenure", data.tenure);
    if (data?.epc_min) {
      const bands = ["A", "B", "C", "D", "E"].slice(0, ["A", "B", "C", "D", "E"].indexOf(data.epc_min) + 1);
      query = query.in("epc_rating", bands);
    }
    if (data?.bills_included) query = query.eq("bills_included", true);
    if (data?.furnished) query = query.eq("furnished", data.furnished);
    if (data?.available_from) query = query.lte("available_from", data.available_from);
    if (data?.agency_id) query = query.eq("agency_id", data.agency_id);

    const sort = data?.sort ?? "newest";
    if (sort === "newest" || sort === "distance") query = query.order("created_at", { ascending: false });
    else if (sort === "price_asc") query = query.order("price", { ascending: true, nullsFirst: false });
    else if (sort === "price_desc") query = query.order("price", { ascending: false, nullsFirst: false });
    else if (sort === "beds_desc") query = query.order("bedrooms", { ascending: false, nullsFirst: false });

    if(data?.bbox){const b=data.bbox;query=query.gte("latitude",b.south).lte("latitude",b.north);if(b.west<=b.east)query=query.gte("longitude",b.west).lte("longitude",b.east);}
    if(data?.polygon?.length){const lats=data.polygon.map(p=>p.lat),lngs=data.polygon.map(p=>p.lng);query=query.gte("latitude",Math.min(...lats)).lte("latitude",Math.max(...lats)).gte("longitude",Math.min(...lngs)).lte("longitude",Math.max(...lngs));}
    if(centroid&&radius>0){const latPad=radius/68,cos=Math.max(.05,Math.cos(centroid.lat*Math.PI/180)),lngPad=radius/(68*cos);query=query.gte("latitude",centroid.lat-latPad).lte("latitude",centroid.lat+latPad).gte("longitude",centroid.lng-lngPad).lte("longitude",centroid.lng+lngPad);}
    query=query.order("id");
    const {data:rows,error,count}=await query.range(scan?0:window.from,scan?REFINED_CANDIDATE_LIMIT-1:window.to);
    if(error||count===null||!rows)throw new Error("Unable to verify matching public listings.");
    let listings=rows;
    if(!scan&&rows.length<Math.min(size,Math.max(0,count-window.from)))throw new Error("Search result changed or was capped. Refresh and try again.");

    // Match confirmed amenities exactly; "no parking" is not parking.
    if(cat==="commercial"||(data?.property_type&&data.property_type!=="any")) listings=listings.filter(l=>l.properties?.property_type===(cat==="commercial"?"commercial":data?.property_type));
    if (data?.features && data.features.length > 0) {
      const required = data.features;
      listings = listings.filter(l => hasMarketplaceFeatures(l.features, required));
    }

    // Both discovery and saved-search notifications use the same validated boundary predicate.
    if(data?.bbox){const bounds=data.bbox;listings=listings.filter(l=>searchAreaContains({kind:"viewport",bounds},l.latitude,l.longitude));}
    if(data?.polygon){const points=data.polygon;listings=listings.filter(l=>searchAreaContains({kind:"polygon",points},l.latitude,l.longitude));}

    // Distance filter + annotation
    const resolvedCentroid: { lat: number; lng: number; label: string } | null = centroid;
    let withDistance: (typeof listings[number] & { distance_miles: number | null })[] = listings.map((l) => ({ ...l, distance_miles: null }));
    if (centroid && radius > 0) {
      withDistance = listings
        .map((l) => {
          const lat = l.latitude != null ? Number(l.latitude) : null;
          const lng = l.longitude != null ? Number(l.longitude) : null;
          const distance_miles = lat != null && lng != null ? haversineMiles(centroid!, { lat, lng }) : null;
          return { ...l, distance_miles };
        })
        .filter((l) => l.distance_miles != null && (l.distance_miles as number) <= radius);
      if (sort === "distance") {
        withDistance.sort((a, b) => (a.distance_miles ?? 1e9) - (b.distance_miles ?? 1e9));
      }
    }
    const matchedCount=scan?withDistance.length:count;
    const candidateLimited=scan&&rows.length<count;
    const info=marketplacePageInfo({page,size,matches:matchedCount,limited:candidateLimited||(data?.page===undefined&&matchedCount>size),scanned:scan});
    const final=scan?withDistance.slice(window.from,window.to+1):withDistance;
    const hydrated = await Promise.all(
      final.map(async (listing) => {
        const withPrice = withDisplayPrice(listing);
        return {
          ...withPrice,
          cover_image: await signListingPhotoValue(supabaseAdmin, withPrice.cover_image),
        };
      }),
    );

    return {listings:hydrated,centroid:resolvedCentroid,...info};
  });

export const fetchMarketplaceMeta = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [totalResult, cityResult, agencyResult, featuredResult] = await Promise.all([
    supabaseAdmin.from("listings").select("id", { count: "exact", head: true }).in("status", ["published", "under_offer", "let_agreed"]).eq("marketplace_publish", true),
    supabaseAdmin.from("listings").select("city, cover_image").not("city", "is", null).in("status", ["published", "under_offer", "let_agreed"]).eq("marketplace_publish", true).limit(1000),
    supabaseAdmin.from("agencies").select("id", { count: "exact", head: true }).eq("is_published", true),
    supabaseAdmin.from("agencies").select("id, name, slug, logo_url, city").eq("is_published", true).limit(8),
  ]);
  if(totalResult.error||totalResult.count===null||cityResult.error||agencyResult.error||agencyResult.count===null||featuredResult.error)throw new Error("Marketplace information is temporarily unavailable.");
  const total=totalResult.count,agencyCount=agencyResult.count,featured=featuredResult.data;
  const cityRows = cityResult.data ?? [];
  const cityCount = new Set(cityRows.map((c) => (c.city ?? "").trim().toLowerCase()).filter(Boolean)).size;
  const counts = new Map<string, { name: string; count: number; cover: string | null }>();
  for (const r of cityRows) {
    const key = (r.city ?? "").trim();
    if (!key) continue;
    const k = key.toLowerCase();
    const entry = counts.get(k) ?? { name: key, count: 0, cover: null };
    entry.count += 1;
    if (!entry.cover && r.cover_image) entry.cover = r.cover_image;
    counts.set(k, entry);
  }
  const topCities = await Promise.all(
    Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map(async (city) => ({
        ...city,
        cover: await signListingPhotoValue(supabaseAdmin, city.cover),
      })),
  );
  return {
    total,
    cityCount,
    citySampleLimited:cityRows.length>=1000,
    agencyCount,
    featured: (featured ?? []).map((agency) => ({
      ...agency,
      logo_url: safeExternalUrl(agency.logo_url),
    })),
    topCities,
  };
});

// Private shortlist: verify the signed-in user's saved references with their RLS-scoped
// client before hydrating only fields already allowed in public marketplace results.
export const listSavedProperties=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(z.object({page:z.number().int().min(1).max(MARKETPLACE_MAX_PAGE),expected_user_id:z.string().uuid()}).strict())
 .handler(async({data,context})=>{
   assertSavedPropertyAccount(context.userId,data.expected_user_id);
   const window=marketplacePageWindow(data.page);
   const refs=await context.supabase.from("saved_listings").select("listing_id,created_at",{count:"exact"})
     .eq("user_id",context.userId).order("created_at",{ascending:false}).order("listing_id").range(window.from,window.to);
   if(refs.error||refs.count===null||!refs.data)throw new Error("Unable to verify your shortlist.");
   if(refs.data.length<Math.min(window.size,Math.max(0,refs.count-window.from)))throw new Error("Your shortlist changed. Refresh and try again.");
   const info=shortlistPageInfo(data.page,refs.count);
   if(!refs.data.length)return {...info,items:[],checkedAt:new Date().toISOString()};
   const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
   const rows=await supabaseAdmin.from("listings")
     .select("id,slug,title,listing_type,purpose,price,price_qualifier,currency,bedrooms,bathrooms,city,cover_image,is_hmo,created_at,verified,photos_verified,status,rooms,properties(property_type)")
     .in("id",refs.data.map(row=>row.listing_id)).eq("marketplace_publish",true).in("status",["published","under_offer","let_agreed"]);
   if(rows.error||!rows.data)throw new Error("Unable to verify current public listing details.");
   const published=await Promise.all(rows.data.map(async row=>{
     const {rooms:_rooms,properties,...listing}=withDisplayPrice(row);
     return {...listing,propertyType:properties?.property_type??null,cover_image:await signListingPhotoValue(supabaseAdmin,listing.cover_image)};
   }));
   return {...info,items:joinSavedProperties(refs.data,published),checkedAt:new Date().toISOString()};
 });

const savedListingInput=z.object({listing_id:z.string().uuid(),expected_user_id:z.string().uuid()}).strict();
export const getSavedPropertyState=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(savedListingInput)
 .handler(async({data,context})=>{
   assertSavedPropertyAccount(context.userId,data.expected_user_id);
   const row=await context.supabase.from("saved_listings").select("listing_id").eq("user_id",context.userId).eq("listing_id",data.listing_id).maybeSingle();
   if(row.error)throw new Error("Unable to verify saved property.");
   return {saved:!!row.data};
 });

export const setSavedProperty=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .validator(savedListingInput.extend({saved:z.boolean()}).strict())
 .handler(async({data,context})=>{
   assertSavedPropertyAccount(context.userId,data.expected_user_id);
   const db=context.supabase;
   const read=()=>db.from("saved_listings").select("listing_id").eq("user_id",context.userId).eq("listing_id",data.listing_id).maybeSingle();
   const before=await read();
   if(before.error)throw new Error("Unable to verify saved property.");
   if(!!before.data===data.saved)return {saved:data.saved};
   const {enforceRateLimit}=await import("./rate-limit.server");
   await enforceRateLimit("saved_property_change",120,600,context.userId,true);
   if(data.saved){
     const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
     const publicRow=await supabaseAdmin.from("listings").select("id").eq("id",data.listing_id).eq("marketplace_publish",true).in("status",["published","under_offer","let_agreed"]).maybeSingle();
     if(publicRow.error||!publicRow.data)throw new Error("This property is not currently publicly available.");
     const saved=await db.from("saved_listings").insert({listing_id:data.listing_id,user_id:context.userId});
     if(saved.error){const recovered=await read();if(recovered.error||!recovered.data)throw new Error("Unable to confirm saved property.");}
   }else{
     const removed=await db.from("saved_listings").delete().eq("user_id",context.userId).eq("listing_id",data.listing_id);
     if(removed.error)throw new Error("Unable to remove saved property.");
   }
   const result=await read();
   if(result.error||!!result.data!==data.saved)throw new Error("Unable to confirm shortlist change. Refresh and try again.");
   return {saved:data.saved};
 });

// Compare only current public listings; do not fetch private records, room data or contact details.
export const fetchComparisonListings = createServerFn({ method: "GET" })
  .validator(z.object({
    ids: z.array(z.string().uuid()).min(1).max(3),
  }).strict())
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ids = [...new Set(data.ids)];
    const { data: rows, error } = await supabaseAdmin.from("listings")
      .select("id,slug,title,listing_type,purpose,price,price_qualifier,currency,bedrooms,bathrooms,city,cover_image,is_hmo,epc_rating,tenure,floor_area_sqft,bills_included,furnished,status")
      .in("id", ids)
      .eq("marketplace_publish", true)
      .in("status", ["published", "under_offer", "let_agreed"]);
    if (error || !rows) throw new Error("Unable to verify selected listings.");
    const byId = new Map(rows.map(row => [row.id, row]));
    const listings = await Promise.all(ids.flatMap(id => {
      const row = byId.get(id);
      return row ? [async () => ({ ...row, price: row.price_qualifier === "poa" ? null : row.price,
        cover_image: await signListingPhotoValue(supabaseAdmin, row.cover_image) })] : [];
    }).map(resolve => resolve()));
    return { listings, unavailable: ids.filter(id => !byId.has(id)), checkedAt: new Date().toISOString() };
  });

export const fetchListing = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string() }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rawRow, error } = await supabaseAdmin.from("listings")
      .select("id, agency_id, slug, title, description, listing_type, status, price, price_qualifier, currency, bedrooms, bathrooms, receptions, address, city, postcode, latitude, longitude, cover_image, photos, features, is_hmo, bills_included, available_from, purpose, tenure, epc_rating, floor_area_sqft, council_tax_band, furnished, verified, photos_verified, floorplan_url, tour_url, rooms, view_count, properties(property_type, listing_purpose)")
      .eq("slug", data.slug)
      .eq("marketplace_publish", true)
      .in("status", ["published", "under_offer", "let_agreed"])
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!rawRow) return { listing: null, similar: [] };

    const { agency_id: agencyId, ...publicListing } = rawRow;
    const { data: agency } = agencyId
      ? await supabaseAdmin.from("agencies")
          .select("id, name, slug, logo_url, phone, email, website, city, verified, rating, review_count, languages, specialties")
          .eq("id", agencyId)
          .eq("is_published", true)
          .maybeSingle()
      : { data: null };
    const row = {
      ...withDisplayPrice(publicListing),
      floorplan_url: safeExternalUrl(publicListing.floorplan_url),
      tour_url: safeExternalUrl(publicListing.tour_url),
      agencies: agency
        ? {
            ...agency,
            logo_url: safeExternalUrl(agency.logo_url),
            website: safeExternalUrl(agency.website),
          }
        : null,
      cover_image: await signListingPhotoValue(supabaseAdmin, rawRow.cover_image),
      photos: await signListingPhotos(supabaseAdmin, rawRow.photos),
    };
    await supabaseAdmin.from("listings").update({ view_count: (row.view_count ?? 0) + 1 }).eq("id", row.id);

    let similarQ = supabaseAdmin.from("listings")
      .select("id, slug, title, listing_type, purpose, price, price_qualifier, currency, bedrooms, bathrooms, city, cover_image, is_hmo, created_at, verified, photos_verified, rooms")
      .in("status", ["published", "under_offer", "let_agreed"])
      .eq("marketplace_publish", true)
      .neq("id", row.id)
      .limit(6);
    if (row.city) similarQ = similarQ.eq("city", row.city);
    if (row.purpose) similarQ = similarQ.eq("purpose", row.purpose);
    const { data: similar } = await similarQ;
    const hydratedSimilar = await Promise.all(
      (similar ?? []).map(async (listing) => {
        const withPrice = withDisplayPrice(listing);
        return {
          ...withPrice,
          cover_image: await signListingPhotoValue(supabaseAdmin, withPrice.cover_image),
        };
      }),
    );
    return { listing: row, similar: hydratedSimilar };
  });

export const fetchAgencies = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("agencies")
    .select("id, name, slug, logo_url, description, city, cover_image, verified, rating, review_count, languages, specialties")
    .eq("is_published", true)
    .order("verified", { ascending: false })
    .order("rating", { ascending: false, nullsFirst: false })
    .order("name");
  if (error) throw new Error(error.message);
  const agencies = data ?? [];
  // Count live listings per agency
  const ids = agencies.map((a) => a.id);
  const counts: Record<string, number> = {};
  if (ids.length) {
    const { data: rows } = await supabaseAdmin.from("listings")
      .select("agency_id")
      .in("agency_id", ids)
      .in("status", ["published", "under_offer", "let_agreed"])
      .eq("marketplace_publish", true);
    for (const r of rows ?? []) {
      if (r.agency_id) counts[r.agency_id] = (counts[r.agency_id] ?? 0) + 1;
    }
  }
  return {
    agencies: agencies.map((a) => ({
      ...a,
      logo_url: safeExternalUrl(a.logo_url),
      cover_image: safeExternalUrl(a.cover_image),
      listing_count: counts[a.id] ?? 0,
    })),
  };
});

export const fetchAgency = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string() }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: agency } = await supabaseAdmin.from("agencies")
      .select("id, name, slug, logo_url, description, website, phone, email, address, city, postcode, cover_image, verified, rating, review_count, languages, specialties")
      .eq("slug", data.slug)
      .eq("is_published", true)
      .maybeSingle();
    if (!agency) return { agency: null, listings: [], stats: { total: 0, sale: 0, rent: 0, hmo: 0 } };
    const { data: listings } = await supabaseAdmin.from("listings")
      .select("id, slug, title, listing_type, purpose, price, price_qualifier, currency, bedrooms, bathrooms, city, cover_image, is_hmo, created_at, rooms")
      .eq("agency_id", agency.id)
      .in("status", ["published", "under_offer", "let_agreed"])
      .eq("marketplace_publish", true)
      .order("created_at", { ascending: false });
    const rows = await Promise.all(
      (listings ?? []).map(async (listing) => {
        const withPrice = withDisplayPrice(listing);
        return {
          ...withPrice,
          cover_image: await signListingPhotoValue(supabaseAdmin, withPrice.cover_image),
        };
      }),
    );
    const stats = {
      total: rows.length,
      sale: rows.filter((r) => r.purpose === "sale").length,
      rent: rows.filter((r) => r.purpose === "rent" && !r.is_hmo).length,
      hmo: rows.filter((r) => r.is_hmo).length,
    };
    return {
      agency: {
        ...agency,
        logo_url: safeExternalUrl(agency.logo_url),
        cover_image: safeExternalUrl(agency.cover_image),
        website: safeExternalUrl(agency.website),
      },
      listings: rows,
      stats,
    };
  });

export const submitLead = createServerFn({ method: "POST" })
  .validator(z.object({
    listing_id: z.string().uuid(),
    name: z.string().trim().min(1).max(199),
    email: z.string().trim().email().max(199).optional(),
    phone: z.string().trim().max(49).optional(),
    message: z.string().trim().max(4999).optional(),
  }).refine((value) => value.email || value.phone, {
    message: "Provide an email address or phone number",
  }))
  .handler(async ({ data }) => {
    const { enforceRateLimit } = await import("./rate-limit.server");
    await enforceRateLimit("submit_lead", 5, 600, undefined, true);
    const { normalizeContactNumber } = await import("./contact-links");
    const phone = data.phone ? normalizeContactNumber(data.phone) : null;
    if (data.phone && !phone) throw new Error("Enter a valid UK or international telephone number.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const listing = await getPublicListingRecipient(supabaseAdmin, data.listing_id);
    const { error } = await supabaseAdmin.from("leads").insert({
      listing_id: data.listing_id, name: data.name, email: data.email?.toLowerCase() ?? null,
      phone, message: data.message ?? null, source: "marketplace",
      agency_id: listing.agency_id, owner_id: listing.owner_id, branch_id: listing.branch_id,
    });
    if (error) throw new Error("Could not save your enquiry. Please try again.");
    return { ok: true };
  });

/** Resolve the public recipient on the server; never trust an agency/owner ID from the caller. */
export const submitCallbackRequest = createServerFn({ method: "POST" })
  .validator(z.object({
    target: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("listing"), listingId: z.string().uuid() }),
      z.object({ kind: z.literal("agency"), slug: z.string().trim().min(1).max(200) }),
    ]),
    name: z.string().trim().min(1).max(199),
    phone: z.string().trim().max(49),
    time: z.enum(["morning", "afternoon", "evening"]),
    message: z.string().trim().max(4000).default(""),
  }))
  .handler(async ({ data }) => {
    const { enforceRateLimit } = await import("./rate-limit.server");
    await enforceRateLimit("submit_lead", 5, 600, undefined, true);
    const { normalizeContactNumber, callbackMessage } = await import("./contact-links");
    const phone = normalizeContactNumber(data.phone);
    if (!phone) throw new Error("Enter a valid UK or international telephone number.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let recipient: { agency_id: string | null; owner_id?: string; listing_id?: string; branch_id?: string | null };
    if (data.target.kind === "listing") {
      const listing = await getPublicListingRecipient(supabaseAdmin, data.target.listingId);
      recipient = { ...listing, listing_id: data.target.listingId };
      if (listing.agency_id) {
        const { data: agency, error } = await supabaseAdmin.from("agencies")
          .select("id").eq("id", listing.agency_id).eq("is_published", true).maybeSingle();
        if (error || !agency) throw new Error("This agency is not available for callbacks.");
      }
    } else {
      const { data: agency, error } = await supabaseAdmin.from("agencies")
        .select("id").eq("slug", data.target.slug).eq("is_published", true).maybeSingle();
      if (error || !agency) throw new Error("This agency is not available for callbacks.");
      recipient = { agency_id: agency.id };
    }
    const { error } = await supabaseAdmin.from("leads").insert({
      ...recipient, name: data.name, phone, source: "callback",
      message: callbackMessage(data.time, data.message),
    });
    if (error) throw new Error("We could not save your callback request. Please try again.");
    return { ok: true };
  });

const contactTopicSchema = z.enum(CONTACT_TOPICS);

/** Server-owned intake for the public contact page. */
export const submitContactEnquiry = createServerFn({ method: "POST" })
  .validator(z.object({
    name: z.string().trim().min(2).max(199),
    email: z.string().trim().email().max(199),
    phone: z.string().trim().max(49).optional(),
    company: z.string().trim().max(199).optional(),
    topic: contactTopicSchema,
    message: z.string().trim().min(10).max(4000),
    website: z.string().max(0).optional(),
  }))
  .handler(async ({ data }) => {
    const { enforceRateLimit } = await import("./rate-limit.server");
    await enforceRateLimit("contact_enquiry", 3, 900, undefined, true);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const topic = CONTACT_TOPIC_LABELS[data.topic];
    const context = [
      `Topic: ${topic}`,
      data.company ? `Company: ${data.company}` : null,
      "",
      data.message,
    ].filter((value) => value !== null).join("\n");
    const { error } = await supabaseAdmin.from("leads").insert({
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone || null,
      source: "website_contact",
      message: context,
    });
    if (error) throw new Error("We could not send your message. Please try again.");
    return { ok: true };
  });

/** Server-owned intake for the valuation callback form. */
export const submitValuationEnquiry = createServerFn({ method: "POST" })
  .validator(z.object({
    name: z.string().trim().min(2).max(199),
    email: z.string().trim().email().max(199),
    phone: z.string().trim().max(49).optional(),
    postcode: z.string().trim().min(3).max(12),
    bedrooms: z.number().int().min(1).max(20),
    property_type: z.enum(["flat", "house", "hmo"]),
    condition: z.enum(["excellent", "good", "fair"]),
    purpose: z.enum(["sale", "rent"]),
    estimate: z.number().positive().max(999_999_999).optional(),
    website: z.string().max(0).optional(),
  }))
  .handler(async ({ data }) => {
    const { enforceRateLimit } = await import("./rate-limit.server");
    await enforceRateLimit("valuation_enquiry", 3, 900, undefined, true);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const message = [
      "Valuation callback requested",
      `${data.postcode.toUpperCase()} · ${data.bedrooms} bed ${data.property_type}`,
      `${data.condition} condition · for ${data.purpose}`,
      data.estimate
        ? `Provider estimate shown: £${Math.round(data.estimate).toLocaleString("en-GB")}${data.purpose === "rent" ? "/month" : ""}`
        : "Online estimate unavailable; manual appraisal requested",
    ].join("\n");
    const { error } = await supabaseAdmin.from("leads").insert({
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone || null,
      source: "valuation",
      message,
    });
    if (error) throw new Error("We could not book the valuation. Please try again.");
    return { ok: true };
  });

export const submitOffer = createServerFn({ method: "POST" })
  .validator(z.object({
    listing_id: z.string().uuid(),
    buyer_name: z.string().min(1).max(199),
    buyer_email: z.string().email().max(199).optional(),
    buyer_phone: z.string().max(49).optional(),
    amount: z.number().positive().max(999_999_999),
    financing: z.string().max(99).optional(),
    position_in_chain: z.number().int().min(0).max(20).optional(),
    notes: z.string().max(4999).optional(),
  }).refine((value) => value.buyer_email || value.buyer_phone, {
    message: "Provide an email address or phone number",
  }))
  .handler(async ({ data }) => {
    const { enforceRateLimit } = await import("./rate-limit.server");
    await enforceRateLimit("submit_offer", 5, 600, undefined, true);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const listing = await getPublicListingRecipient(supabaseAdmin, data.listing_id);
    const { error } = await supabaseAdmin.from("offers").insert({
      ...data,
      agency_id: listing.agency_id,
      owner_id: listing.owner_id,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

async function getPublicListingRecipient(
  supabaseAdmin: any,
  listingId: string,
): Promise<{ owner_id: string; agency_id: string | null; branch_id: string | null }> {
  const { data, error } = await supabaseAdmin.from("listings")
    .select("owner_id, agency_id, branch_id")
    .eq("id", listingId)
    .eq("marketplace_publish", true)
    .in("status", ["published", "under_offer", "let_agreed"])
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("This listing is no longer available");
  return data;
}
