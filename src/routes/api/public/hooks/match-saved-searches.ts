import { createFileRoute } from "@tanstack/react-router";
import { compileSavedSearchMatcher } from "@/lib/saved-search-matching";
import { authorizeCronRequest } from "@/lib/security.server";

// Scheduled worker: records newly published matches and queues a frequency-gated
// email digest. Web Push remains disabled until subscription/VAPID support exists.

type Criteria=Record<string,unknown>;
type ListingRow={id:string;slug:string;title:string;price:number|null;price_qualifier:string|null;city:string|null;created_at:string}&Record<string,unknown>;

export function savedSearchIsDue(frequency: string, lastNotifiedAt: string | null, now = Date.now()): boolean {
  if (!lastNotifiedAt || frequency === "instant") return true;
  const elapsed = now - new Date(lastNotifiedAt).getTime();
  if (!Number.isFinite(elapsed)) return true;
  if (frequency === "weekly") return elapsed >= 7 * 24 * 60 * 60 * 1_000;
  return elapsed >= 24 * 60 * 60 * 1_000;
}

export const Route = createFileRoute("/api/public/hooks/match-saved-searches")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = authorizeCronRequest(request);
        if (unauthorized) return unauthorized;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const searches: Pick<import("@/integrations/supabase/types").Database["public"]["Tables"]["saved_searches"]["Row"],"id"|"user_id"|"name"|"criteria"|"last_notified_at"|"frequency"|"alert_email"|"alert_push"|"polygon">[]=[];
        for(;;){
          const result=await supabaseAdmin.from("saved_searches")
            .select("id,user_id,name,criteria,last_notified_at,frequency,alert_email,alert_push,polygon")
            .or("alert_email.eq.true,alert_push.eq.true").order("id").range(searches.length,Math.min(searches.length+499,5000));
          if(result.error||!result.data)return Response.json({ok:false,error:"Saved searches are unavailable"},{status:503,headers:{"cache-control":"no-store"}});
          if(!result.data.length)break;
          searches.push(...result.data);
          if(searches.length>5000)return Response.json({ok:false,error:"Saved-search batch is too large"},{status:503,headers:{"cache-control":"no-store"}});
        }
        if (!searches?.length) {
          return Response.json({ ok: true, searches: 0, due: 0, inserted: 0, emails_queued: 0 });
        }

        const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000).toISOString();
        const listings: ListingRow[] = [];
        let listingErrorMessage: string | null = null;
        let truncated = false;
        const pageSize = 500;
        for (;;) {
          const { data: batch, error } = await supabaseAdmin
            .from("listings")
            .select("id, slug, title, price, price_qualifier, city, postcode, listing_type, purpose, bedrooms, bathrooms, receptions, floor_area_sqft, features, epc_rating, tenure, furnished, bills_included, available_from, description, address, is_hmo, latitude, longitude, created_at, properties(property_type)")
            .eq("marketplace_publish", true)
            .eq("status", "published")
            .gte("created_at", since)
            .order("created_at", { ascending: true }).order("id")
            .range(listings.length,Math.min(listings.length+pageSize-1,10000));
          if (error) {
            listingErrorMessage = error.message;
            break;
          }
          const pageRows = (batch ?? []) as unknown as ListingRow[];
          listings.push(...pageRows);
          if (!pageRows.length) break;
          if (listings.length>10000) {truncated=true;break;}
        }

        if (listingErrorMessage) {
          console.error("Saved-search worker could not load listings", listingErrorMessage);
          return Response.json({ ok: false, error: "Listings are unavailable" }, { status: 500 });
        }
        if (truncated) {
          console.error("Saved-search candidate limit reached; refusing to advance watermarks");
          return Response.json({ ok: false, error: "Saved-search batch is too large" }, { status: 503 });
        }

        const now = new Date();
        const notifiedAt = now.toISOString();
        let due = 0;
        let inserted = 0;
        let emailsQueued = 0;
        let emailFailures = 0;
        let pushSkipped = 0;
        let unsupportedSkipped=0;
        let writeFailures=0;
        const userEmailCache = new Map<string, string | null>();

        for (const search of searches) {
          if(!search.alert_email&&!search.alert_push)continue;
          const criteria=(search.criteria??{}) as Criteria;
          const matches=search.polygon?null:compileSavedSearchMatcher(criteria);
          if(!matches){unsupportedSkipped++;continue;}
          if (!savedSearchIsDue(search.frequency, search.last_notified_at, now.getTime())) continue;
          due += 1;

          const watermark = search.last_notified_at ?? "1970-01-01T00:00:00Z";
          const found = listings.filter((listing) =>
            (listing.created_at ?? "") > watermark && matches(listing));
          if (!found.length) continue;

          // Recheck current consent and criteria before queueing; this is not a
          // transactional opt-out guarantee, so delivery workers must still be audited.
          const current=await supabaseAdmin.from("saved_searches").select("criteria,polygon,alert_email,alert_push,last_notified_at,frequency").eq("id",search.id).eq("user_id",search.user_id).maybeSingle();
          if(current.error){writeFailures++;continue;}
          if(!current.data||!current.data.alert_email||current.data.polygon||JSON.stringify(current.data.criteria)!==JSON.stringify(search.criteria)||current.data.last_notified_at!==search.last_notified_at||current.data.frequency!==search.frequency)continue;
          const matchRows = found.map((listing) => ({
            saved_search_id: search.id,
            listing_id: listing.id,
            notified_at: notifiedAt,
          }));
          const { error: matchError, count } = await supabaseAdmin
            .from("saved_search_matches")
            .upsert(matchRows, {
              onConflict: "saved_search_id,listing_id",
              ignoreDuplicates: true,
              count: "exact",
            });
          if (matchError) {
            console.error("Saved-search worker could not record matches", { searchId: search.id, error: matchError.message });
            writeFailures++;
            continue;
          }
          inserted += count ?? matchRows.length;

          let canAdvanceWatermark = true;
          if (current.data.alert_email) {
            if (!userEmailCache.has(search.user_id)) {
              const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(search.user_id);
              userEmailCache.set(search.user_id, userError ? null : userData.user?.email ?? null);
            }
            const email = userEmailCache.get(search.user_id);
            if (!email) {
              console.error("Saved-search email recipient unavailable", { searchId: search.id });
              emailFailures += 1;
              canAdvanceWatermark=false;
            } else {
              const newest = found[found.length - 1];
              const { error: queueError } = await supabaseAdmin.rpc("enqueue_email", {
                queue_name: "transactional_emails",
                template_name: "saved-search-matches",
                recipient_email: email,
                template_data: {
                  search_name: search.name || "your saved search",
                  listing_count: found.length,
                  listings: found.slice(0, 20).map((listing) => ({
                    title: listing.title,
                    city: listing.city,
                    price: listing.price_qualifier==="poa"?null:listing.price,
                    path: `/marketplace/${encodeURIComponent(listing.slug)}`,
                  })),
                },
                idempotency_key: `saved-search:${search.id}:${newest.id}`,
              });
              if (queueError) {
                console.error("Saved-search email could not be queued", { searchId: search.id, error: queueError.message });
                emailFailures += 1;
                canAdvanceWatermark = false;
              } else {
                emailsQueued += 1;
              }
            }
          }
          if (current.data.alert_push) {pushSkipped += 1;}

          if (canAdvanceWatermark) {
            const baseUpdate=supabaseAdmin.from("saved_searches").update({last_notified_at:notifiedAt}).eq("id",search.id).eq("user_id",search.user_id).eq("alert_email",true);
            const updated=await (search.last_notified_at===null?baseUpdate.is("last_notified_at",null):baseUpdate.eq("last_notified_at",search.last_notified_at)).select("id").maybeSingle();
            if(updated.error||!updated.data)writeFailures++;
          }
        }

        return Response.json(
          {
            ok: emailFailures === 0 && writeFailures===0,
            searches: searches.length,
            due,
            candidates: listings.length,
            inserted,
            emails_queued: emailsQueued,
            email_failures: emailFailures,
            push_skipped: pushSkipped,
            unsupported_skipped:unsupportedSkipped,
            write_failures:writeFailures,
          },
          { status: emailFailures > 0 || writeFailures>0 ? 207 : 200, headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
