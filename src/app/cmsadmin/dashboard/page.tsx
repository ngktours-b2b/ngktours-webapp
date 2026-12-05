import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

type PlannedModuleCard = {
  title: string;
  description: string;
  icon: string;
  href?: string;
  status?: "live" | "planned";
};

const PLANNED_MODULE_AREAS: PlannedModuleCard[] = [
  {
    title: "CMS Content Management",
    description:
      "Branding is live. Landing pages, banners, navigation, SEO metadata, and blog posts are next.",
    icon: "article",
    href: "/cmsadmin/dashboard/content/branding",
    status: "live",
  },
  {
    title: "Media & Storage",
    description:
      "Cloudflare R2 storage settings, media gallery, uploads, and reusable media picker for CMS forms.",
    icon: "perm_media",
    href: "/cmsadmin/dashboard/settings/media-gallery",
    status: "live",
  },
  {
    title: "Tours & Packages Management",
    description: "Configure tour itineraries, multi-day packages, pricing tiers, and schedules.",
    icon: "explore",
  },
  {
    title: "Hotels & Transfers Management",
    description: "Administer NGK Hotels room inventory, transfer fleets, routes, and rate plans.",
    icon: "hotel",
  },
  {
    title: "Agent Management",
    description: "Onboard and manage B2B travel agencies, partner accounts, and commercial terms.",
    icon: "business_center",
  },
  {
    title: "Users Management",
    description: "Manage internal staff accounts, RBAC roles, and future front-end user access.",
    icon: "group",
    href: "/cmsadmin/dashboard/users",
    status: "live",
  },
  {
    title: "Reports & ERP",
    description: "Access financial reporting, reconciliation ledgers, and operational summaries.",
    icon: "analytics",
  },
];

function formatRoleLabel(slug: string): string {
  return slug
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default async function CmsDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff) {
    redirect("/cmsadmin");
  }

  const { branding } = await loadBrandingSettings(supabase);
  const displayName = staff.fullName.trim() || staff.email;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              {branding.brandName} Internal CMS
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Welcome back, {displayName}
            </h1>
            <p className="text-sm text-slate-600">
              Your staff session is authenticated and authorized through Supabase Auth and
              PostgreSQL RBAC.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {staff.roleSlugs.map((slug) => (
              <span
                key={slug}
                className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
              >
                {formatRoleLabel(slug)}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Dashboard Overview (Account & RBAC Status Only — No Fabricated Business Metrics) */}
      <section aria-labelledby="overview-heading" className="space-y-3">
        <h2 id="overview-heading" className="text-base font-semibold text-slate-900">
          Dashboard Overview
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Signed-In Staff
            </p>
            <p className="mt-2 truncate text-base font-semibold text-slate-900">{displayName}</p>
            <p className="mt-0.5 truncate text-xs text-slate-500">{staff.email}</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Assigned Role{staff.roleSlugs.length === 1 ? "" : "s"}
            </p>
            <p className="mt-2 text-base font-semibold text-slate-900">
              {staff.roleSlugs.map(formatRoleLabel).join(", ")}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Account status: <span className="font-medium text-emerald-700">Active Staff</span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Effective Permissions
            </p>
            <p className="mt-2 text-base font-semibold text-slate-900">
              {staff.permissions.length} Granted
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Enforced server-side via PostgreSQL RLS</p>
          </div>
        </div>
      </section>

      {/* Module Areas */}
      <section aria-labelledby="upcoming-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="upcoming-heading" className="text-base font-semibold text-slate-900">
            Module Areas
          </h2>
          <span className="text-xs text-slate-500">Live and planned</span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PLANNED_MODULE_AREAS.map((mod) => {
            const isLive = mod.status === "live";
            const card = (
              <article
                className={`flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs ${
                  mod.href ? "transition hover:border-blue-200 hover:shadow-sm" : ""
                }`}
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <MaterialIcon name={mod.icon} className="text-[20px]" />
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isLive
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {isLive ? "Live" : "Planned"}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{mod.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{mod.description}</p>
                </div>
              </article>
            );

            if (!mod.href) {
              return <div key={mod.title}>{card}</div>;
            }

            return (
              <Link key={mod.title} href={mod.href} className="block h-full">
                {card}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
