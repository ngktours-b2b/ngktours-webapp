"use client";

import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type {
  CatalogueBreakdownBucket,
  TourAttentionItem,
  ToursManagerDashboardData,
} from "@/lib/cms/tours-manager-dashboard";
import type { TourPublicationStatus } from "@/types/cms-tours";

type Props = {
  data: ToursManagerDashboardData;
};

const STATUS_BADGE: Record<TourPublicationStatus, string> = {
  published: "border-emerald-200 bg-emerald-50 text-emerald-700",
  draft: "border-amber-200 bg-amber-50 text-amber-800",
  archived: "border-slate-200 bg-slate-100 text-slate-600",
};

const SEVERITY_BADGE: Record<TourAttentionItem["severity"], string> = {
  high: "border-rose-200 bg-rose-50 text-rose-700",
  medium: "border-amber-200 bg-amber-50 text-amber-800",
  info: "border-blue-200 bg-blue-50 text-blue-700",
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function BreakdownBarList({
  title,
  subtitle,
  buckets,
  emptyText,
}: {
  title: string;
  subtitle: string;
  buckets: CatalogueBreakdownBucket[];
  emptyText: string;
}) {
  const maxCount = buckets.reduce((max, b) => Math.max(max, b.count), 1);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>

      {buckets.length === 0 ? (
        <p className="mt-4 text-xs text-slate-500">{emptyText}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {buckets.map((bucket) => {
            const widthPct = Math.max(
              6,
              Math.round((bucket.count / maxCount) * 100),
            );
            return (
              <li key={bucket.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-slate-700">
                    {bucket.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-500">
                    <strong className="font-semibold text-slate-900">
                      {bucket.count}
                    </strong>{" "}
                    <span className="text-[11px]">
                      ({bucket.publishedCount} pub
                      {bucket.draftCount > 0 ? ` · ${bucket.draftCount} draft` : ""})
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ToursManagerDashboardClient({ data }: Props) {
  const {
    migrationPending,
    pricingMigrationPending,
    loadError,
    permissions,
    catalogue,
    pricingAvailability,
    attentionItems,
    totalAttentionCount,
    recentTours,
    byDestination,
    byCategory,
  } = data;

  const hasVariantGroups = catalogue.variantGroupCount > 0;
  const publishedPct =
    catalogue.totalProducts > 0
      ? Math.round((catalogue.publishedProducts / catalogue.totalProducts) * 100)
      : 0;
  const draftPct =
    catalogue.totalProducts > 0
      ? Math.round((catalogue.draftProducts / catalogue.totalProducts) * 100)
      : 0;
  const archivedPct =
    catalogue.totalProducts > 0
      ? Math.max(0, 100 - publishedPct - draftPct)
      : 0;

  const quickAccessItems = [
    permissions.canManageTours
      ? {
          label: "All Tours",
          description: "Browse, filter, and manage all tour records.",
          href: "/cmsadmin/dashboard/content/tours",
          icon: "explore",
        }
      : null,
    permissions.canManageTours
      ? {
          label: "Add New Tour",
          description: "Create a new tour with itinerary, media, and SEO.",
          href: "/cmsadmin/dashboard/content/tours/new",
          icon: "add_circle",
        }
      : null,
    permissions.canViewBulkPriceEditor
      ? {
          label: "Bulk Price Editor",
          description: "Edit tour rate matrices in bulk with review approval.",
          href: "/cmsadmin/dashboard/pricing-booking/bulk-price-editor",
          icon: "table_chart",
        }
      : null,
    permissions.canViewPricingEngine
      ? {
          label: "Pricing Engine",
          description: "Inspect pricing inheritance and tour-level overrides.",
          href: "/cmsadmin/dashboard/pricing-booking/pricing-engine",
          icon: "sell",
        }
      : null,
    permissions.canManageTours
      ? {
          label: "Tours Setting",
          description: "Manage tour categories, types, themes, and pickup points.",
          href: "/cmsadmin/dashboard/content/tours-master",
          icon: "tune",
        }
      : null,
    permissions.canManageDestinations
      ? {
          label: "Destinations",
          description: "Manage destination hierarchy and storefront guides.",
          href: "/cmsadmin/dashboard/content/destinations",
          icon: "location_on",
        }
      : null,
    permissions.canManageEngineDefaults
      ? {
          label: "Pricing & Availability Settings",
          description: "Configure default passenger levels, tax, and booking holds.",
          href: "/cmsadmin/dashboard/settings/pricing-availability",
          icon: "event_available",
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <div className="space-y-6">
      {/* A. Dashboard Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Tours Manager
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Manage tour content, catalogue publishing, pricing and availability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permissions.canManageTours ? (
            <Link
              href="/cmsadmin/dashboard/content/tours/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
            >
              <MaterialIcon name="add" className="text-[18px]" />
              Add New Tour
            </Link>
          ) : null}

          {permissions.canManageTours ? (
            <Link
              href="/cmsadmin/dashboard/content/tours"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <MaterialIcon name="list_alt" className="text-[18px]" />
              View All Tours
            </Link>
          ) : null}

          {permissions.canViewBulkPriceEditor ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/bulk-price-editor"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <MaterialIcon name="table_chart" className="text-[18px]" />
              Open Bulk Price Editor
            </Link>
          ) : null}
        </div>
      </div>

      {/* Banners: Migration Pending / Load Error */}
      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <MaterialIcon
              name="warning"
              className="mt-0.5 shrink-0 text-[20px] text-amber-600"
            />
            <div>
              <p className="font-semibold">Tours schema not yet applied</p>
              <p className="mt-0.5 text-xs text-amber-800">
                The tours database tables are unavailable in this environment.
                Apply the latest SQL schema patch to populate Tours Manager
                statistics.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <div className="flex items-start gap-2.5">
            <MaterialIcon
              name="error_outline"
              className="mt-0.5 shrink-0 text-[20px] text-rose-600"
            />
            <p>{loadError}</p>
          </div>
        </div>
      ) : null}

      {/* B. Tour Catalogue Summary */}
      <section aria-label="Tour catalogue summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            href="/cmsadmin/dashboard/content/tours"
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300 hover:shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Tours
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <MaterialIcon name="explore" className="text-[20px]" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
              {catalogue.totalProducts}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasVariantGroups
                ? `${catalogue.totalRecords} records · ${catalogue.variantGroupCount} variant ${
                    catalogue.variantGroupCount === 1 ? "group" : "groups"
                  }`
                : "Catalogue products in database"}
            </p>
          </Link>

          <Link
            href="/cmsadmin/dashboard/content/tours?status=published"
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300 hover:shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Published Tours
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <MaterialIcon name="check_circle" className="text-[20px]" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
              {catalogue.publishedProducts}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasVariantGroups &&
              catalogue.publishedRecords !== catalogue.publishedProducts
                ? `${catalogue.publishedRecords} live records (${publishedPct}% of catalogue)`
                : `${publishedPct}% of catalogue live on storefront`}
            </p>
          </Link>

          <Link
            href="/cmsadmin/dashboard/content/tours?status=draft"
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-amber-300 hover:shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Draft Tours
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <MaterialIcon name="edit_note" className="text-[20px]" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
              {catalogue.draftProducts}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasVariantGroups &&
              catalogue.draftRecords !== catalogue.draftProducts
                ? `${catalogue.draftRecords} draft records pending publish`
                : "Not yet visible on storefront"}
            </p>
          </Link>

          <Link
            href="/cmsadmin/dashboard/content/tours?status=archived"
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 hover:shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Archived Tours
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <MaterialIcon name="inventory_2" className="text-[20px]" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
              {catalogue.archivedProducts}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Hidden from storefront search & listings
            </p>
          </Link>
        </div>
      </section>

      {/* C. Pricing & Availability Overview */}
      {pricingAvailability ? (
        <section
          aria-label="Pricing and availability readiness"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pricing &amp; Availability Overview
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Evaluated across {pricingAvailability.evaluatedTours} active
                (published &amp; draft) tour{" "}
                {pricingAvailability.evaluatedTours === 1
                  ? "record"
                  : "records"}{" "}
                against each tour&apos;s configured passenger levels (default{" "}
                {pricingAvailability.defaultTourPricingLevels} pax).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {permissions.canViewPricingEngine ? (
                <Link
                  href="/cmsadmin/dashboard/pricing-booking/pricing-engine"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Pricing Engine
                  <MaterialIcon name="arrow_forward" className="text-[14px]" />
                </Link>
              ) : null}
              {permissions.canViewBulkPriceEditor ? (
                <Link
                  href="/cmsadmin/dashboard/pricing-booking/bulk-price-editor"
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  Bulk Price Editor
                  <MaterialIcon name="arrow_forward" className="text-[14px]" />
                </Link>
              ) : null}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                Pricing Complete
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-900">
                {pricingAvailability.pricingComplete}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700">
                All configured pax levels priced
              </p>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                Incomplete Pricing
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-900">
                {pricingAvailability.pricingIncomplete}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                Missing configured pax levels
              </p>
            </div>

            <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                No Pricing Configured
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-rose-900">
                {pricingAvailability.pricingUnconfigured}
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700">
                0 configured levels priced
              </p>
            </div>

            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                Availability Configured
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-blue-900">
                {pricingAvailability.availabilityConfigured}
              </p>
              <p className="mt-0.5 text-[11px] text-blue-700">
                Active availability config set
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                Pricing Attention
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
                {pricingAvailability.requiringPricingAttention}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {pricingAvailability.publishedRequiringPricingAttention > 0
                  ? `${pricingAvailability.publishedRequiringPricingAttention} published need rates`
                  : "All published tours priced"}
              </p>
            </div>
          </div>
        </section>
      ) : pricingMigrationPending ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Pricing &amp; Availability Overview
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Pricing &amp; Availability tables are not applied in this
            environment yet. Apply the latest SQL patch to enable live pricing
            readiness metrics.
          </p>
        </section>
      ) : null}

      {/* Main 2-column operational area: Attention + Recently Updated */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* D. Tours Requiring Attention */}
        <section
          aria-label="Tours requiring attention"
          className="rounded-xl border border-slate-200 bg-white shadow-xs xl:col-span-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Tours Requiring Attention
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {totalAttentionCount === 0
                  ? "No active catalogue or pricing issues detected."
                  : `Showing ${attentionItems.length} of ${totalAttentionCount} prioritized items.`}
              </p>
            </div>
            {totalAttentionCount > 0 ? (
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-rose-700">
                {totalAttentionCount}
              </span>
            ) : null}
          </div>

          {attentionItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <MaterialIcon name="task_alt" className="text-[22px]" />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-900">
                {catalogue.totalRecords === 0
                  ? "No tours created yet"
                  : "Catalogue looks healthy"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                {catalogue.totalRecords === 0
                  ? "Add your first tour to start tracking publishing and pricing readiness."
                  : "All active tours have required publishing content and configured pricing."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attentionItems.map((item) => {
                const canOpenAction =
                  item.actionKind === "fix_pricing"
                    ? permissions.canManageTourPricing
                    : permissions.canManageTours;

                return (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-slate-900">
                          {item.title}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGE[item.status]}`}
                        >
                          {item.status}
                        </span>
                        {item.isVariantMember ? (
                          <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            Variant
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${SEVERITY_BADGE[item.severity]}`}
                        >
                          {item.issueLabel}
                        </span>
                        <span className="text-xs text-slate-500">
                          {item.detail}
                        </span>
                      </div>
                    </div>

                    {canOpenAction ? (
                      <Link
                        href={item.actionHref}
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        {item.actionKind === "fix_pricing"
                          ? "Pricing"
                          : "Edit Tour"}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* E. Recently Updated Tours */}
        <section
          aria-label="Recently updated tours"
          className="rounded-xl border border-slate-200 bg-white shadow-xs xl:col-span-7"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recently Updated Tours
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Latest tour content and catalogue updates.
              </p>
            </div>
            {permissions.canManageTours ? (
              <Link
                href="/cmsadmin/dashboard/content/tours"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                View All Tours
                <MaterialIcon name="arrow_forward" className="text-[14px]" />
              </Link>
            ) : null}
          </div>

          {recentTours.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <MaterialIcon name="explore" className="text-[22px]" />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-900">
                No tour records found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Create a tour to see recent activity here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Tour Name</th>
                    <th className="px-4 py-3">Destination</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTours.map((tour) => (
                    <tr key={tour.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">
                            {tour.title}
                          </span>
                          {tour.isVariantMember ? (
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                              Variant
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-slate-400">/{tour.slug}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {tour.destinationName}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_BADGE[tour.status]}`}
                        >
                          {tour.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-slate-500">
                        {formatDate(tour.updatedAt)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {permissions.canManageTours ? (
                            <Link
                              href={`/cmsadmin/dashboard/content/tours/${tour.id}`}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                            >
                              Edit Tour
                            </Link>
                          ) : null}
                          {permissions.canManageTourPricing ? (
                            <Link
                              href={`/cmsadmin/dashboard/content/tours/${tour.id}/pricing-availability`}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                            >
                              Pricing
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* F. Catalogue Breakdown */}
      <section aria-label="Catalogue breakdown" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <BreakdownBarList
            title="Tours by Destination"
            subtitle="Active catalogue products by primary destination."
            buckets={byDestination}
            emptyText="No active tours assigned to destinations yet."
          />

          <BreakdownBarList
            title="Tours by Category"
            subtitle="Active catalogue products by tour category."
            buckets={byCategory}
            emptyText="No active tours assigned to categories yet."
          />

          {/* Published vs Draft vs Archived Distribution */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Publication Distribution
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Share of catalogue products by publication status.
            </p>

            {catalogue.totalProducts === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                No tours available to distribute yet.
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  {publishedPct > 0 ? (
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${publishedPct}%` }}
                      title={`Published: ${publishedPct}%`}
                    />
                  ) : null}
                  {draftPct > 0 ? (
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${draftPct}%` }}
                      title={`Draft: ${draftPct}%`}
                    />
                  ) : null}
                  {archivedPct > 0 ? (
                    <div
                      className="h-full bg-slate-400"
                      style={{ width: `${archivedPct}%` }}
                      title={`Archived: ${archivedPct}%`}
                    />
                  ) : null}
                </div>

                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-2 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      Published
                    </dt>
                    <dd className="font-semibold tabular-nums text-slate-900">
                      {catalogue.publishedProducts} ({publishedPct}%)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-2 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                      Draft
                    </dt>
                    <dd className="font-semibold tabular-nums text-slate-900">
                      {catalogue.draftProducts} ({draftPct}%)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-2 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                      Archived
                    </dt>
                    <dd className="font-semibold tabular-nums text-slate-900">
                      {catalogue.archivedProducts} ({archivedPct}%)
                    </dd>
                  </div>
                </dl>

                {hasVariantGroups ? (
                  <p className="border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    Variant groups ({catalogue.variantGroupCount}) are counted
                    as 1 catalogue product each across {catalogue.totalRecords}{" "}
                    total tour records.
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* G. Quick Access */}
      {quickAccessItems.length > 0 ? (
        <section
          aria-label="Quick access"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Quick Access
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Jump directly to tour management, pricing, and taxonomy tools.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {quickAccessItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 transition hover:border-blue-300 hover:bg-blue-50/40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-blue-100 group-hover:text-blue-700">
                  <MaterialIcon name={item.icon} className="text-[19px]" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                    {item.label}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.description}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
