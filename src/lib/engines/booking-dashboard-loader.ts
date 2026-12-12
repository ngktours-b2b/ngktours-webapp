import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  canManageEngineDefaults,
  canViewBookingEngine,
  canViewBulkPriceEditor,
  canViewPricingEngine,
} from "@/lib/engines/permissions";
import {
  extractCountOrNull,
  getRangeStartIso,
  PENDING_BOOKING_STATUSES,
  type BookingDashboardData,
  type BookingDashboardRange,
  type RecentBookingRow,
} from "@/lib/engines/booking-dashboard";

function isMissingRelationError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42703" ||
    Boolean(error.message && error.message.includes("does not exist"))
  );
}

const RECENT_BOOKINGS_LIMIT = 15;

/**
 * Loads live Booking Engine Dashboard metrics and recent bookings using the
 * verified staff caller's SSR Supabase session (RLS enforced; no service_role).
 *
 * Never fabricates zero counts when a query fails: failed metrics return `null`
 * along with an explicit `loadError` / `recentBookingsError`.
 */
export async function loadBookingDashboardData(
  supabase: SupabaseClient<Database>,
  staff: VerifiedStaffContext,
  range: BookingDashboardRange,
): Promise<BookingDashboardData> {
  const now = new Date();
  const rangeStartIso = getRangeStartIso(range, now);
  const iso24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const iso7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const iso30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const permissions = {
    canViewBookingEngine: canViewBookingEngine(staff),
    canViewPricingEngine: canViewPricingEngine(staff),
    canViewBulkPriceEditor: canViewBulkPriceEditor(staff),
    canManageGlobalDefaults: canManageEngineDefaults(staff),
    canManageTours:
      staff.roleSlugs.includes("super_admin") ||
      staff.permissions.includes("cms.content.manage"),
  };

  const countBookings = () => {
    const q = supabase
      .from("bookings")
      .select("id", { count: "exact", head: true });
    return rangeStartIso ? q.gte("created_at", rangeStartIso) : q;
  };

  const recentQuery = supabase
    .from("bookings")
    .select(
      "id, booking_reference, created_at, booking_status, payment_status, channel, agent_user_id",
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(RECENT_BOOKINGS_LIMIT);

  const scopedRecentQuery = rangeStartIso
    ? recentQuery.gte("created_at", rangeStartIso)
    : recentQuery;

  const [
    totalRes,
    pendingRes,
    confirmedRes,
    processingRes,
    cancelledRes,
    pendingPaymentsRes,
    paidRes,
    awaitingPaymentVerificationRes,
    awaitingStaffActionRes,
    last24hRes,
    last7dRes,
    last30dRes,
    recentRes,
  ] = await Promise.all([
    countBookings(),
    countBookings().in("booking_status", [...PENDING_BOOKING_STATUSES]),
    countBookings().eq("booking_status", "confirmed"),
    countBookings().eq("booking_status", "processing"),
    countBookings().eq("booking_status", "cancelled"),
    countBookings().eq("payment_status", "pending"),
    countBookings().eq("payment_status", "paid"),
    countBookings()
      .eq("booking_status", "unconfirmed")
      .eq("payment_status", "pending"),
    countBookings().in("booking_status", [
      "unconfirmed",
      "pending_confirmation",
      "processing",
      "on_request",
    ]),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .gte("created_at", iso24h),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .gte("created_at", iso7d),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .gte("created_at", iso30d),
    scopedRecentQuery,
  ]);

  const metricResults = [
    totalRes,
    pendingRes,
    confirmedRes,
    processingRes,
    cancelledRes,
    pendingPaymentsRes,
    paidRes,
    awaitingPaymentVerificationRes,
    awaitingStaffActionRes,
    last24hRes,
    last7dRes,
    last30dRes,
  ];

  const migrationPending =
    metricResults.some((r) => isMissingRelationError(r.error)) ||
    isMissingRelationError(recentRes.error);

  const hasNonMigrationMetricError = metricResults.some(
    (r) => r.error && !isMissingRelationError(r.error),
  );

  const loadError = hasNonMigrationMetricError
    ? "Some booking summary metrics could not be loaded. Failed counts are hidden rather than shown as zero."
    : null;

  let recentBookings: RecentBookingRow[] = [];
  let recentBookingsError: string | null = null;

  if (recentRes.error) {
    if (!isMissingRelationError(recentRes.error)) {
      recentBookingsError =
        "Recent bookings could not be loaded. Refresh or verify your booking permissions.";
    }
  } else if (recentRes.data && recentRes.data.length > 0) {
    const bookingIds = recentRes.data.map((b) => b.id);
    const agentIds = Array.from(
      new Set(
        recentRes.data
          .map((b) => b.agent_user_id)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const [itemsRes, profilesRes] = await Promise.all([
      supabase
        .from("booking_items")
        .select(
          "booking_id, service_type, service_title_snapshot, service_date, tour_id, created_at",
        )
        .in("booking_id", bookingIds)
        .order("service_date", { ascending: true })
        .order("created_at", { ascending: true }),
      agentIds.length > 0
        ? supabase
            .from("profiles")
            .select("id, full_name")
            .in("id", agentIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const itemsByBooking = new Map<
      string,
      Array<{
        service_type: string;
        service_title_snapshot: string;
        service_date: string;
        tour_id: string | null;
      }>
    >();

    if (!itemsRes.error && itemsRes.data) {
      for (const item of itemsRes.data) {
        const list = itemsByBooking.get(item.booking_id) ?? [];
        list.push(item);
        itemsByBooking.set(item.booking_id, list);
      }
    }

    const agentNameById = new Map<string, string>();
    if (!profilesRes.error && profilesRes.data) {
      for (const profile of profilesRes.data) {
        const name = profile.full_name?.trim();
        if (name) {
          agentNameById.set(profile.id, name);
        }
      }
    }

    recentBookings = recentRes.data.map((row) => {
      const items = itemsByBooking.get(row.id) ?? [];
      const primaryItem = items[0] ?? null;

      let agentLabel = "Direct / Staff";
      if (row.agent_user_id) {
        agentLabel = agentNameById.get(row.agent_user_id) ?? "B2B Agent";
      } else if (row.channel === "b2b_agent") {
        agentLabel = "B2B Agent";
      } else if (row.channel === "b2c_web") {
        agentLabel = "Direct Web";
      }

      return {
        id: row.id,
        bookingReference: row.booking_reference,
        bookingDate: row.created_at,
        serviceTitle: primaryItem?.service_title_snapshot ?? "Service item unavailable",
        serviceType: primaryItem?.service_type ?? null,
        tourId: primaryItem?.tour_id ?? null,
        extraItemCount: Math.max(0, items.length - 1),
        agentLabel,
        travelDate: primaryItem?.service_date ?? null,
        bookingStatus: row.booking_status,
        paymentStatus: row.payment_status,
      };
    });
  }

  return {
    range,
    migrationPending,
    loadError,
    counts: {
      totalBookings: extractCountOrNull(totalRes),
      pendingBookings: extractCountOrNull(pendingRes),
      confirmedBookings: extractCountOrNull(confirmedRes),
      processingBookings: extractCountOrNull(processingRes),
      cancelledBookings: extractCountOrNull(cancelledRes),
      pendingPayments: extractCountOrNull(pendingPaymentsRes),
      paidBookings: extractCountOrNull(paidRes),
      awaitingPaymentVerification: extractCountOrNull(
        awaitingPaymentVerificationRes,
      ),
      awaitingStaffAction: extractCountOrNull(awaitingStaffActionRes),
    },
    activityTrend: {
      last24Hours: extractCountOrNull(last24hRes),
      last7Days: extractCountOrNull(last7dRes),
      last30Days: extractCountOrNull(last30dRes),
    },
    recentBookings,
    recentBookingsError,
    permissions,
  };
}
