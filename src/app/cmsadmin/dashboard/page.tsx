import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { getCachedBrandingSettings } from "@/lib/cms/branding";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import type { VerifiedStaffContext } from "@/types/rbac";

export const metadata: Metadata = {
  title: "Dashboard",
};

type ModuleCard = {
  title: string;
  description: string;
  icon: string;
  href?: string;
  status: "live" | "planned";
  requiredAnyPermissions?: string[];
};

const MODULE_AREAS: ModuleCard[] = [
  {
    title: "Tours & Catalog",
    description:
      "Create and manage tour content, itineraries, master data, and service codes.",
    icon: "explore",
    href: "/cmsadmin/dashboard/content/tours",
    status: "live",
    requiredAnyPermissions: ["cms.content.manage"],
  },
  {
    title: "Bulk Price Editor",
    description:
      "Edit tour pricing matrices in bulk, submit drafts for review, and approve live rate changes.",
    icon: "table_chart",
    href: "/cmsadmin/dashboard/pricing-booking/bulk-price-editor",
    status: "live",
    requiredAnyPermissions: [
      "cms.bulk_pricing.view",
      "cms.bulk_pricing.edit",
      "cms.bulk_pricing.review",
      "tms.tours.manage",
    ],
  },
  {
    title: "Pricing & Booking Engine",
    description:
      "Configure tour pricing rules, availability defaults, and review live engine bookings.",
    icon: "sell",
    href: "/cmsadmin/dashboard/pricing-booking/booking-engine",
    status: "live",
    requiredAnyPermissions: ["tms.bookings.manage", "cms.content.manage"],
  },
  {
    title: "CMS Content & Pages",
    description:
      "Manage branding, landing page sections, and destination guides across the storefront.",
    icon: "article",
    href: "/cmsadmin/dashboard/content/pages",
    status: "live",
    requiredAnyPermissions: [
      "cms.pages.manage",
      "cms.branding.manage",
      "cms.destinations.manage",
      "cms.content.manage",
    ],
  },
  {
    title: "Media & Storage",
    description:
      "Cloudflare R2 storage settings, media gallery, uploads, and reusable media picker.",
    icon: "perm_media",
    href: "/cmsadmin/dashboard/settings/media-gallery",
    status: "live",
    requiredAnyPermissions: ["cms.media.manage", "cms.content.manage"],
  },
  {
    title: "Users & RBAC",
    description:
      "Manage internal staff accounts, B2B agent approvals, roles, and granular permissions.",
    icon: "group",
    href: "/cmsadmin/dashboard/users",
    status: "live",
    requiredAnyPermissions: ["users.read", "users.manage", "roles.read", "roles.manage"],
  },
  {
    title: "Platform Settings",
    description:
      "Configure SMTP email templates, languages & currencies, search filters, and Upstash Redis.",
    icon: "settings",
    href: "/cmsadmin/dashboard/settings/locales",
    status: "live",
    requiredAnyPermissions: [
      "cms.locales.manage",
      "cms.smtp.manage",
      "cms.search_filters.manage",
      "cms.upstash.manage",
      "users.manage",
      "roles.manage",
    ],
  },
  {
    title: "Hotels & Transfers Management",
    description:
      "Administer NGK Hotels room inventory, transfer fleets, routes, and rate plans.",
    icon: "hotel",
    status: "planned",
    requiredAnyPermissions: ["tms.hotels.manage", "tms.transfers.manage"],
  },
  {
    title: "Reports & ERP",
    description:
      "Access financial reporting, reconciliation ledgers, and operational summaries.",
    icon: "analytics",
    status: "planned",
    requiredAnyPermissions: ["erp.reports.read", "erp.records.manage"],
  },
];

function hasAnyPermission(
  staff: VerifiedStaffContext,
  required?: string[],
): boolean {
  if (!required || required.length === 0) return true;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return required.some((perm) => staff.permissions.includes(perm));
}

function formatRoleLabel(slug: string): string {
  return slug
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

type OperationalSummary = {
  pendingBulkReviews: number | null;
  totalTours: number | null;
  totalDestinations: number | null;
  totalBookings: number | null;
};

async function loadOperationalSummary(
  staff: VerifiedStaffContext,
): Promise<OperationalSummary> {
  const supabase = await getCachedSupabaseServerClient();

  const canSeeBulk = hasAnyPermission(staff, [
    "cms.bulk_pricing.view",
    "cms.bulk_pricing.edit",
    "cms.bulk_pricing.review",
  ]);
  const canSeeTours = hasAnyPermission(staff, ["cms.content.manage"]);
  const canSeeDestinations = hasAnyPermission(staff, [
    "cms.destinations.manage",
    "cms.content.manage",
  ]);
  const canSeeBookings = hasAnyPermission(staff, [
    "tms.bookings.manage",
    "cms.content.manage",
  ]);

  const [bulkRes, toursRes, destRes, bookingsRes] = await Promise.all([
    canSeeBulk
      ? supabase
          .from("bulk_price_submissions")
          .select("id", { count: "exact", head: true })
          .eq("status", "submitted")
      : Promise.resolve(null),
    canSeeTours
      ? supabase.from("tours").select("id", { count: "exact", head: true })
      : Promise.resolve(null),
    canSeeDestinations
      ? supabase
          .from("cms_destinations")
          .select("id", { count: "exact", head: true })
      : Promise.resolve(null),
    canSeeBookings
      ? supabase.from("bookings").select("id", { count: "exact", head: true })
      : Promise.resolve(null),
  ]);

  return {
    pendingBulkReviews:
      bulkRes && !bulkRes.error && typeof bulkRes.count === "number"
        ? bulkRes.count
        : null,
    totalTours:
      toursRes && !toursRes.error && typeof toursRes.count === "number"
        ? toursRes.count
        : null,
    totalDestinations:
      destRes && !destRes.error && typeof destRes.count === "number"
        ? destRes.count
        : null,
    totalBookings:
      bookingsRes && !bookingsRes.error && typeof bookingsRes.count === "number"
        ? bookingsRes.count
        : null,
  };
}

export default async function CmsDashboardPage() {
  const [staff, brandingResult] = await Promise.all([
    getCachedVerifiedCmsContext(),
    getCachedBrandingSettings(),
  ]);

  if (!staff) {
    redirect("/cmsadmin");
  }

  const summary = await loadOperationalSummary(staff);
  const { branding } = brandingResult;
  const displayName = staff.fullName.trim() || staff.email;

  const visibleModules = MODULE_AREAS.filter((mod) =>
    hasAnyPermission(staff, mod.requiredAnyPermissions),
  );

  const hasOperationalStats =
    summary.pendingBulkReviews !== null ||
    summary.totalTours !== null ||
    summary.totalDestinations !== null ||
    summary.totalBookings !== null;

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
              {staff.email} · {staff.permissions.length} effective permission
              {staff.permissions.length === 1 ? "" : "s"} enforced via PostgreSQL RBAC.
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

      {/* Live Operational Status */}
      {hasOperationalStats ? (
        <section aria-labelledby="operations-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="operations-heading" className="text-base font-semibold text-slate-900">
              Operational Status
            </h2>
            <span className="text-xs text-slate-500">Live database counts</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {summary.pendingBulkReviews !== null ? (
              <Link
                href="/cmsadmin/dashboard/pricing-booking/bulk-price-editor"
                className="block rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-200 hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Pending Price Reviews
                  </p>
                  {summary.pendingBulkReviews > 0 ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                      Action needed
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {summary.pendingBulkReviews}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Submitted bulk price drafts
                </p>
              </Link>
            ) : null}

            {summary.totalTours !== null ? (
              <Link
                href="/cmsadmin/dashboard/content/tours"
                className="block rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-200 hover:shadow-sm"
              >
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Tours
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {summary.totalTours}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Total tours in CMS catalog
                </p>
              </Link>
            ) : null}

            {summary.totalDestinations !== null ? (
              <Link
                href="/cmsadmin/dashboard/content/destinations"
                className="block rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-200 hover:shadow-sm"
              >
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Destinations
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {summary.totalDestinations}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Configured destination records
                </p>
              </Link>
            ) : null}

            {summary.totalBookings !== null ? (
              <Link
                href="/cmsadmin/dashboard/pricing-booking/booking-engine"
                className="block rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-200 hover:shadow-sm"
              >
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Engine Bookings
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {summary.totalBookings}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Recorded booking engine orders
                </p>
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Module Areas */}
      <section aria-labelledby="modules-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="modules-heading" className="text-base font-semibold text-slate-900">
            Workspace Shortcuts
          </h2>
          <span className="text-xs text-slate-500">Based on your assigned permissions</span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleModules.map((mod) => {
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
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                    {mod.description}
                  </p>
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
