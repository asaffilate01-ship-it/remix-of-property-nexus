import { createFileRoute, Outlet, redirect, useRouterState, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { MobileTabBar } from "@/components/MobileTabBar";
import { CommandPalette } from "@/components/CommandPalette";
import { ChevronRight, LifeBuoy, Search } from "lucide-react";
import { NotificationBell } from "@/components/NotificationBell";
import { WorkspaceAccessGate } from "@/components/WorkspaceAccessGate";

import { Button } from "@/components/ui/button";
import { useMemo } from "react";
import { safeMfaRedirect } from "@/lib/auth-security";
import { useLocale } from "@/hooks/useLocale";
import { translateUi } from "@/lib/locale";
import { isAppRole } from "@/lib/roles";
import { roleCanAccessPath } from "@/lib/route-access";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data: sessionData } = await supabase.auth.getSession();
    let user = sessionData.session?.user ?? null;
    if (!user) {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) {
        throw redirect({ to: "/auth", search: { redirect: location.href } });
      }
      user = data.user;
    }

    const [profileResult, rolesResult] = await Promise.all([
      supabase.from("profiles").select("primary_role").eq("id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ]);
    if (profileResult.error || rolesResult.error) {
      throw new Error("Unable to verify workspace authorization. Please try again.");
    }
    let profile = profileResult.data;
    let roles = rolesResult.data;
    if (!profile?.primary_role && (roles ?? []).length === 0) {
      // First sign-in after signup: provision the profile, role and agency workspace.
      const { data: provisionedRole, error: provisionError } = await supabase.rpc(
        "ensure_user_workspace",
      );
      if (provisionError || !provisionedRole) {
        throw new Error("This account has no authorised workspace role.");
      }
      profile = { primary_role: provisionedRole };
      roles = [{ role: provisionedRole }];
    }
    const isPlatformAdmin =
      profile?.primary_role === "admin" || (roles ?? []).some((entry) => entry.role === "admin");
    const role = isPlatformAdmin ? "admin" : profile?.primary_role;
    if (!isAppRole(role)) {
      throw new Error("This account has no valid authorised workspace role.");
    }
    if (!roleCanAccessPath(role, location.pathname)) {
      throw redirect({
        to: "/access-denied",
        search: { from: location.pathname.slice(0, 500) },
      });
    }
    if (isPlatformAdmin) {
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data.currentLevel !== "aal2") {
        throw redirect({
          to: "/security/mfa",
          search: { redirect: safeMfaRedirect(location.href).slice(0, 2_000) },
        });
      }
      const { data: securityStatus, error: securityError } = await supabase
        .rpc("current_platform_admin_security_status")
        .maybeSingle();
      if (securityError || !securityStatus?.is_authorized) {
        throw redirect({
          to: "/security/mfa",
          search: {
            redirect: safeMfaRedirect(location.href).slice(0, 2_000),
            status: "authorization-required",
          },
        });
      }
    }

    return { user, role };
  },
  component: AuthedLayout,
});

const LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  properties: "Properties",
  listings: "Listings",
  hmo: "HMO",
  commercial: "Commercial",
  media: "Floorplans & EPC",
  "ai-copy": "AI copy",
  leads: "Leads",
  viewings: "Viewings",
  pipeline: "Pipeline",
  sales: "Sales",
  offers: "Offers",
  tenancies: "Tenancies",
  inspections: "Inspections",
  "mobile-inspection": "On-site inspection",
  move: "Move in / out",
  renewals: "Renewals",
  arrears: "Arrears",
  "work-orders": "Work orders",
  "contractor-marketplace": "Contractor marketplace",
  survey: "Survey",
  compliance: "Compliance",
  "referencing-cases": "Referencing",
  banking: "Bank reconciliation",
  "right-to-rent": "Right to Rent",
  deposits: "Deposits",
  leasehold: "Leasehold",
  templates: "Templates",
  "e-sign": "E-signatures",
  documents: "Documents",
  evidence: "Evidence",
  statements: "Statements",
  contacts: "Contacts",
  agency: "Agency",
  branches: "Branches",
  team: "Team",
  settings: "Settings",
  reports: "Reports",
  "vendor-portal": "Vendor portal",
  "saved-searches": "Saved searches",
};

function useCrumbs() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return useMemo(() => {
    const parts = path.split("/").filter(Boolean);
    return parts.map((seg, i) => ({
      to: "/" + parts.slice(0, i + 1).join("/"),
      label: LABELS[seg] ?? decodeURIComponent(seg).replace(/-/g, " "),
    }));
  }, [path]);
}

function AuthedLayout() {
  const crumbs = useCrumbs();
  const { locale } = useLocale();
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-background px-4 py-2 text-foreground shadow-lg focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to main content
        </a>
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header
            className="min-h-[calc(3.5rem+env(safe-area-inset-top))] sm:min-h-[calc(4rem+env(safe-area-inset-top))] flex items-center gap-2 sm:gap-3 border-b border-border/60 bg-card/70 backdrop-blur-md px-3 sm:px-6 sticky top-0 z-20"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            <SidebarTrigger className="shrink-0" />
            {crumbs.length > 0 && (
              <h1 className="sm:hidden truncate text-sm font-semibold text-foreground capitalize min-w-0 flex-1">
                {translateUi(locale, crumbs[crumbs.length - 1].label)}
              </h1>
            )}
            {crumbs.length > 1 && (
              <nav
                aria-label="Breadcrumb"
                className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-muted-foreground min-w-0"
              >
                {crumbs.map((c, i) => {
                  const last = i === crumbs.length - 1;
                  return (
                    <span key={c.to} className="flex items-center gap-1.5 min-w-0">
                      {i > 0 && <ChevronRight className="h-3 w-3 opacity-50 shrink-0" />}
                      {last ? (
                        <span className="text-foreground truncate capitalize">
                          {translateUi(locale, c.label)}
                        </span>
                      ) : (
                        <Link to={c.to} className="hover:text-foreground truncate capitalize">
                          {translateUi(locale, c.label)}
                        </Link>
                      )}
                    </span>
                  );
                })}
              </nav>
            )}
            <div className="hidden sm:block flex-1" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
              className="hidden md:inline-flex items-center gap-2 h-9 text-muted-foreground"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search…</span>
              <kbd className="ml-2 text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded">
                Ctrl K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
              className="md:hidden h-11 w-11 text-muted-foreground hover:text-foreground shrink-0"
              aria-label="Search"
            >
              <Search className="h-[18px] w-[18px]" />
            </Button>
            <NotificationBell />
            <Button
              asChild
              variant="outline"
              size="sm"
              className="hidden sm:inline-flex gap-1.5 h-9"
            >
              <Link to="/contact">
                <LifeBuoy className="h-4 w-4" /> Support
              </Link>
            </Button>
          </header>
          <main id="main-content" tabIndex={-1} className="flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-4 sm:pt-8">
              <WorkspaceAccessGate>
                <Outlet />
              </WorkspaceAccessGate>
            </div>
          </main>
        </div>
        <MobileTabBar />
        <CommandPalette />
      </div>
    </SidebarProvider>
  );
}
