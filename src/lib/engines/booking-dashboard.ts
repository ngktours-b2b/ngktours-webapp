import type { BookingStatus, PaymentStatus } from "@/types/booking-engine";

export type BookingDashboardRange = "7d" | "30d" | "90d" | "all";

export interface BookingDashboardRangeOption {
  value: BookingDashboardRange;
  label: string;
}

export const BOOKING_DASHBOARD_RANGE_OPTIONS: readonly BookingDashboardRangeOption[] = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
  { value: "all", label: "All Time" },
] as const;

export function parseBookingDashboardRange(
  raw: string | string[] | undefined,
): BookingDashboardRange {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "7d" || value === "30d" || value === "90d" || value === "all") {
    return value;
  }
  return "30d";
}

export function getRangeStartIso(
  range: BookingDashboardRange,
  now: Date = new Date(),
): string | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function getRangeLabel(range: BookingDashboardRange): string {
  return (
    BOOKING_DASHBOARD_RANGE_OPTIONS.find((opt) => opt.value === range)?.label ??
    "Last 30 Days"
  );
}

/**
 * Existing booking statuses treated as "Pending" in operational summary counts.
 * Uses only real statuses from `BOOKING_STATUSES` (`public.bookings.booking_status`).
 */
export const PENDING_BOOKING_STATUSES: readonly BookingStatus[] = [
  "unconfirmed",
  "pending_confirmation",
  "on_request",
] as const;

export const BOOKING_STATUS_BADGE_META: Record<
  string,
  { label: string; className: string }
> = {
  draft: {
    label: "Draft",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
  unconfirmed: {
    label: "Unconfirmed",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  pending_confirmation: {
    label: "Pending Confirmation",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  processing: {
    label: "Processing",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  confirmed: {
    label: "Confirmed",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  on_request: {
    label: "On Request",
    className: "border-violet-200 bg-violet-50 text-violet-700",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  completed: {
    label: "Completed",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  expired: {
    label: "Expired",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
  no_show: {
    label: "No Show",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
};

export const PAYMENT_STATUS_BADGE_META: Record<
  string,
  { label: string; className: string }
> = {
  unpaid: {
    label: "Unpaid",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
  pending: {
    label: "Pending",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  authorized: {
    label: "Authorized",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  partially_paid: {
    label: "Partially Paid",
    className: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  paid: {
    label: "Paid",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  partially_refunded: {
    label: "Partially Refunded",
    className: "border-violet-200 bg-violet-50 text-violet-700",
  },
  refunded: {
    label: "Refunded",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
  failed: {
    label: "Failed",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  voided: {
    label: "Voided",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
};

export function getBookingStatusMeta(status: BookingStatus | string) {
  return (
    BOOKING_STATUS_BADGE_META[status] ?? {
      label: status,
      className: "border-slate-200 bg-slate-100 text-slate-700",
    }
  );
}

export function getPaymentStatusMeta(status: PaymentStatus | string) {
  return (
    PAYMENT_STATUS_BADGE_META[status] ?? {
      label: status,
      className: "border-slate-200 bg-slate-100 text-slate-700",
    }
  );
}

export interface BookingDashboardCounts {
  totalBookings: number | null;
  pendingBookings: number | null;
  confirmedBookings: number | null;
  processingBookings: number | null;
  cancelledBookings: number | null;
  pendingPayments: number | null;
  paidBookings: number | null;
  awaitingPaymentVerification: number | null;
  awaitingStaffAction: number | null;
}

export interface BookingActivityTrend {
  last24Hours: number | null;
  last7Days: number | null;
  last30Days: number | null;
}

export interface RecentBookingRow {
  id: string;
  bookingReference: string;
  bookingDate: string;
  serviceTitle: string;
  serviceType: string | null;
  tourId: string | null;
  extraItemCount: number;
  agentLabel: string;
  travelDate: string | null;
  bookingStatus: string;
  paymentStatus: string;
}

export interface BookingDashboardPermissions {
  canViewBookingEngine: boolean;
  canViewPricingEngine: boolean;
  canViewBulkPriceEditor: boolean;
  canManageGlobalDefaults: boolean;
  canManageTours: boolean;
}

export interface BookingDashboardData {
  range: BookingDashboardRange;
  migrationPending: boolean;
  loadError: string | null;
  counts: BookingDashboardCounts;
  activityTrend: BookingActivityTrend;
  recentBookings: RecentBookingRow[];
  recentBookingsError: string | null;
  permissions: BookingDashboardPermissions;
}

export function extractCountOrNull(result: {
  count: number | null;
  error: { code?: string; message?: string } | null;
}): number | null {
  if (result.error || typeof result.count !== "number") {
    return null;
  }
  return result.count;
}
