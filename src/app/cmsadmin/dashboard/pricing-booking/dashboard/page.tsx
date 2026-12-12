import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  BOOKING_DASHBOARD_RANGE_OPTIONS,
  getBookingStatusMeta,
  getPaymentStatusMeta,
  getRangeLabel,
  parseBookingDashboardRange,
} from "@/lib/engines/booking-dashboard";
import { loadBookingDashboardData } from "@/lib/engines/booking-dashboard-loader";
import { canReadAllBookings } from "@/lib/engines/permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Booking Engine Dashboard",
};

type PageProps = {
  searchParams: Promise<{ range?: string | string[] }>;
};

function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatMetricValue(value: number | null): string {
  return value === null ? "—" : value.toLocaleString("en-US");
}

export default async function CmsBookingDashboardPage({
  searchParams,
}: PageProps) {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canReadAllBookings(staff)) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 text-center shadow-xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Permission Required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account does not have permission to view all Booking Engine
          records. Contact a Super Admin if you need{" "}
          <code className="font-mono text-xs">tms.bookings.read</code>,{" "}
          <code className="font-mono text-xs">tms.bookings.manage</code>, or{" "}
          <code className="font-mono text-xs">tms.accounts.read</code> access.
        </p>
        <Link
          href="/cmsadmin/dashboard"
          className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const resolvedSearchParams = await searchParams;
  const range = parseBookingDashboardRange(resolvedSearchParams.range);

  const supabase = await getCachedSupabaseServerClient();
  const data = await loadBookingDashboardData(supabase, staff, range);
  const { counts, activityTrend, recentBookings, permissions } = data;

  const summaryCards: Array<{
    label: string;
    value: number | null;
    helper: string;
    accent?: string;
  }> = [
    {
      label: "Total Bookings",
      value: counts.totalBookings,
      helper: getRangeLabel(range),
    },
    {
      label: "Pending Bookings",
      value: counts.pendingBookings,
      helper: "Unconfirmed, pending or on request",
      accent: counts.pendingBookings && counts.pendingBookings > 0 ? "text-amber-700" : undefined,
    },
    {
      label: "Confirmed Bookings",
      value: counts.confirmedBookings,
      helper: "Confirmed for fulfillment",
      accent: "text-emerald-700",
    },
    {
      label: "Processing Bookings",
      value: counts.processingBookings,
      helper: "Paid, awaiting ticket/pass issuance",
      accent: counts.processingBookings && counts.processingBookings > 0 ? "text-blue-700" : undefined,
    },
    {
      label: "Cancelled Bookings",
      value: counts.cancelledBookings,
      helper: "Cancelled orders",
      accent: "text-rose-700",
    },
    {
      label: "Pending Payments",
      value: counts.pendingPayments,
      helper: "Payment status: pending",
      accent: counts.pendingPayments && counts.pendingPayments > 0 ? "text-amber-700" : undefined,
    },
    {
      label: "Paid Bookings",
      value: counts.paidBookings,
      helper: "Server-verified full payment",
      accent: "text-emerald-700",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Date Range Filter + Shortcuts */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Pricing &amp; Booking Engine
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Booking Engine Dashboard
            </h1>
            <p className="text-sm text-slate-600">
              Live operational overview of engine bookings, payment verification
              status, and recent activity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Date Range Filter */}
            <nav
              aria-label="Booking date range filter"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1"
            >
              {BOOKING_DASHBOARD_RANGE_OPTIONS.map((opt) => {
                const active = opt.value === range;
                const href =
                  opt.value === "30d"
                    ? "/cmsadmin/dashboard/pricing-booking/dashboard"
                    : `/cmsadmin/dashboard/pricing-booking/dashboard?range=${opt.value}`;
                return (
                  <Link
                    key={opt.value}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Navigation Shortcuts to Booking Engine Management Sections */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {permissions.canViewBookingEngine ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/booking-engine"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-700"
            >
              <MaterialIcon name="rule" className="text-[16px]" />
              <span>Booking Engine Rules</span>
            </Link>
          ) : null}
          {permissions.canViewPricingEngine ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/pricing-engine"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-700"
            >
              <MaterialIcon name="payments" className="text-[16px]" />
              <span>Pricing Engine</span>
            </Link>
          ) : null}
          {permissions.canViewBulkPriceEditor ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/bulk-price-editor"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-700"
            >
              <MaterialIcon name="table_chart" className="text-[16px]" />
              <span>Bulk Price Editor</span>
            </Link>
          ) : null}
          {permissions.canManageGlobalDefaults ? (
            <Link
              href="/cmsadmin/dashboard/settings/pricing-availability"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-700"
            >
              <MaterialIcon name="tune" className="text-[16px]" />
              <span>Pricing &amp; Availability Settings</span>
            </Link>
          ) : null}
        </div>
      </section>

      {/* Migration Pending or Load Error Alerts */}
      {data.migrationPending ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <p className="font-semibold">Booking Engine tables are not yet applied</p>
          <p className="mt-0.5 text-xs text-amber-800">
            Apply <code className="font-mono">database-ngk-patch.sql</code> in the
            Supabase SQL Editor to initialize <code className="font-mono">public.bookings</code>{" "}
            and <code className="font-mono">public.booking_items</code>.
          </p>
        </div>
      ) : null}

      {data.loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {data.loadError}
        </div>
      ) : null}

      {/* 1. Dashboard Overview Summary Cards */}
      <section aria-labelledby="booking-summary-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="booking-summary-heading"
            className="text-base font-semibold text-slate-900"
          >
            Operational Summary
          </h2>
          <span className="text-xs text-slate-500">
            Showing {getRangeLabel(range).toLowerCase()}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {card.label}
              </p>
              <p
                className={`mt-2 text-2xl font-bold tracking-tight ${
                  card.value === null
                    ? "text-slate-400"
                    : card.accent ?? "text-slate-900"
                }`}
              >
                {formatMetricValue(card.value)}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-slate-500">
                {card.value === null ? "Data unavailable" : card.helper}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Operational Visibility (Action Queue + Activity Windows) */}
      <section aria-labelledby="operational-visibility-heading" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="operational-visibility-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Bookings Awaiting Staff Action
            </h2>
            {counts.awaitingStaffAction !== null && counts.awaitingStaffAction > 0 ? (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                {counts.awaitingStaffAction} active
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                Queue clear
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-amber-200/80 bg-amber-50/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-900">
                  Pending Payment Verification
                </span>
                <MaterialIcon name="payments" className="text-[18px] text-amber-700" />
              </div>
              <p className="mt-1.5 text-xl font-bold text-amber-900">
                {formatMetricValue(counts.awaitingPaymentVerification)}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800/90">
                Unconfirmed bookings with pending payment (e.g. bank transfer / BNPL).
              </p>
            </div>

            <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-900">
                  Manual Fulfillment Processing
                </span>
                <MaterialIcon name="confirmation_number" className="text-[18px] text-blue-700" />
              </div>
              <p className="mt-1.5 text-xl font-bold text-blue-900">
                {formatMetricValue(counts.processingBookings)}
              </p>
              <p className="mt-0.5 text-[11px] text-blue-800/90">
                Paid bookings awaiting manual ticket or pass issuance.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Booking Volume Windows
            </h2>
            <span className="text-xs text-slate-500">Rolling UTC periods</span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Last 24 Hours
              </p>
              <p className="mt-1.5 text-xl font-bold text-slate-900">
                {formatMetricValue(activityTrend.last24Hours)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">New orders</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Last 7 Days
              </p>
              <p className="mt-1.5 text-xl font-bold text-slate-900">
                {formatMetricValue(activityTrend.last7Days)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Weekly volume</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Last 30 Days
              </p>
              <p className="mt-1.5 text-xl font-bold text-slate-900">
                {formatMetricValue(activityTrend.last30Days)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Monthly volume</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Recent Bookings Table */}
      <section
        aria-labelledby="recent-bookings-heading"
        className="rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="recent-bookings-heading"
              className="text-base font-semibold text-slate-900"
            >
              Recent Bookings
            </h2>
            <p className="text-xs text-slate-500">
              Latest {recentBookings.length} booking
              {recentBookings.length === 1 ? "" : "s"} in {getRangeLabel(range).toLowerCase()}
            </p>
          </div>
          {permissions.canViewBookingEngine ? (
            <Link
              href="/cmsadmin/dashboard/pricing-booking/booking-engine"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              <span>Workflow &amp; Status Rules</span>
              <MaterialIcon name="arrow_forward" className="text-[15px]" />
            </Link>
          ) : null}
        </div>

        {data.recentBookingsError ? (
          <div className="p-5">
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {data.recentBookingsError}
            </div>
          </div>
        ) : recentBookings.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <MaterialIcon
              name="receipt_long"
              className="mx-auto text-[32px] text-slate-300"
            />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No bookings recorded for {getRangeLabel(range).toLowerCase()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              New bookings submitted through the Booking Engine will appear here
              automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Booking Reference</th>
                  <th className="px-4 py-3">Booking Date</th>
                  <th className="px-4 py-3">Service / Tour</th>
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">Travel Date</th>
                  <th className="px-4 py-3">Booking Status</th>
                  <th className="px-5 py-3">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {recentBookings.map((row) => {
                  const bookingMeta = getBookingStatusMeta(row.bookingStatus);
                  const paymentMeta = getPaymentStatusMeta(row.paymentStatus);
                  const canLinkTour =
                    Boolean(row.tourId) && permissions.canManageTours;

                  return (
                    <tr
                      key={row.id}
                      className="transition hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-5 py-3 font-mono font-semibold text-slate-900">
                        {row.bookingReference}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {formatShortDate(row.bookingDate)}
                      </td>
                      <td className="max-w-[260px] px-4 py-3">
                        {canLinkTour ? (
                          <Link
                            href={`/cmsadmin/dashboard/content/tours/${row.tourId}`}
                            className="font-medium text-blue-700 hover:underline"
                          >
                            {row.serviceTitle}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-900">
                            {row.serviceTitle}
                          </span>
                        )}
                        {row.extraItemCount > 0 ? (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            +{row.extraItemCount} more
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {row.agentLabel}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {formatShortDate(row.travelDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${bookingMeta.className}`}
                        >
                          {bookingMeta.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${paymentMeta.className}`}
                        >
                          {paymentMeta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
