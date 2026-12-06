import { Link } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bed, Bath, MapPin, Columns2 } from "lucide-react";
import { SaveListingButton } from "@/components/marketplace/SaveListingButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import { listingPriceDisplay } from "@/lib/marketplace-presentation";
import { ListingImage } from "@/components/ListingImage";

export type ListingCardData = {
  id: string;
  slug: string;
  title: string;
  listing_type: "sale" | "rent" | "room";
  purpose?: string | null;
  price: number | null;
  price_qualifier?: string | null;
  currency: string;
  bedrooms: number | null;
  bathrooms?: number | null;
  city: string | null;
  cover_image: string | null;
  is_hmo?: boolean;
  created_at?: string | null;
  verified?: boolean | null;
  photos_verified?: boolean | null;
};

const typeLabel: Record<string, string> = { sale: "For sale", rent: "To let", room: "HMO room" };

function isNew(created_at?: string | null) {
  if (!created_at) return false;
  const age = Date.now() - new Date(created_at).getTime();
  return Number.isFinite(age) && age >= 0 && age < 3 * 86400000;
}

export function ListingCard({ l, compare }: { l: ListingCardData; compare?:{selected:boolean;disabled:boolean;toggle:()=>void} }) {
  const display = listingPriceDisplay(l);
  const price = display.text;
  const suffix = display.amount!==null&&l.listing_type!=="sale"&&l.purpose!=="short_let" ? " pcm" : display.amount!==null&&l.purpose==="short_let"?" / night":"";
  const qualifier = l.price_qualifier && !["none","poa"].includes(l.price_qualifier) ? l.price_qualifier.replace(/_/g, " ") : null;

  return (
    <div className="group relative">
      <Link
        to="/marketplace/$slug"
        params={{ slug: l.slug }}
        aria-label={`View ${l.title}${l.city ? ` in ${l.city}` : ""}, ${price}${suffix}`}
        className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
      <Card className="overflow-hidden border-0 shadow-card hover:shadow-xl motion-safe:hover:-translate-y-0.5 motion-safe:transition-all">
        <div className="aspect-[4/3] bg-muted relative overflow-hidden">
          {l.cover_image ? (
            <ListingImage src={l.cover_image} alt={l.title} className="h-full w-full object-cover motion-safe:group-hover:scale-105 motion-safe:transition duration-500" />
          ) : (
            <div className="brand-gradient h-full w-full opacity-30" />
          )}
          <div className="absolute inset-x-0 top-0 p-3 flex items-start justify-between">
            <div className="flex flex-wrap gap-1.5">
              <Badge className="bg-card/95 text-foreground backdrop-blur border-0">{typeLabel[l.listing_type]}</Badge>
              {l.is_hmo && <Badge className="bg-accent text-accent-foreground border-0">HMO</Badge>}
            </div>
            <div className="flex flex-col items-end gap-1 pt-12">
              {isNew(l.created_at) && <Badge className="bg-success text-success-foreground border-0">New</Badge>}
              {l.verified && <VerifiedBadge kind="verified" />}
              {l.photos_verified && <VerifiedBadge kind="photos" />}
            </div>
          </div>
        </div>
        <CardContent className="p-4 space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <div className="text-lg font-bold">{price}<span className="text-sm font-normal text-muted-foreground">{suffix}</span></div>
            {qualifier && <span className="text-xs text-muted-foreground capitalize">{qualifier}</span>}
          </div>
          <div className="font-medium line-clamp-2 break-words">{l.title}</div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {l.city && <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="h-3 w-3 shrink-0" />{l.city}</span>}
            {l.bedrooms != null && <span className="inline-flex items-center gap-1"><Bed aria-hidden="true" className="h-3 w-3" />{l.bedrooms}<span className="sr-only"> bedrooms</span></span>}
            {l.bathrooms != null && <span className="inline-flex items-center gap-1"><Bath aria-hidden="true" className="h-3 w-3" />{l.bathrooms}<span className="sr-only"> bathrooms</span></span>}
          </div>
        </CardContent>
      </Card>
      </Link>
      <div className="absolute right-3 top-3 z-20 rounded-full bg-card/95 shadow-sm backdrop-blur">
        <SaveListingButton listingId={l.id} listingTitle={l.title} variant="ghost" size="icon" />
      </div>
      {compare&&<Button type="button" variant={compare.selected?"secondary":"outline"} className="mt-2 min-h-11 w-full gap-2" aria-pressed={compare.selected} disabled={compare.disabled&&!compare.selected} aria-label={(compare.selected?"Remove ":"Compare ")+l.title} onClick={compare.toggle}><Columns2 aria-hidden="true" className="h-4 w-4"/>{compare.selected?"Selected for comparison":"Compare property"}</Button>}
    </div>
  );
}
