"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  PRICING_ENGINE_SERVICE_CATEGORIES,
  filterTourPricingRows,
  getTourPricingEditorHref,
  type PricingEngineOverviewData,
  type TourPricingInheritanceMode,
} from "@/lib/engines/pricing-engine-overview";

interface PricingEngineClientProps {
  initialData: PricingEngineOverviewData;
}

function formatTaxRate(bps: number, inclusive: boolean): string {
  const pct = (bps / 100).toFixed(bps % 100 === 0 ? 0 : 2);
  return `${pct}% (${inclusive ? "inclusive" : "exclusive"})`;
}

function renderPricingModeBadge(mode: TourPricingInheritanceMode) {
  if (mode === "inheriting_global") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Inheriting Global
      </span>
    );
  }
  if (mode === "custom_override") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/80">
        <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
        Custom Override
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      Not Configured
    </span>
  );
}

function renderTourStatusBadge(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "published") {
    return (
      <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
        Published
      </span>
    );
  }
  if (normalized === "archived") {
    return (
      <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
        Archived
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
      Draft
    </span>
  );
}

export function PricingEngineClient({ initialData }: PricingEngineClientProps) {
  const [search, setSearch] = useState("");
  const [destinationId, setDestinationId] = useState("all");
  const [pricingMode, setPricingMode] = useState<
    "all" | TourPricingInheritanceMode
  >("all");
  const [tourStatus, setTourStatus] = useState<
    "all" | "published" | "draft" | "archived"
  >("all");

  const filteredTours = useMemo(
    () =>
      filterTourPricingRows(initialData.tours, {
        search,
        destinationId,
        pricingMode,
        tourStatus,
      }),
    [initialData.tours, search, destinationId, pricingMode, tourStatus],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    destinationId !== "all" ||
    pricingMode !== "all" ||
    tourStatus !== "all";

  function resetFilters() {
    setSearch("");
    setDestinationId("all");
    setPricingMode("all");
    setTourStatus("all");
  }

  const { globalSummary, tourSummary, permissions } = initialData;

  return (
    <div className="space-y-6">
      {/* Header & Quick Navigation */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Pricing Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Central view of global pricing defaults, service category readiness,
            and individual tour pricing inheritance versus custom overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {permissions.canManageGlobalDefaults ? (
            <Link
              href="/cmsadmin/dashboard/settings/pricing-availability"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <MaterialIcon name="tune" className="text-[18px]" />
              <span>Global Defaults</span>
            </Link>
          ) : null}

          {permissions.canViewBulkPriceEditor ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/bulk-price-editor"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700"
            >
              <MaterialIcon name="price_change" className="text-[18px]" />
              <span>Bulk Price Editor</span>
            </Link>
          ) : null}
        </div>
      </div>

      {/* Database patch pending / error alerts */}
      {initialData.migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Database patch pending:</strong> Apply{" "}
          <code className="font-mono text-xs">database-ngk-patch.sql</code> in
          the Supabase SQL Editor to enable live Pricing Engine tables and
          global defaults.
        </div>
      ) : null}

      {initialData.loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {initialData.loadError}
        </div>
      ) : null}

      {/* Service Categories Status */}
      <section aria-label="Service category pricing status">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Service Categories
          </h2>
          <span className="text-xs text-slate-500">
            1 of {PRICING_ENGINE_SERVICE_CATEGORIES.length} categories
            integrated
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRICING_ENGINE_SERVICE_CATEGORIES.map((cat) => {
            const isImplemented = cat.status === "implemented";
            return (
              <div
                key={cat.serviceType}
                className={`flex flex-col justify-between rounded-xl border p-4 shadow-xs ${
                  isImplemented
                    ? "border-blue-200 bg-white"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                          isImplemented
                            ? "bg-blue-50 text-blue-600"
                            : "bg-slate-200/70 text-slate-500"
                        }`}
                      >
                        <MaterialIcon name={cat.icon} className="text-[18px]" />
                      </span>
                      <span className="font-semibold text-slate-900">
                        {cat.label}
                      </span>
                    </div>
                    {isImplemented ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        Planned
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                    {cat.description}
                  </p>
                </div>

                <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs">
                  {isImplemented ? (
                    <div className="flex items-center justify-between text-slate-700">
                      <span className="font-medium">
                        {tourSummary.totalTours}{" "}
                        {tourSummary.totalTours === 1 ? "tour" : "tours"} in CMS
                      </span>
                      <Link
                        href="/cmsadmin/dashboard/content/tours"
                        className="font-medium text-blue-600 hover:text-blue-700"
                      >
                        Tours List →
                      </Link>
                    </div>
                  ) : (
                    <span className="text-slate-500">
                      Not yet integrated with Pricing Engine
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Global Defaults & Inheritance Relationship */}
      <section
        aria-label="Global pricing defaults and inheritance model"
        className="grid gap-4 lg:grid-cols-3"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Global Pricing &amp; Availability Defaults
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Active baseline from{" "}
                <code className="font-mono">engine_global_defaults</code>{" "}
                (scope: <code className="font-mono">global</code>). Applies
                automatically to services inheriting global settings.
              </p>
            </div>
            {permissions.canManageGlobalDefaults ? (
              <Link
                href="/cmsadmin/dashboard/settings/pricing-availability"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Edit Global Settings →
              </Link>
            ) : null}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Base Currency
              </dt>
              <dd className="mt-1 text-base font-semibold text-slate-900">
                {globalSummary.baseCurrency}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Default Pricing Levels
              </dt>
              <dd className="mt-1 text-base font-semibold text-slate-900">
                1 – {globalSummary.defaultTourPricingLevels} pax
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Refundable Default
              </dt>
              <dd className="mt-1 text-base font-semibold text-slate-900">
                {globalSummary.defaultIsRefundable
                  ? "Refundable"
                  : "Non-refundable"}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Default Tax Rate
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {formatTaxRate(
                  globalSummary.defaultTaxRateBps,
                  globalSummary.taxInclusive,
                )}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Cutoff / Hold
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalSummary.defaultCutoffHours}h /{" "}
                {globalSummary.defaultHoldMinutes}m
              </dd>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Cancellation Windows
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {globalSummary.cancellationWindowCount}{" "}
                {globalSummary.cancellationWindowCount === 1
                  ? "window"
                  : "windows"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Global vs. Custom Inheritance
          </h2>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
            <li className="flex items-start gap-2">
              <MaterialIcon
                name="check_circle"
                className="mt-0.5 text-[16px] text-emerald-600"
              />
              <span>
                <strong className="text-slate-800">Inheriting Global:</strong>{" "}
                Changes in Global Pricing &amp; Availability Settings apply
                automatically.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <MaterialIcon
                name="tune"
                className="mt-0.5 text-[16px] text-blue-600"
              />
              <span>
                <strong className="text-slate-800">Custom Override:</strong>{" "}
                Stays independent of global updates. Returning a tour to Global
                restores inheritance while preserving audit history.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <MaterialIcon
                name="verified_user"
                className="mt-0.5 text-[16px] text-slate-500"
              />
              <span>
                <strong className="text-slate-800">Change Workflow:</strong>{" "}
                Authorized users save individual tour edits directly; Bulk Price
                Editor changes follow draft → review → approval.
              </span>
            </li>
          </ul>
        </div>
      </section>

      {/* Tour Pricing Management Overview */}
      <section
        aria-label="Tour pricing configurations"
        className="rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="border-b border-slate-200 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Tour Pricing Configurations
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Locate tours, inspect global inheritance versus custom override
                status, and open the existing Tour Pricing &amp; Availability
                editor for detailed changes.
              </p>
            </div>

            {/* Real counts derived strictly from loaded rows */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                Total: {tourSummary.totalTours}
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                Global: {tourSummary.inheritingGlobal}
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 font-medium text-blue-700">
                Custom: {tourSummary.customOverride}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                Not Configured: {tourSummary.notConfigured}
              </span>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-medium text-slate-600">
              Search Tours
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Title, slug, or destination…"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600">
              Destination
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">All Destinations</option>
                {initialData.destinations.map((dest) => (
                  <option key={dest.id} value={dest.id}>
                    {dest.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600">
              Pricing Mode
              <select
                value={pricingMode}
                onChange={(e) =>
                  setPricingMode(
                    e.target.value as "all" | TourPricingInheritanceMode,
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">All Pricing Modes</option>
                <option value="inheriting_global">Inheriting Global</option>
                <option value="custom_override">Custom Override</option>
                <option value="not_configured">Not Configured</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600">
              Tour Status
              <select
                value={tourStatus}
                onChange={(e) =>
                  setTourStatus(
                    e.target.value as
                      | "all"
                      | "published"
                      | "draft"
                      | "archived",
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>
        </div>

        {/* Tours Table / Empty States */}
        {initialData.tours.length === 0 ? (
          <div className="p-10 text-center">
            <MaterialIcon
              name="tour"
              className="mx-auto text-[36px] text-slate-300"
            />
            <h3 className="mt-2 text-sm font-semibold text-slate-800">
              No tours found in CMS
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Create or import tours in CMS Content → Tours to configure their
              pricing and availability.
            </p>
            <Link
              href="/cmsadmin/dashboard/content/tours"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Go to Tours
            </Link>
          </div>
        ) : filteredTours.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              No tours match the current search and filter criteria.
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset Filters
              </button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Tour</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Pricing Mode</th>
                  <th className="px-4 py-3">Currency / Levels</th>
                  <th className="px-4 py-3">Availability</th>
                  <th className="px-5 py-3 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredTours.map((tour) => (
                  <tr key={tour.tourId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">
                        {tour.title}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {tour.slug}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {tour.destinationName}
                    </td>
                    <td className="px-4 py-3.5">
                      {renderTourStatusBadge(tour.tourStatus)}
                    </td>
                    <td className="px-4 py-3.5">
                      {renderPricingModeBadge(tour.pricingMode)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {tour.pricingMode === "not_configured" ? (
                        <span className="text-slate-400">
                          Uses global ({globalSummary.baseCurrency},{" "}
                          {globalSummary.defaultTourPricingLevels} lvls)
                        </span>
                      ) : (
                        <div>
                          <span className="font-medium text-slate-900">
                            {tour.currencyCode ?? globalSummary.baseCurrency}
                          </span>
                          {" · "}
                          <span>
                            {tour.pricingLevelCount ??
                              globalSummary.defaultTourPricingLevels}{" "}
                            lvls
                          </span>
                          {tour.activeRuleCount > 0 ? (
                            <span className="ms-1.5 text-slate-500">
                              ({tour.activeRuleCount}{" "}
                              {tour.activeRuleCount === 1 ? "rule" : "rules"})
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {tour.availabilityMode === "custom_override"
                        ? "Custom"
                        : tour.availabilityMode === "inheriting_global"
                          ? "Global"
                          : "Not set"}
                    </td>
                    <td className="px-5 py-3.5 text-end">
                      {permissions.canManageTourPricing ? (
                        <Link
                          href={getTourPricingEditorHref(tour.tourId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <span>Manage Pricing</span>
                          <MaterialIcon
                            name="arrow_forward"
                            className="text-[14px]"
                          />
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400">
                          View only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
