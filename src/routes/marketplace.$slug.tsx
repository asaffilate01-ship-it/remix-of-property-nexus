import { createFileRoute, useParams, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { PublicHeader } from "@/components/PublicHeader";
import { PublicFooter } from "@/components/PublicFooter";
import { listingPriceDisplay } from "@/lib/marketplace-presentation";
import { ListingCard } from "@/components/ListingCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fetchListing, submitLead } from "@/lib/public.functions";
import { fetchNearby } from "@/lib/nearby.functions";
import { Bed, Bath, MapPin, Calendar, Ruler, Zap, Shield, ChevronLeft, ChevronRight, Share2, Mail, Globe, Calculator, Sparkles, Home, Building2, Star, GraduationCap, Train, ShoppingCart, Utensils, Trees, Dumbbell, X } from "lucide-react";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { ListingImage } from "@/components/ListingImage";
import { PhoneReveal } from "@/components/PhoneReveal";
import { normalizeContactNumber } from "@/lib/contact-links";
import { PropertyAreaChecks } from "@/components/PropertyAreaChecks";
import { GoogleListingsMap } from "@/components/GoogleListingsMap";
import { useEffect } from "react";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { SaveListingButton } from "@/components/marketplace/SaveListingButton";
import { OfferDialog } from "@/components/marketplace/OfferDialog";
import { siteUrl } from "@/lib/site-url";

function ListingError({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  return (
    <Shell>
      <div className="container mx-auto px-4 py-20 text-center">
        <h1 className="text-xl font-semibold tracking-tight">This listing didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Something went wrong. Try refreshing or browse other listings.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button onClick={() => { router.invalidate(); reset(); }} className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">Try again</button>
          <Link to="/marketplace" className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent">Browse marketplace</Link>
        </div>
      </div>
    </Shell>
  );
}

function ListingNotFound() {
  return (
    <Shell>
      <div className="container mx-auto px-4 py-20 text-center">
        <h1 className="text-xl font-semibold tracking-tight">Listing not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">We couldn't find that property. It may have been removed or the link might be incorrect.</p>
        <div className="mt-6">
          <Link to="/marketplace" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">Browse marketplace</Link>
        </div>
      </div>
    </Shell>
  );
}

function ListingSkeleton() {
  return (
    <Shell>
      <div className="container mx-auto px-4 pt-6">
        <div className="h-4 w-32 bg-muted rounded motion-safe:animate-pulse" />
      </div>
      <div className="container mx-auto px-4 mt-4">
        <div className="aspect-[16/9] rounded-2xl bg-muted animate-pulse" />
      </div>
      <div className="container mx-auto px-4 py-8 grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <div className="space-y-3">
            <div className="h-8 w-3/4 bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-5 w-1/2 bg-muted rounded motion-safe:animate-pulse" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-xl border bg-card p-3 space-y-2">
                <div className="h-4 w-4 bg-muted rounded motion-safe:animate-pulse" />
                <div className="h-3 w-12 bg-muted rounded motion-safe:animate-pulse" />
                <div className="h-5 w-16 bg-muted rounded motion-safe:animate-pulse" />
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <div className="h-4 w-full bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-4 w-5/6 bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-4 w-4/5 bg-muted rounded motion-safe:animate-pulse" />
          </div>
        </div>
        <aside className="space-y-4">
          <div className="rounded-xl border bg-card p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-muted animate-pulse" />
              <div className="space-y-2 flex-1">
                <div className="h-4 w-24 bg-muted rounded motion-safe:animate-pulse" />
                <div className="h-3 w-32 bg-muted rounded motion-safe:animate-pulse" />
              </div>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <div className="h-5 w-32 bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-9 w-full bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-9 w-full bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-20 w-full bg-muted rounded motion-safe:animate-pulse" />
            <div className="h-10 w-full bg-muted rounded motion-safe:animate-pulse" />
          </div>
        </aside>
      </div>
    </Shell>
  );
}

export const Route = createFileRoute("/marketplace/$slug")({
  loader: async ({ params }) => fetchListing({ data: { slug: params.slug } }),
  head: ({ params, loaderData }) => {
    const l = (loaderData as { listing?: { title?: string; description?: string; cover_image?: string; price?: number; price_qualifier?:string; currency?:string; city?: string; bedrooms?: number; purpose?: string;status?:string } } | undefined)?.listing;
    const url = siteUrl(`/marketplace/${params.slug}`);
    const display=l?listingPriceDisplay(l):null;
    const priceStr=display?.amount!==null&&display?.amount!==undefined?display.text:display?.explicitPoa?"POA":"";
    const headline = l?.title ? `${l.title}${l.city ? `, ${l.city}` : ""}` : "Listing";
    const title = l?.title ? `${headline}${priceStr ? ` — ${priceStr}` : ""} | Gabley` : "Listing — Gabley";
    const desc = l?.description?.slice(0, 155) ?? `${l?.bedrooms ?? ""} bed property ${l?.purpose === "sale" ? "for sale" : "to let"}${l?.city ? ` in ${l.city}` : ""} on Gabley.`;
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:type", content: "article" },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:url", content: url },
        ...(l?.cover_image ? [{ property: "og:image", content: l.cover_image }, { name: "twitter:image", content: l.cover_image }] : []),
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: desc },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: l ? [{
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: l.title,
          description: l.description,
          image: l.cover_image,
          offers: display?.amount!==null&&display?.amount!==undefined&&l.status==="published" ? { "@type": "Offer", price: display.amount, priceCurrency: display.currency, availability: "https://schema.org/InStock", url } : undefined,
        }),
      }] : [],
    };
  },
  errorComponent: ListingError,
  notFoundComponent: ListingNotFound,
  component: ListingDetail,
});

function fmt(n: number | null | undefined, currency = "GBP") {
  if (!n) return "POA";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(n));
}

function ListingDetail() {
  const { slug } = useParams({ from: "/marketplace/$slug" });
  const fn = useServerFn(fetchListing);
  const query = useQuery({ queryKey: ["listing", slug], queryFn: () => fn({ data: { slug } }) });
  const data = query.data as Awaited<ReturnType<typeof fn>> | undefined;
  const { isLoading } = query;
  if(query.isError)return <ListingError error={query.error} reset={()=>void query.refetch()}/>;

  if (isLoading) return <ListingSkeleton />;
  const l = data?.listing;
  if (!l) return <ListingNotFound />;

  const photos: string[] = Array.isArray(l.photos)
    ? (l.photos as unknown[])
        .map((p) => {
          if (typeof p === "string") return p;
          if (p && typeof p === "object" && "url" in (p as any)) return String((p as any).url);
          return null;
        })
        .filter((p): p is string => !!p)
    : [];
  const allPhotos = [l.cover_image, ...photos].filter((p): p is string => !!p);
  const features: string[] = Array.isArray(l.features) ? (l.features as unknown[]).filter((f): f is string => typeof f === "string") : [];
  const display=listingPriceDisplay(l);
  const price=display.text;
  const priceSuffix=display.amount===null?"":l.purpose==="short_let"?" / night":l.purpose==="rent"||l.listing_type==="room"?" pcm":"";
  const isSale = l.purpose === "sale";
  const isRent = l.purpose === "rent";
  const canEstimateMortgage=isSale&&display.amount!==null&&display.currency==="GBP";

  return (
    <Shell>
      <div className="container mx-auto px-4 pt-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link to="/marketplace" className="inline-flex items-center hover:text-foreground"><ChevronLeft className="h-4 w-4" />Back to results</Link>
        </div>
      </div>

      <Gallery photos={allPhotos} title={l.title} isHmo={!!l.is_hmo} purpose={l.purpose} />

      <article className="container mx-auto px-4 py-8 grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <header>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Badge className="bg-primary text-primary-foreground">{isSale ? "For sale" : isRent ? "To let" : l.listing_type}</Badge>
              {l.is_hmo && <Badge className="bg-accent text-accent-foreground">HMO</Badge>}
              {l.status !== "published" && <Badge variant="outline" className="capitalize">{l.status?.replace(/_/g, " ")}</Badge>}
              {l.epc_rating && <Badge variant="outline">EPC {l.epc_rating}</Badge>}
              {l.verified && <VerifiedBadge kind="verified" />}
              {l.photos_verified && <VerifiedBadge kind="photos" />}
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h1 className="text-3xl md:text-4xl font-bold tracking-tight">{l.title}</h1>
                <div className="text-muted-foreground mt-1 inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" />{[l.address, l.city, l.postcode].filter(Boolean).join(", ") || "Address on request"}
                </div>
              </div>
              <div className="text-right">
                <div className="text-3xl md:text-4xl font-bold text-primary">{price}<span className="text-base font-normal text-muted-foreground">{priceSuffix}</span></div>
                {l.price_qualifier && l.price_qualifier!=="poa" && <div className="text-xs text-muted-foreground capitalize">{l.price_qualifier.replace(/_/g, " ")}</div>}
              </div>
            </div>
          </header>

          <KeyFacts l={l} />

          <EpcGraph rating={l.epc_rating} />

          <Tabs defaultValue="overview">
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-auto">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="features">Features</TabsTrigger>
              {(l.floorplan_url || l.tour_url) && <TabsTrigger value="tour">Floorplan & tour</TabsTrigger>}
              {canEstimateMortgage && <TabsTrigger value="mortgage">Mortgage</TabsTrigger>}
              <TabsTrigger value="area">Area</TabsTrigger>
              <TabsTrigger value="nearby">Nearby</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="pt-4">
              {l.description ? (
                <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">{l.description}</p>
              ) : (
                <p className="text-muted-foreground">No description provided yet. Contact the agent for full details.</p>
              )}
            </TabsContent>
            <TabsContent value="features" className="pt-4">
              {features.length ? (
                <div className="flex flex-wrap gap-2">
                  {features.map((f, i) => <Badge key={i} variant="secondary" className="text-sm py-1.5 px-3 capitalize">{f}</Badge>)}
                </div>
              ) : <p className="text-muted-foreground">No features listed.</p>}
            </TabsContent>
            {(l.floorplan_url || l.tour_url) && (
              <TabsContent value="tour" className="pt-4 space-y-4">
                {l.tour_url && (
                  <div className="rounded-2xl overflow-hidden border bg-muted aspect-video">
                    <iframe
                      src={l.tour_url}
                      title="Virtual 360° tour"
                      className="w-full h-full"
                      allow="fullscreen; accelerometer; gyroscope; magnetometer; vr"
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                      referrerPolicy="no-referrer"
                      allowFullScreen
                      loading="lazy"
                    />
                  </div>
                )}
                {l.floorplan_url && (
                  <Dialog>
                    <DialogTrigger asChild>
                      <button className="block w-full rounded-2xl overflow-hidden border bg-card hover:shadow-card transition">
                        <img src={l.floorplan_url} alt={`${l.title} floorplan`} className="w-full h-auto" loading="lazy" />
                      </button>
                    </DialogTrigger>
                    <DialogContent className="max-w-5xl"><img src={l.floorplan_url} alt="" className="w-full h-auto rounded-md" /></DialogContent>
                  </Dialog>
                )}
                {!l.tour_url && !l.floorplan_url && (
                  <p className="text-muted-foreground">No tour or floorplan provided yet.</p>
                )}
              </TabsContent>
            )}
            {canEstimateMortgage && <TabsContent value="mortgage" className="pt-4"><MortgageEstimator price={Number(l.price ?? 0)} /></TabsContent>}
            <TabsContent value="area" className="space-y-4 pt-4">
              <AreaMap lat={l.latitude} lng={l.longitude} postcode={l.postcode} />
              <PropertyAreaChecks postcode={l.postcode} />
            </TabsContent>
            <TabsContent value="nearby" className="pt-4">
              <Nearby lat={l.latitude} lng={l.longitude} />
            </TabsContent>
          </Tabs>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {l.agencies && (
            <Card className="border-0 shadow-card">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-muted overflow-hidden shrink-0">
                    {l.agencies.logo_url ? <img src={l.agencies.logo_url} alt="" className="h-full w-full object-cover" /> : <Building2 className="h-6 w-6 m-3 text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-muted-foreground">Listed by</div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Link to="/agencies/$slug" params={{ slug: l.agencies.slug }} className="font-semibold hover:underline">{l.agencies.name}</Link>
                      {l.agencies.verified && <VerifiedBadge kind="agency" compact />}
                    </div>
                    {l.agencies.rating != null && (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-xs">
                        <Star className="h-3 w-3 fill-warning text-warning" />
                        <span className="font-medium">{Number(l.agencies.rating).toFixed(1)}</span>
                        <span className="text-muted-foreground">({l.agencies.review_count ?? 0} reviews)</span>
                      </div>
                    )}
                  </div>
                </div>
                <PhoneReveal
                  phone={l.agencies.phone}
                  email={l.agencies.email}
                  whatsapp={l.agencies.phone}
                  agencyName={l.agencies.name}
                  callbackTarget={{ kind: "listing", listingId: l.id }}
                  context={`Enquiry about "${l.title}" on Gabley.`}
                />
                {l.agencies.website && (
                  <a href={l.agencies.website} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary">
                    <Globe className="h-4 w-4" />Visit agency website
                  </a>
                )}
              </CardContent>
            </Card>
          )}
          <Card className="border-0 shadow-card">
            <CardContent className="p-4 grid grid-cols-2 gap-2">
              <SaveListingButton listingId={l.id} />
              {l.status==="published"&&<OfferDialog listingId={l.id} guidePrice={display.amount} purpose={l.purpose} />}
            </CardContent>
          </Card>
          <LeadForm listingId={l.id} />
          <ShareCard slug={slug} title={l.title} />
        </aside>
      </article>

      {data?.similar && data.similar.length > 0 && (
        <section className="container mx-auto px-4 pb-16">
          <div className="flex items-center gap-2 mb-4"><Sparkles className="h-4 w-4 text-accent" /><h2 className="text-xl font-semibold">Similar properties nearby</h2></div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.similar.slice(0, 3).map((s: any) => <ListingCard key={s.id} l={s as never} />)}
          </div>
        </section>
      )}

      <StickyEnquiryBar
        price={price}
        priceSuffix={priceSuffix}
        phone={l.agencies?.phone ?? null}
        agencyName={l.agencies?.name ?? "the agent"}
      />
    </Shell>
  );
}

const EPC_BANDS = [
  { band: "A", cls: "bg-[#008054]" },
  { band: "B", cls: "bg-[#19b459]" },
  { band: "C", cls: "bg-[#8dce46]" },
  { band: "D", cls: "bg-[#ffd500]" },
  { band: "E", cls: "bg-[#fcaa65]" },
  { band: "F", cls: "bg-[#ef8023]" },
  { band: "G", cls: "bg-[#e9153b]" },
] as const;

function EpcGraph({ rating }: { rating: string | null | undefined }) {
  if (!rating) return null;
  const current = rating.trim().toUpperCase().charAt(0);
  return (
    <section aria-labelledby="epc-heading" className="rounded-2xl border bg-card p-5">
      <h2 id="epc-heading" className="text-sm font-semibold mb-3">
        Energy performance (EPC)
      </h2>
      <div className="space-y-1.5">
        {EPC_BANDS.map((b, i) => {
          const active = b.band === current;
          return (
            <div key={b.band} className="flex items-center gap-3">
              <div
                className={`${b.cls} flex h-6 items-center justify-end rounded-sm px-2 text-[11px] font-bold text-white`}
                style={{ width: `${34 + i * 9}%` }}
              >
                {b.band}
              </div>
              {active && (
                <span className="rounded-md bg-foreground px-2 py-0.5 text-[11px] font-semibold text-background">
                  This property
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StickyEnquiryBar({
  price,
  priceSuffix,
  phone,
  agencyName,
}: {
  price: string;
  priceSuffix: string;
  phone: string | null;
  agencyName: string;
}) {
  const directPhone = normalizeContactNumber(phone);
  return (
    <div className="lg:hidden sticky bottom-0 z-40 border-t bg-background/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="container mx-auto flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-bold text-primary">
            {price}
            <span className="text-xs font-normal text-muted-foreground">{priceSuffix}</span>
          </div>
          <div className="truncate text-[11px] text-muted-foreground">{agencyName}</div>
        </div>
        {directPhone && (
          <Button asChild variant="outline" className="min-h-11">
            <a href={`tel:${directPhone}`} aria-label={`Call ${agencyName}`}>
              Call
            </a>
          </Button>
        )}
        <Button asChild className="min-h-11">
          <a href="#enquire">
            Enquire
          </a>
        </Button>
      </div>
    </div>
  );
}


function Gallery({ photos, title, isHmo, purpose }: { photos: string[]; title: string; isHmo: boolean; purpose: string | null }) {
  const [openAt, setOpenAt] = useState<number | null>(null);
  const main = photos[0];
  const thumbs = photos.slice(1, 5);
  if (!main) {
    return <div className="container mx-auto px-4 mt-4"><div className="aspect-[16/9] rounded-2xl brand-gradient opacity-30" /></div>;
  }
  return (
    <div className="container mx-auto px-4 mt-4">
      <div className="grid grid-cols-4 grid-rows-2 gap-2 h-[280px] md:h-[460px] rounded-2xl overflow-hidden">
        <button onClick={() => setOpenAt(0)} className="col-span-4 md:col-span-2 row-span-2 relative bg-muted group">
          <ListingImage src={main} alt={title} className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-500" />
          <div className="absolute inset-0 bg-gradient-to-t from-foreground/40 via-transparent to-transparent" />
          <div className="absolute top-3 left-3 flex gap-2">
            <Badge className="bg-card/95 text-foreground border-0">{purpose === "sale" ? "For sale" : "To let"}</Badge>
            {isHmo && <Badge className="bg-accent text-accent-foreground">HMO</Badge>}
          </div>
        </button>
        {[0, 1, 2, 3].map((i) => (
          <button key={i} onClick={() => thumbs[i] && setOpenAt(i + 1)} className="hidden md:block bg-muted relative group">
            {thumbs[i] ? <ListingImage src={thumbs[i]} alt="" className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-500" /> : <div className="h-full w-full brand-gradient opacity-20" />}
            {i === 3 && photos.length > 5 && <div className="absolute inset-0 bg-foreground/60 flex items-center justify-center text-background font-semibold">+{photos.length - 5} photos</div>}
          </button>
        ))}
      </div>
      <Lightbox photos={photos} index={openAt} onChange={setOpenAt} title={title} />
    </div>
  );
}

function Lightbox({ photos, index, onChange, title }: { photos: string[]; index: number | null; onChange: (i: number | null) => void; title: string }) {
  const open = index !== null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onChange(null);
      if (e.key === "ArrowLeft") onChange(((index ?? 0) - 1 + photos.length) % photos.length);
      if (e.key === "ArrowRight") onChange(((index ?? 0) + 1) % photos.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, index, photos.length, onChange]);

  if (!open || index === null) return null;
  const prev = () => onChange((index - 1 + photos.length) % photos.length);
  const next = () => onChange((index + 1) % photos.length);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onChange(null)}>
      <DialogContent className="max-w-6xl p-0 bg-background/95 border-0 [&>button]:hidden">
        <div className="relative">
          <ListingImage src={photos[index]} alt={`${title} – photo ${index + 1}`} className="w-full max-h-[85vh] object-contain rounded-md" />
          <button onClick={() => onChange(null)} className="absolute top-3 right-3 h-10 w-10 rounded-full bg-foreground/70 text-background hover:bg-foreground inline-flex items-center justify-center" aria-label="Close"><X className="h-5 w-5" /></button>
          {photos.length > 1 && (
            <>
              <button onClick={prev} className="absolute left-3 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-foreground/70 text-background hover:bg-foreground inline-flex items-center justify-center" aria-label="Previous"><ChevronLeft className="h-5 w-5" /></button>
              <button onClick={next} className="absolute right-3 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-foreground/70 text-background hover:bg-foreground inline-flex items-center justify-center" aria-label="Next"><ChevronRight className="h-5 w-5" /></button>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-foreground/70 text-background text-xs px-3 py-1">{index + 1} / {photos.length}</div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const NEARBY_META: Record<string, { label: string; Icon: typeof GraduationCap }> = {
  school: { label: "Schools", Icon: GraduationCap },
  transit: { label: "Transport", Icon: Train },
  supermarket: { label: "Supermarkets", Icon: ShoppingCart },
  restaurant: { label: "Restaurants & cafés", Icon: Utensils },
  park: { label: "Parks", Icon: Trees },
  gym: { label: "Gyms", Icon: Dumbbell },
};

function Nearby({ lat, lng }: { lat: number | null; lng: number | null }) {
  const fn = useServerFn(fetchNearby);
  const { data, isLoading } = useQuery({
    queryKey: ["nearby", lat, lng],
    queryFn: () => fn({ data: { lat: lat!, lng: lng!, radius_m: 1500 } }),
    enabled: lat != null && lng != null,
    staleTime: 5 * 60 * 1000,
  });

  if (lat == null || lng == null) return <p className="text-muted-foreground">Nearby places appear once a location is set.</p>;
  if (isLoading) return <div className="grid sm:grid-cols-2 gap-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-32 rounded-xl bg-muted animate-pulse" />)}</div>;

  const places = data?.places ?? [];
  if (!places.length) return <p className="text-muted-foreground">No nearby places returned for this location.</p>;

  const grouped = places.reduce<Record<string, typeof places>>((acc, p) => {
    (acc[p.category] ??= []).push(p);
    return acc;
  }, {});

  return (
    <div className="grid sm:grid-cols-2 gap-4">
      {Object.entries(grouped).map(([cat, items]) => {
        const meta = NEARBY_META[cat];
        if (!meta) return null;
        return (
          <Card key={cat} className="border-0 shadow-card">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3 font-semibold"><meta.Icon className="h-4 w-4 text-accent" />{meta.label}</div>
              <ul className="space-y-2">
                {items.slice(0, 4).map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{p.name}</div>
                      {p.rating != null && <div className="text-xs text-muted-foreground inline-flex items-center gap-1"><Star className="h-3 w-3 fill-warning text-warning" />{p.rating.toFixed(1)}</div>}
                    </div>
                    <div className="text-xs text-muted-foreground shrink-0">{p.distance_m < 1000 ? `${p.distance_m} m` : `${(p.distance_m / 1000).toFixed(1)} km`}</div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

type ListingRecord = {
  bedrooms: number | null; bathrooms: number | null; receptions: number | null;
  floor_area_sqft: number | null; epc_rating: string | null; tenure: string | null;
  furnished: string | null; council_tax_band: string | null; available_from: string | null;
  bills_included: boolean; properties?: { property_type?: string | null } | null;
};

function KeyFacts({ l }: { l: ListingRecord }) {
  const [units, setUnits] = useState<"sqft" | "sqm">("sqft");
  const area = l.floor_area_sqft != null
    ? units === "sqft"
      ? `${Number(l.floor_area_sqft).toLocaleString()} sq ft`
      : `${Math.round(Number(l.floor_area_sqft) * 0.092903).toLocaleString()} sq m`
    : null;

  const facts = [
    { icon: Bed, label: "Bedrooms", value: l.bedrooms?.toString() },
    { icon: Bath, label: "Bathrooms", value: l.bathrooms?.toString() },
    { icon: Home, label: "Receptions", value: l.receptions?.toString() },
    { icon: Ruler, label: "Floor area", value: area },
    { icon: Zap, label: "EPC rating", value: l.epc_rating },
    { icon: Shield, label: "Tenure", value: l.tenure?.replace(/_/g, " ") },
    { icon: Home, label: "Furnishing", value: l.furnished?.replace(/_/g, " ") },
    { icon: Building2, label: "Council tax", value: l.council_tax_band ? `Band ${l.council_tax_band}` : null },
    { icon: Calendar, label: "Available", value: l.available_from ? new Date(l.available_from).toLocaleDateString("en-GB") : null },
    { icon: Zap, label: "Bills", value: l.bills_included ? "Included" : null },
    { icon: Building2, label: "Type", value: l.properties?.property_type?.replace(/_/g, " ") },
  ].filter((f) => f.value);

  if (!facts.length) return null;
  return (
    <div className="space-y-3">
      {l.floor_area_sqft != null && (
        <div className="flex justify-end">
          <div className="inline-flex rounded-full border bg-muted p-0.5 text-xs">
            <button
              onClick={() => setUnits("sqft")}
              className={`px-3 py-1 rounded-full transition ${units === "sqft" ? "bg-card shadow-sm font-medium" : "text-muted-foreground"}`}
            >sq ft</button>
            <button
              onClick={() => setUnits("sqm")}
              className={`px-3 py-1 rounded-full transition ${units === "sqm" ? "bg-card shadow-sm font-medium" : "text-muted-foreground"}`}
            >sq m</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {facts.map((f, i) => (
          <div key={i} className="rounded-xl border bg-card p-3">
            <f.icon className="h-4 w-4 text-accent mb-1.5" />
            <div className="text-xs text-muted-foreground">{f.label}</div>
            <div className="font-semibold capitalize">{f.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MortgageEstimator({ price }: { price: number }) {
  const [deposit, setDeposit] = useState(Math.round(price * 0.1));
  const [term, setTerm] = useState(25);
  const [rate, setRate] = useState(4.5);
  const monthly = useMemo(() => {
    const principal = Math.max(0, price - deposit);
    const r = (rate / 100) / 12;
    const n = term * 12;
    if (r === 0) return principal / n;
    return (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  }, [price, deposit, term, rate]);

  return (
    <Card className="border-0 shadow-card bg-gradient-to-br from-primary/5 to-accent/5">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-center gap-2 font-semibold"><Calculator className="h-4 w-4 text-accent" /> Mortgage estimator</div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div><Label>Deposit (£)</Label><Input type="number" value={deposit} onChange={(e) => setDeposit(Number(e.target.value))} className="mt-1.5" /></div>
          <div><Label>Term (years)</Label><Input type="number" value={term} onChange={(e) => setTerm(Number(e.target.value))} className="mt-1.5" /></div>
          <div><Label>Rate (%)</Label><Input type="number" step="0.1" value={rate} onChange={(e) => setRate(Number(e.target.value))} className="mt-1.5" /></div>
        </div>
        <div className="rounded-xl bg-card border p-4 flex items-baseline justify-between">
          <div>
            <div className="text-xs text-muted-foreground">Estimated monthly payment</div>
            <div className="text-2xl font-bold">{fmt(monthly)}</div>
          </div>
          <div className="text-xs text-muted-foreground">Loan: {fmt(price - deposit)} · {Math.round((deposit / price) * 100)}% deposit</div>
        </div>
        <p className="text-xs text-muted-foreground">For guidance only. Your home may be repossessed if you do not keep up repayments on your mortgage.</p>
      </CardContent>
    </Card>
  );
}

function AreaMap({ lat, lng, postcode }: { lat: number | null; lng: number | null; postcode: string | null }) {
  if (lat == null || lng == null) {
    if (!postcode) return <p className="text-muted-foreground">Map will appear once the agent shares a location.</p>;
    const src = `https://www.google.com/maps?q=${encodeURIComponent(postcode)}&z=15&output=embed`;
    return (
      <div className="rounded-xl overflow-hidden border aspect-[16/10]">
        <iframe src={src} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="w-full h-full" title="Property location" />
      </div>
    );
  }
  return (
    <div className="rounded-xl overflow-hidden border aspect-[16/10]">
      <GoogleListingsMap listings={[{ id: "this", slug: "", title: "Property", city: null, price: null, currency: "GBP", latitude: lat, longitude: lng }]} />
    </div>
  );
}


function ShareCard({ slug, title }: { slug: string; title: string }) {
  const url = siteUrl("/marketplace/" + encodeURIComponent(slug));
  const whatsapp = "https://wa.me/?text=" + encodeURIComponent(title + "\n" + url);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("Link copied"); }
    catch { toast.error("Could not copy automatically. Select the link below."); }
  };
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; }
      catch (error) { if (error instanceof Error && error.name === "AbortError") return; }
    }
    await copy();
  };
  return <Card className="border-0 shadow-card"><CardContent className="space-y-3 p-4">
    <h2 className="font-medium">Share this property</h2>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="min-h-11" onClick={() => void share()}><Share2 className="mr-1 h-4 w-4"/>Share / copy</Button>
      <Button asChild variant="outline" className="min-h-11"><a href={whatsapp} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></Button>
    </div>
    <label className="block text-xs text-muted-foreground">Public listing link<Input readOnly value={url} className="mt-1 text-xs" onFocus={event => event.target.select()}/></label>
  </CardContent></Card>;
}

function LeadForm({ listingId }: { listingId: string }) {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("I'd like to arrange a viewing.");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const fn = useServerFn(submitLead);
  const submit = async () => {
    if (lock.current || !name.trim() || (!email.trim() && !phone.trim())) return;
    const normalPhone = phone.trim() ? normalizeContactNumber(phone) : null;
    if (phone.trim() && !normalPhone) { toast.error("Enter a valid UK or international telephone number."); return; }
    lock.current = true; setBusy(true);
    try {
      const result = await fn({ data: { listing_id: listingId, name: name.trim(), email: email.trim() || undefined, phone: normalPhone || undefined, message: message.trim() } });
      if (!result.ok) throw new Error("Enquiry not saved");
      toast.success("Your enquiry was saved for the listing recipient.");
      setName(""); setEmail(""); setPhone(""); setMessage("");
    } catch { toast.error("Could not save your enquiry. Check your connection and try again."); }
    finally { lock.current = false; setBusy(false); }
  };
  return <Card id="enquire" className="border-0 shadow-card scroll-mt-24"><CardContent className="p-5">
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <h2 className="font-semibold">Request a viewing</h2>
      <div className="space-y-2"><Label htmlFor="viewing-name">Name</Label><Input id="viewing-name" autoComplete="name" required maxLength={199} disabled={busy} value={name} onChange={event => setName(event.target.value)}/></div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="viewing-email">Email</Label><Input id="viewing-email" type="email" autoComplete="email" maxLength={199} disabled={busy} value={email} onChange={event => setEmail(event.target.value)}/></div>
        <div className="space-y-2"><Label htmlFor="viewing-phone">Phone</Label><Input id="viewing-phone" type="tel" autoComplete="tel" maxLength={49} disabled={busy} value={phone} onChange={event => setPhone(event.target.value)}/></div>
      </div>
      <p className="text-xs text-muted-foreground">Provide at least one contact method.</p>
      <div className="space-y-2"><Label htmlFor="viewing-message">Message</Label><Textarea id="viewing-message" rows={4} maxLength={4999} disabled={busy} value={message} onChange={event => setMessage(event.target.value)}/></div>
      <Button type="submit" className="min-h-11 w-full" disabled={busy || !name.trim() || (!email.trim() && !phone.trim())}>{busy ? "Saving…" : "Send enquiry"}</Button>
      <p className="text-xs text-muted-foreground">Your details are shared with the relevant listing recipient to respond to this request. This is not marketing consent or a confirmed viewing appointment.</p>
    </form>
  </CardContent></Card>;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (<div className="min-h-screen flex flex-col"><PublicHeader /><main className="flex-1">{children}</main><PublicFooter /></div>);
}
