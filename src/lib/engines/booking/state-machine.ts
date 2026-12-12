import type {
  BookingPolicySnapshotPayload,
  BookingStatus,
  CancellationDeadlineEntry,
  PaymentStatus,
} from "@/types/booking-engine";

/**
 * Permanent booking reference format: NGK-YYYY-NNNNNN (6+ digits).
 * Generated server-side by PostgreSQL sequence `public.booking_reference_seq`.
 */
const BOOKING_REFERENCE_RE = /^NGK-\d{4}-\d{6,}$/;

export function isValidBookingReference(ref: string): boolean {
  return BOOKING_REFERENCE_RE.test(ref.trim());
}

/**
 * Independent Booking Status state machine.
 * Transitions here NEVER couple to or restrict `PaymentStatus`.
 */
const ALLOWED_BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  draft: [
    "unconfirmed",
    "pending_confirmation",
    "processing",
    "confirmed",
    "on_request",
    "cancelled",
    "expired",
  ],
  unconfirmed: [
    "pending_confirmation",
    "processing",
    "confirmed",
    "on_request",
    "cancelled",
    "expired",
  ],
  pending_confirmation: ["processing", "confirmed", "on_request", "cancelled", "expired"],
  processing: ["confirmed", "completed", "cancelled"],
  on_request: ["processing", "confirmed", "cancelled", "expired"],
  confirmed: ["completed", "cancelled", "no_show"],
  completed: [],
  cancelled: [],
  expired: [],
  no_show: [],
};

/**
 * Independent Payment Status state machine.
 * Transitions here NEVER couple to or restrict `BookingStatus`.
 */
const ALLOWED_PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  unpaid: ["pending", "authorized", "partially_paid", "paid", "failed", "voided"],
  pending: ["authorized", "partially_paid", "paid", "failed", "voided"],
  authorized: ["partially_paid", "paid", "voided", "failed"],
  partially_paid: ["paid", "partially_refunded", "refunded"],
  paid: ["partially_refunded", "refunded"],
  partially_refunded: ["refunded"],
  refunded: [],
  failed: ["pending", "authorized", "partially_paid", "paid", "voided"],
  voided: [],
};

export function canTransitionBookingStatus(
  from: BookingStatus,
  to: BookingStatus,
): boolean {
  if (from === to) return false;
  return ALLOWED_BOOKING_TRANSITIONS[from].includes(to);
}

export function canTransitionPaymentStatus(
  from: PaymentStatus,
  to: PaymentStatus,
): boolean {
  if (from === to) return false;
  return ALLOWED_PAYMENT_TRANSITIONS[from].includes(to);
}

export function getAllowedNextBookingStatuses(
  current: BookingStatus,
): readonly BookingStatus[] {
  return ALLOWED_BOOKING_TRANSITIONS[current];
}

export function getAllowedNextPaymentStatuses(
  current: PaymentStatus,
): readonly PaymentStatus[] {
  return ALLOWED_PAYMENT_TRANSITIONS[current];
}

/**
 * Builds an immutable cancellation policy snapshot payload at booking time
 * so future edits to `cms_cancellation_policies` never alter historical bookings.
 */
export function buildPolicySnapshotPayload(input: {
  cancellationPolicyId: string | null;
  policySlug: string | null;
  policyName: string;
  policySource?: "service_override" | "global_default";
  freeCancelHours: number | null;
  isRefundable: boolean;
  scheduledStartAt?: string | null;
  windows?: CancellationDeadlineEntry[];
  summary: string;
  capturedAt?: string;
}): BookingPolicySnapshotPayload {
  return {
    schemaVersion: 1,
    cancellationPolicyId: input.cancellationPolicyId,
    policySlug: input.policySlug,
    policyName: input.policyName.trim() || "Standard Policy",
    policySource: input.policySource ?? "global_default",
    freeCancelHours: input.freeCancelHours,
    isRefundable: input.isRefundable,
    scheduledStartAt: input.scheduledStartAt ?? null,
    windows: input.windows ?? [],
    summary: input.summary.trim(),
    capturedAt: input.capturedAt ?? new Date().toISOString(),
  };
}
