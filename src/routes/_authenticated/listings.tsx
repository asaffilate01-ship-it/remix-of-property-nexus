import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { collectPages } from "@/lib/portfolio-summary";
import { canToggleListingPublication, listingStatusAfterEdit, listingPrice, listingPublicationError, isPublicMarketplaceListing } from "@/lib/listing-release";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { ListingPortalFeeds } from "@/components/marketplace/ListingPortalFeeds";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Plus,
  Tag,
  ExternalLink,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Globe,
  Printer,
  Building2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { ListingImage } from "@/components/ListingImage";

type Listing = {
  id: string;
  owner_id: string;
  slug: string;
  title: string;
  description: string | null;
  listing_type: "sale" | "rent" | "room";
  purpose: "sale" | "rent";
  status: string;
  price: number | null;
  price_qualifier: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  receptions: number | null;
  city: string | null;
  postcode: string | null;
  address: string | null;
  cover_image: string | null;
  photos: unknown;
  features: unknown;
  is_hmo: boolean;
  bills_included: boolean;
  marketplace_publish: boolean;
  website_publish: boolean;
  available_from: string | null;
  epc_rating: string | null;
  tenure: string | null;
  floor_area_sqft: number | null;
  council_tax_band: string | null;
  furnished: string | null;
  agency_id: string | null;
  property_id: string | null;
  view_count: number;
  updated_at: string;
  latitude: number | null;
  longitude: number | null;
  rooms?: unknown;
  compliance?: unknown;
};

type PropertyOption = {
  id: string;
  owner_id: string;
  agency_id: string | null;
  latitude: number | null;
  longitude: number | null;
  title: string;
  address: string | null;
  city: string | null;
  postcode: string | null;
  property_type: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  is_hmo: boolean;
  listing_purpose: string;
  description: string | null;
  epc_rating: string | null;
  tenure: string | null;
  furnished: string | null;
  council_tax_band: string | null;
  floor_area_sqft: number | null;
  bills_included: boolean;
  available_from: string | null;
  cover_image: string | null;
  photos: unknown;
  features: unknown;
  compliance: unknown;
  price: number | null;
  price_qualifier: string | null;
  nightly_rate: number | null;
};

const empty = {
  id: undefined as string | undefined,
  property_id: "",
  title_override: "",
  description_override: "",
  price: "",
  price_qualifier: "none",
  agency_id: "",
  marketplace_publish: true,
  website_publish: true,
  publish: false,
  original_status: undefined as string | undefined,
  version: undefined as string | undefined,
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) +
  "-" +
  Math.random().toString(36).slice(2, 7);

export const Route = createFileRoute("/_authenticated/listings")({
  head: () => ({ meta: [{ title: "Listings — Gabley" }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } =>
    search.new === true || search.new === "true" ? { new: true } : {},
  component: ListingsRoute,
});

type Form = typeof empty;
type StatusFilter = "all" | "published" | "draft";

function ListingsRoute() {
  const { user } = Route.useRouteContext();
  return <ListingsPage key={user.id} userId={user.id} />;
}

function ListingsPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_authenticated/listings" });
  const [rows, setRows] = useState<Listing[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [agencies, setAgencies] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(empty);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [updating, setUpdating] = useState(false);
  const writeLock = useRef(false);
  const loadVersion = useRef(0);
  const formRef = useRef<Form>(empty);

  const updateForm: React.Dispatch<React.SetStateAction<Form>> = (next) => {
    setForm((prev) => {
      const resolved = typeof next === "function" ? (next as (prev: Form) => Form)(prev) : next;
      formRef.current = resolved;
      return resolved;
    });
  };

  useEffect(() => {
    if (search.new) {
      updateForm(empty);
      setOpen(true);
    }
  }, [search.new]);

  const onListingDialogChange = (nextOpen: boolean) => {
    if (writeLock.current && !nextOpen) return;
    setOpen(nextOpen);
    if (!nextOpen && search.new) {
      void navigate({ to: "/listings", search: {}, replace: true });
    }
  };

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setLoadError(false);
    try {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || u.user?.id !== userId) throw new Error("Account unavailable");
      const [owned, memberships] = await Promise.all([
        collectPages((from, to) => supabase.from("agencies").select("id,name").eq("owner_id", userId).order("id").range(from, to)),
        collectPages((from, to) => supabase.from("agency_members").select("agency_id").eq("user_id", userId).order("agency_id").range(from, to)),
      ]);
      const memberIds = [...new Set(memberships.map(row => row.agency_id).filter(Boolean))];
      const memberAgencies = (await Promise.all(Array.from({ length: Math.ceil(memberIds.length / 50) }, (_, i) =>
        collectPages((from, to) => supabase.from("agencies").select("id,name").in("id", memberIds.slice(i * 50, (i + 1) * 50)).order("id").range(from, to))
      ))).flat();
      const managed = [...new Map([...owned, ...memberAgencies].map(row => [row.id, row])).values()];
      const managedIds = new Set(managed.map(row => row.id));
      const managedArray = [...managedIds];
      const scopes: Array<string[] | null> = [null, ...Array.from({ length: Math.ceil(managedArray.length / 50) }, (_, i) => managedArray.slice(i * 50, (i + 1) * 50))];
      const [listingGroups, propertyGroups] = await Promise.all([
        Promise.all(scopes.map(scope => collectPages((from, to) => {
          const q = supabase.from("listings").select("*");
          return (scope ? q.in("agency_id", scope) : q.eq("owner_id", userId))
            .order("created_at", { ascending: false }).order("id").range(from, to);
        }))),
        Promise.all(scopes.map(scope => collectPages((from, to) => {
          const q = supabase.from("properties").select("id,owner_id,agency_id,title,address,city,postcode,property_type,bedrooms,bathrooms,is_hmo,listing_purpose,description,epc_rating,tenure,furnished,council_tax_band,floor_area_sqft,bills_included,available_from,cover_image,photos,features,compliance,price,price_qualifier,nightly_rate,latitude,longitude,created_at");
          return (scope ? q.in("agency_id", scope) : q.eq("owner_id", userId))
            .order("created_at", { ascending: false }).order("id").range(from, to);
        }))),
      ]);
      if (version !== loadVersion.current) return;
      const uniqueRecent = <T extends { id: string; created_at: string },>(groups: T[][]) =>
        [...new Map(groups.flat().map(row => [row.id, row])).values()]
          .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
      setAgencies(managed);
      setRows(uniqueRecent(listingGroups) as Listing[]);
      setProperties(uniqueRecent(propertyGroups) as PropertyOption[]);
    } catch {
      if (version !== loadVersion.current) return;
      setRows([]);
      setAgencies([]);
      setProperties([]);
      setLoadError(true);
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
    const refresh = () => { if (!writeLock.current) void load(); };
    window.addEventListener("focus", refresh);
    return () => { loadVersion.current++; window.removeEventListener("focus", refresh); };
  }, [load]);

  const agencyKey = agencies.map(a => a.id).sort().join(",");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!writeLock.current) void load(); }, 400);
    };
    const channel = supabase.channel(`listings:${userId}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "listings", filter: `owner_id=eq.${userId}` }, refresh);
    for (const agencyId of agencyKey.split(",").filter(Boolean)) {
      channel.on("postgres_changes", { event: "*", schema: "public", table: "listings", filter: `agency_id=eq.${agencyId}` }, refresh);
    }
    channel.subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [load, userId, agencyKey]);

  const openNew = () => {
    updateForm(empty);
    setOpen(true);
  };
  const openEdit = (l: Listing) => {
    updateForm({
      id: l.id,
      property_id: l.property_id ?? "",
      title_override: l.title ?? "",
      description_override: l.description ?? "",
      price: l.price?.toString() ?? "",
      price_qualifier: l.price_qualifier ?? "none",
      agency_id: l.agency_id ?? "",
      marketplace_publish: l.marketplace_publish,
      website_publish: l.website_publish ?? true,
      publish: l.status === "published",
      original_status: l.status,
      version: l.updated_at,
    });
    setOpen(true);
  };

  const save = async () => {
    if (writeLock.current || loading || loadError) return;
    const f = formRef.current;
    if (!f.property_id) return toast.error("Select a property");
    const prop = properties.find(p => p.id === f.property_id);
    if (!prop) return toast.error("Property unavailable");
    const existing = rows.find(row => row.id === f.id);
    if ((!existing || existing.property_id !== prop.id) && rows.some(row => row.property_id === prop.id && row.id !== f.id)) return toast.error("A listing already exists for this property.");
    const agencyId = f.agency_id || prop.agency_id || null;
    if ((agencyId && !agencies.some(a => a.id === agencyId)) || (prop.agency_id && agencyId !== prop.agency_id)) return toast.error("Select the property's authorised agency.");
    writeLock.current = true;
    setSaving(true);
    try {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || u.user?.id !== userId) throw new Error("Account unavailable");
      const purpose: "sale" | "rent" = prop.listing_purpose === "sale" ? "sale" : "rent";
      const listing_type: "sale" | "rent" | "room" = prop.is_hmo ? "room" : purpose;
      const defaultPrice = prop.listing_purpose === "short_let" ? prop.nightly_rate : prop.price;
      const qualifier = f.price_qualifier === "none" ? null : f.price_qualifier;
      if (qualifier && !["asking", "offers_over", "offers_in_region", "guide_price", "poa", "fixed"].includes(qualifier)) throw new Error("Select a valid price qualifier.");
      const finalPrice = listingPrice(f.price, defaultPrice, qualifier);
      const status = listingStatusAfterEdit(f.original_status, f.publish);
      const title = (f.title_override || prop.title || "").trim();
      if (!title) throw new Error("A listing title is required.");
      const validation = listingPublicationError({ status, title, price: finalPrice, qualifier, marketplace: f.marketplace_publish, website: f.website_publish });
      if (validation) throw new Error(validation);
    const payload: any = {
      property_id: prop.id,
      title,
      description: f.description_override || prop.description,
      listing_type,
      purpose,
      status,
      price: finalPrice,
      price_qualifier: qualifier,
      address: prop.address,
      city: prop.city,
      postcode: prop.postcode,
      bedrooms: prop.bedrooms,
      bathrooms: prop.bathrooms,
      is_hmo: prop.is_hmo,
      bills_included: prop.bills_included,
      features: (prop.features ?? []) as any,
      photos: (prop.photos ?? []) as any,
      cover_image: prop.cover_image,
      epc_rating: prop.epc_rating,
      tenure: prop.tenure as any,
      furnished: prop.furnished,
      council_tax_band: prop.council_tax_band,
      floor_area_sqft: prop.floor_area_sqft,
      available_from: prop.available_from,
      compliance: (prop.compliance ?? {}) as any,
      marketplace_publish: f.marketplace_publish,
      website_publish: f.website_publish,
      agency_id: agencyId,
      latitude: null,
      longitude: null,
    };
      const validPoint = (lat: unknown, lng: unknown): boolean =>
        typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
      const postcode = (prop.postcode ?? "").trim().toUpperCase().replace(/\s/g, "");
      if (validPoint(prop.latitude, prop.longitude)) {
        payload.latitude = prop.latitude;
        payload.longitude = prop.longitude;
      } else if (existing && postcode && postcode === (existing.postcode ?? "").toUpperCase().replace(/\s/g, "") && validPoint(existing.latitude, existing.longitude)) {
        payload.latitude = existing.latitude;
        payload.longitude = existing.longitude;
      } else if (postcode) {
        // Retain the existing postcode geocoding feature, but only
        // when a recorded point is unavailable. Failure must not block saving.
        try {
          const response = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, { signal: AbortSignal.timeout(3500) });
          if (response.ok) {
            const result = (await response.json())?.result;
            if (validPoint(result?.latitude, result?.longitude)) {
              payload.latitude = result.latitude;
              payload.longitude = result.longitude;
            }
          }
        } catch { /* geocoding unavailable */ }
      }
      if (f.id && !f.version) throw new Error("Listing version unavailable. Reopen the listing.");
      const result = f.id
        ? await supabase.from("listings").update(payload).eq("id", f.id).eq("updated_at", f.version!).select("id").maybeSingle()
        : await supabase.from("listings").insert({ ...payload, owner_id: userId, slug: slugify(title) }).select("id").maybeSingle();
      if (result.error || !result.data) throw new Error("Listing changed or could not be saved. Refresh and try again.");
      toast.success(f.id ? "Listing updated" : "Listing created");
      setOpen(false);
      updateForm(empty);
      if (search.new) void navigate({ to: "/listings", search: {}, replace: true });
      setFilter("all");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save listing.");
    } finally {
      writeLock.current = false;
      setSaving(false);
    }
  };

  const mutateListing = async (l: Listing, patch: { status?: "draft" | "published"; marketplace_publish?: boolean } | null, message: string) => {
    if (writeLock.current || loading || loadError) return;
    writeLock.current = true;
    setUpdating(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || auth.user?.id !== userId) throw new Error("Account unavailable");
      const result = patch
        ? await supabase.from("listings").update(patch).eq("id", l.id).eq("updated_at", l.updated_at).select("id").maybeSingle()
        : await supabase.from("listings").delete().eq("id", l.id).eq("updated_at", l.updated_at).select("id").maybeSingle();
      if (result.error || !result.data) throw new Error("Listing changed or could not be updated.");
      toast.success(message);
    } catch {
      toast.error("Listing changed or could not be updated. Review the refreshed list.");
    } finally {
      await load();
      writeLock.current = false;
      setUpdating(false);
    }
  };

  const togglePublish = async (l: Listing) => {
    if (!canToggleListingPublication(l.status)) return;
    const next = l.status === "published" ? "draft" : "published";
    if (next === "published" && !l.property_id) return toast.error("Link a property before publishing.");
    const validation = listingPublicationError({ status: next, title: l.title, price: l.price, qualifier: l.price_qualifier, marketplace: l.marketplace_publish, website: l.website_publish });
    if (validation) return toast.error(validation);
    await mutateListing(l, { status: next }, next === "published" ? "Published" : "Unpublished");
  };

  const toggleMarketplace = async (l: Listing) => {
    const enabled = !l.marketplace_publish;
    if (l.status === "published" && !enabled && !l.website_publish) return toast.error("Unpublish the listing before disabling its last publication channel.");
    await mutateListing(l, { marketplace_publish: enabled }, enabled ? "Marketplace channel enabled" : "Marketplace channel disabled");
  };

  const filtered = rows.filter((l) => (filter === "all" ? true : l.status === filter));
  const usedPropertyIds = new Set(rows.map((r) => r.property_id).filter(Boolean) as string[]);
  const currentPropertyId = rows.find(row => row.id === form.id)?.property_id;
  const availableProps = properties.filter(p => !usedPropertyIds.has(p.id) || p.id === currentPropertyId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Listings"
        description="Pick a property and publish it to the Gabley marketplace and/or your own agency website."
        actions={
          <Dialog open={open} onOpenChange={onListingDialogChange}>
            <DialogTrigger asChild>
              <Button onClick={openNew} disabled={loading || loadError || saving || updating} className="min-h-11">
                <Plus className="mr-2 h-4 w-4" /> New listing
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{form.id ? "Edit listing" : "New listing"}</DialogTitle>
              </DialogHeader>
              <ListingForm
                form={form}
                setForm={updateForm}
                properties={availableProps}
                agencies={agencies}
              />
              <DialogFooter>
                <Button onClick={save} disabled={!form.property_id || saving || updating || loading || loadError}>
                  {saving ? "Saving…" : form.id ? "Save changes" : "Create listing"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="flex justify-end"><Button variant="outline" className="min-h-11" disabled={loading || saving || updating} onClick={() => void load()}>Refresh listings</Button></div>
      {!loading && !loadError && properties.length === 0 && (
        <Card className="border-dashed border-2 bg-transparent">
          <CardContent className="p-8 text-center text-muted-foreground">
            <Building2 className="mx-auto h-10 w-10 mb-3 opacity-40" />
            <div className="mb-3">You need a property before creating a listing.</div>
            <Button asChild>
              <Link to="/properties">Add a property first</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs value={filter} onValueChange={(v) => setFilter(v as StatusFilter)}>
        <TabsList className="grid w-full grid-cols-3 h-auto min-h-11 sm:inline-flex sm:w-auto">
          <TabsTrigger value="all">All {!loading && !loadError && `(${rows.length})`}</TabsTrigger>
          <TabsTrigger value="published">
            Published {!loading && !loadError && `(${rows.filter(r => r.status === "published").length})`}
          </TabsTrigger>
          <TabsTrigger value="draft">
            Drafts {!loading && !loadError && `(${rows.filter(r => r.status === "draft").length})`}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {loading ? <div role="status" className="rounded-xl border p-6 text-sm text-muted-foreground">Loading your listings…</div> : loadError ? <Card role="alert"><CardContent className="space-y-3 p-6"><p>Unable to verify your listings and properties.</p><Button onClick={() => void load()}>Try again</Button></CardContent></Card> : filtered.length === 0 ? (
        <Card className="border-dashed border-2 bg-transparent">
          <CardContent className="p-12 text-center text-muted-foreground">
            <Tag className="mx-auto h-10 w-10 mb-3 opacity-40" />
            <div>{rows.length ? "No listings match this status." : "No listings yet. Create your first one."}</div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((l) => (
            <Card key={l.id} className="border-0 shadow-card overflow-hidden">
              <div className="aspect-[16/10] bg-muted relative">
                {l.cover_image && (
                  <ListingImage src={l.cover_image} alt="" className="h-full w-full object-cover" />
                )}
                <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
                  <Badge variant="secondary" className="capitalize">
                    {l.purpose}
                  </Badge>
                  <Badge variant={l.status === "published" ? "default" : "outline"}>
                    {l.status}
                  </Badge>
                  {l.is_hmo && <Badge className="bg-accent text-accent-foreground">HMO</Badge>}
                </div>
                <div className="absolute top-2 right-2 flex flex-col gap-1 items-end">
                  {!l.marketplace_publish && (
                    <Badge variant="outline" className="bg-card/90 backdrop-blur">
                      <EyeOff className="h-3 w-3 mr-1" />
                      Off marketplace
                    </Badge>
                  )}
                  {l.website_publish === false && (
                    <Badge variant="outline" className="bg-card/90 backdrop-blur">
                      <EyeOff className="h-3 w-3 mr-1" />
                      Off website
                    </Badge>
                  )}
                </div>
              </div>
              <CardContent className="p-4 space-y-2">
                <div className="font-semibold line-clamp-2 break-words">{l.title}</div>
                <div className="text-sm text-muted-foreground">
                  {l.city ?? "—"} {l.price_qualifier === "poa" ? " · POA" : l.price != null ? ` · £${Number(l.price).toLocaleString("en-GB")}` : " · Price not recorded"}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
                    <Eye className="h-3 w-3" />
                    {l.view_count}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {isPublicMarketplaceListing(l.status, l.marketplace_publish) && (
                      <Button
                        asChild
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11"
                        title="View public page" aria-label="View public page"
                      >
                        <Link to="/marketplace/$slug" params={{ slug: l.slug }}>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-11 w-11"
                      title={
                        l.marketplace_publish ? "Hide from marketplace" : "Show on marketplace"
                      }
                      aria-label={l.marketplace_publish ? "Disable marketplace channel" : "Enable marketplace channel"}
                      disabled={saving || updating}
                      onClick={() => toggleMarketplace(l)}
                    >
                      <Globe
                        className={`h-3.5 w-3.5 ${l.marketplace_publish ? "text-primary" : "text-muted-foreground"}`}
                      />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-11 w-11"
                      title={l.status === "published" ? "Unpublish" : "Publish"}
                      aria-label={l.status === "published" ? "Unpublish listing" : "Publish draft listing"}
                      disabled={saving || updating || !canToggleListingPublication(l.status)}
                      onClick={() => togglePublish(l)}
                    >
                      {l.status === "published" ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      asChild
                      size="icon"
                      variant="ghost"
                      className="h-11 w-11"
                      title="Window card (print)" aria-label="Print window card"
                    >
                      <Link to="/listing/$id/window-card" params={{ id: l.id }}>
                        <Printer className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-11 w-11"
                      title="Edit" aria-label="Edit listing" disabled={saving || updating}
                      onClick={() => openEdit(l)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-11 w-11 text-destructive"
                          title="Delete" aria-label="Delete listing" disabled={saving || updating}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete this listing?</AlertDialogTitle>
                          <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => void mutateListing(l, null, "Listing deleted")}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
                {l.agency_id&&<ListingPortalFeeds key={userId+":"+l.id} listingId={l.id} title={l.title} userId={userId} status={l.status}/>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ListingForm({
  form,
  setForm,
  properties,
  agencies,
}: {
  form: Form;
  setForm: React.Dispatch<React.SetStateAction<Form>>;
  properties: PropertyOption[];
  agencies: { id: string; name: string }[];
}) {
  const u = <K extends keyof Form>(k: K, v: Form[K]) => setForm((prev) => ({ ...prev, [k]: v }));
  const selected = properties.find((p) => p.id === form.property_id) ?? null;

  return (
    <div className="space-y-4 pr-1">
      <div>
        <Label>Property *</Label>
        <Select
          value={form.property_id}
          onValueChange={(v) => {
            const p = properties.find((x) => x.id === v);
            setForm((prev) => ({
              ...prev,
              property_id: v,
              price: p?.listing_purpose === "short_let" ? (p.nightly_rate?.toString() ?? "") : (p?.price?.toString() ?? ""),
              price_qualifier: p?.price_qualifier ?? "none",
              title_override: "",
              description_override: "",
              agency_id: p?.agency_id ?? "",
            }));
          }}
        >
          <SelectTrigger className="mt-1.5">
            <SelectValue placeholder="Choose a property…" />
          </SelectTrigger>
          <SelectContent>
            {properties.length === 0 && (
              <div className="text-xs text-muted-foreground p-2">
                No properties available. Add one from the Properties page first.
              </div>
            )}
            {properties.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.title} {p.postcode ? `· ${p.postcode}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground mt-1.5">
          All photos, features, EPC, compliance & details come from the selected property. Update
          them on the Properties page.
        </p>
      </div>

      {selected && (
        <Card className="bg-muted/40 border-0">
          <CardContent className="p-3 text-xs space-y-1">
            <div className="flex flex-wrap gap-1.5 mb-1">
              <Badge variant="secondary" className="capitalize">
                {selected.listing_purpose.replace("_", " ")}
              </Badge>
              {selected.is_hmo && <Badge className="bg-accent text-accent-foreground">HMO</Badge>}
              {selected.bills_included && <Badge variant="outline">Bills inc.</Badge>}
              {selected.epc_rating && <Badge variant="outline">EPC {selected.epc_rating}</Badge>}
              {selected.tenure && (
                <Badge variant="outline" className="capitalize">
                  {selected.tenure.replace("_", " ")}
                </Badge>
              )}
              {selected.furnished && (
                <Badge variant="outline" className="capitalize">
                  {selected.furnished.replace("_", " ")}
                </Badge>
              )}
            </div>
            <div className="text-muted-foreground">
              {[selected.address, selected.city, selected.postcode].filter(Boolean).join(", ") ||
                "No address"}
            </div>
            <div className="text-muted-foreground">
              {selected.bedrooms ?? "—"} bed · {selected.bathrooms ?? "—"} bath
              {selected.floor_area_sqft ? ` · ${selected.floor_area_sqft} sq ft` : ""}
              {Array.isArray(selected.photos)
                ? ` · ${(selected.photos as unknown[]).length} photos`
                : ""}
            </div>
          </CardContent>
        </Card>
      )}

      <div>
        <Label>Title (optional override)</Label>
        <Input
          value={form.title_override}
          onChange={(e) => u("title_override", e.target.value)}
          placeholder={selected?.title ?? "Listing title"}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>Price (£)</Label>
          <Input
            type="number"
            min={0.01}
            max={100000000}
            step="0.01"
            disabled={form.price_qualifier === "poa"}
            value={form.price}
            onChange={(e) => u("price", e.target.value)}
            placeholder={selected?.price?.toString() ?? ""}
          />
        </div>
        <div>
          <Label>Price qualifier</Label>
          <Select value={form.price_qualifier} onValueChange={(v) => u("price_qualifier", v)}>
            <SelectTrigger className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No qualifier</SelectItem>
              <SelectItem value="asking">Asking price</SelectItem>
              <SelectItem value="fixed">Fixed price</SelectItem>
              <SelectItem value="guide_price">Guide price</SelectItem>
              <SelectItem value="offers_over">Offers over</SelectItem>
              <SelectItem value="offers_in_region">Offers in region of</SelectItem>
              <SelectItem value="poa">POA</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label>Description (optional override)</Label>
        <Textarea
          rows={4}
          value={form.description_override}
          onChange={(e) => u("description_override", e.target.value)}
          placeholder={selected?.description ?? "Use the property description"}
        />
      </div>

      {agencies.length > 0 && (
        <div>
          <Label>Agency</Label>
          <Select
            value={form.agency_id || "none"}
            disabled={!!selected?.agency_id}
            onValueChange={(v) => u("agency_id", v === "none" ? "" : v)}
          >
            <SelectTrigger className="mt-1.5">
              <SelectValue placeholder="No agency" />
            </SelectTrigger>
            <SelectContent>
              {!selected?.agency_id && <SelectItem value="none">No agency</SelectItem>}
              {agencies.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2 rounded-lg border p-3">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">
          Publish to
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="mp" className="cursor-pointer">
            Gabley marketplace
          </Label>
          <Switch
            id="mp"
            checked={form.marketplace_publish}
            onCheckedChange={(v) => u("marketplace_publish", v)}
          />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="ws" className="cursor-pointer">
            Your own agency website
          </Label>
          <Switch
            id="ws"
            checked={form.website_publish}
            onCheckedChange={(v) => u("website_publish", v)}
          />
        </div>
        <div className="flex items-center justify-between pt-2 border-t">
          <Label htmlFor="pub" className="cursor-pointer">
            {form.original_status && !canToggleListingPublication(form.original_status) ? `Status preserved: ${form.original_status.replaceAll("_", " ")}` : "Publish now (otherwise saved as draft)"}
          </Label>
          <Switch id="pub" checked={form.publish} disabled={!!form.original_status && !canToggleListingPublication(form.original_status)} onCheckedChange={(v) => u("publish", v)} />
        </div>
      </div>
    </div>
  );
}
