import { Link, useNavigate } from "@tanstack/react-router";
import gableyLogo from "@/assets/gabley-logo.png.asset.json";
import { Building2, Menu, ChevronDown, Search, Bookmark, Calculator, Banknote, MapPin, ClipboardCheck, Briefcase, Users, BookOpen, Info, Mail, Tag, LogOut, LayoutDashboard } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

type Item = { to: string; label: string; desc?: string; icon: typeof Search };
type Group = { label: string; items: Item[] };

const groups: Group[] = [
  {
    label: "Buy & rent",
    items: [
      { to: "/property-for-sale", label: "Property for sale", desc: "Search homes to buy", icon: Building2 },
      { to: "/property-to-rent", label: "Property to rent", desc: "Search homes to rent", icon: Search },
      { to: "/property-matches", label: "Property matching", desc: "Compare homes against your requirements", icon: Search },
      { to: "/saved-properties", label: "Saved properties", desc: "Review and compare your shortlist", icon: Bookmark },
      { to: "/saved-searches", label: "Saved searches", desc: "Keep and re-run useful filters", icon: Bookmark },
      { to: "/area-guides", label: "Area guides", desc: "Schools, transport, prices", icon: MapPin },
      { to: "/blog", label: "Blog & insight", desc: "Market data, compliance, product news", icon: BookOpen },
    ],
  },
  {
    label: "Mortgages & money",
    items: [
      { to: "/valuation", label: "Instant valuation", desc: "What's your property worth?", icon: Calculator },
      { to: "/mortgage", label: "Mortgages", desc: "Compare rates & affordability", icon: Banknote },
      { to: "/referencing", label: "Tenant referencing", desc: "Pass faster, rent sooner", icon: ClipboardCheck },
    ],
  },
  {
    label: "For business",
    items: [
      { to: "/business", label: "Business workspace", desc: "CRM, compliance and marketplace", icon: Briefcase },
      { to: "/for-agents", label: "Estate & letting agents", desc: "Listings, pipeline and diary", icon: Building2 },
      { to: "/for-landlords", label: "Landlords & owners", desc: "Portfolio, rent and repairs", icon: Users },
      { to: "/agencies", label: "Agencies directory", desc: "Published agency directory", icon: Users },
      { to: "/pricing", label: "Pricing", desc: "Compare agency plans", icon: Tag },
    ],
  },
  {
    label: "Company",
    items: [
      { to: "/about", label: "About Gabley", desc: "Our story and team", icon: Info },
      { to: "/contact", label: "Contact & partnerships", desc: "Agents, accountants, councils and professional partners", icon: Mail },
    ],
  },
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(!!data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setSignedIn(!!session);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    try {
      await qc.cancelQueries();
      qc.clear();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      setOpen(false);
      navigate({ to: "/auth", replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign out failed");
    }
  };
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="container mx-auto flex h-16 items-center justify-between gap-2 px-3 sm:h-20 sm:gap-3 sm:px-4">
        <Link to="/" className="flex items-center shrink-0">
          <img src={gableyLogo.url} alt="Gabley" className="h-12 max-w-[8rem] object-contain sm:h-16 sm:max-w-[11rem]" />
        </Link>

        <a href="#main-content" className="sr-only absolute left-2 top-2 z-50 rounded bg-card px-3 py-2 text-foreground focus:not-sr-only">Skip to main content</a>
        <nav aria-label="Main site navigation" className="hidden xl:flex items-center gap-1">
          <Link
            to="/marketplace"
            className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition"
            activeProps={{ className: "px-3 py-2 text-sm rounded-md font-medium text-foreground bg-muted" }}
          >
            Marketplace
          </Link>
          {groups.map((g) => (
            <DropdownMenu key={g.label}>
              <DropdownMenuTrigger asChild>
                <button className="inline-flex items-center gap-1 px-3 py-2 text-sm text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition">
                  {g.label}
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72">
                <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">{g.label}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {g.items.map((it) => (
                  <DropdownMenuItem key={it.to} asChild className="cursor-pointer py-2.5">
                    <Link to={it.to} className="flex items-start gap-3">
                      <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-md bg-muted shrink-0">
                        <it.icon className="h-4 w-4 text-foreground" />
                      </span>
                      <span className="flex flex-col min-w-0">
                        <span className="text-sm font-medium leading-tight">{it.label}</span>
                        {it.desc && <span className="text-xs text-muted-foreground leading-snug mt-0.5">{it.desc}</span>}
                      </span>
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 xl:ml-0">
          {signedIn ? (
            <>
              <Button asChild variant="ghost" size="sm" className="min-h-11"><Link to="/dashboard"><LayoutDashboard className="h-4 w-4 mr-1.5" />Dashboard</Link></Button>
              <Button variant="outline" size="sm" className="hidden min-h-11 sm:inline-flex" onClick={handleSignOut}><LogOut className="h-4 w-4 mr-1.5" />Sign out</Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="min-h-11"><Link to="/auth">Sign in</Link></Button>
              <Button asChild size="sm" className="hidden min-h-11 sm:inline-flex"><Link to="/auth" search={{ mode: "signup" }}>Get started</Link></Button>
            </>
          )}
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild className="xl:hidden">
            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Open menu"><Menu /></Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[min(100vw,24rem)] p-0 flex flex-col">
            <SheetTitle className="sr-only">Site navigation</SheetTitle>
            <div className="flex-1 overflow-y-auto pt-12 pb-4">
              <div className="px-4 pb-3">
                <Link
                  to="/marketplace"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-lg border bg-card px-3 py-3"
                >
                  <span className="brand-gradient inline-flex h-9 w-9 items-center justify-center rounded-md text-white">
                    <Search className="h-4 w-4" />
                  </span>
                  <span className="flex flex-col">
                    <span className="text-sm font-semibold">Browse the marketplace</span>
                    <span className="text-xs text-muted-foreground">Sales · Lettings · HMO · Commercial</span>
                  </span>
                </Link>
              </div>
              {groups.map((g) => (
                <div key={g.label} className="px-4 mt-2">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold px-1 py-1.5">{g.label}</p>
                  <div className="flex flex-col">
                    {g.items.map((it) => (
                      <Link
                        key={it.to}
                        to={it.to}
                        onClick={() => setOpen(false)}
                        className="flex items-start gap-3 rounded-md px-2 py-2.5 hover:bg-muted"
                      >
                        <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-md bg-muted shrink-0">
                          <it.icon className="h-4 w-4" />
                        </span>
                        <span className="flex flex-col min-w-0">
                          <span className="text-sm font-medium leading-tight">{it.label}</span>
                          {it.desc && <span className="text-xs text-muted-foreground leading-snug mt-0.5">{it.desc}</span>}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex flex-col gap-2 bg-background">
              {signedIn ? (
                <>
                  <Button asChild variant="outline"><Link to="/dashboard" onClick={() => setOpen(false)}><LayoutDashboard className="h-4 w-4 mr-1.5" />Dashboard</Link></Button>
                  <Button onClick={handleSignOut}><LogOut className="h-4 w-4 mr-1.5" />Sign out</Button>
                </>
              ) : (
                <>
                  <Button asChild variant="outline"><Link to="/auth" onClick={() => setOpen(false)}>Sign in</Link></Button>
                  <Button asChild><Link to="/auth" search={{ mode: "signup" } as never} onClick={() => setOpen(false)}>Get started</Link></Button>
                </>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
