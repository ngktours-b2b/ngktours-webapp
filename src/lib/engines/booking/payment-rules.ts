import type {
  BookingPaymentMethod,
  BookingStatus,
  BookingVoucherSnapshotPayload,
  PaymentStatus,
  PaymentVerificationOutcome,
  TourFulfillmentType,
} from "@/types/booking-engine";

export interface ResolvedPaymentOutcome {
  paymentStatus: PaymentStatus;
  bookingStatus: BookingStatus;
  issueVoucher: boolean;
}

/**
 * Resolves independent booking_status and payment_status transitions according to
 * Phase 4 NGK Tours booking & payment rules:
 *
 * - Instant booking + verified gateway payment → Paid / Confirmed (+ auto voucher)
 * - Ticket/pass required + verified payment    → Paid / Processing (staff completes issuance)
 * - BNPL / bank transfer awaiting verification → Pending / Unconfirmed
 * - Bank payment verified by authorized staff  → Paid / Confirmed (instant) or Processing (ticket_required)
 * - Failed gateway payment                     → Failed / Unconfirmed
 * - Cancelled gateway payment                  → Voided / Cancelled
 */
export function resolveBookingAndPaymentOutcome(input: {
  paymentMethod: BookingPaymentMethod;
  paymentOutcome: PaymentVerificationOutcome;
  fulfillmentType: TourFulfillmentType;
}): ResolvedPaymentOutcome {
  const { paymentMethod, paymentOutcome, fulfillmentType } = input;

  if (paymentOutcome === "pending") {
    return {
      paymentStatus: "pending",
      bookingStatus: "unconfirmed",
      issueVoucher: false,
    };
  }

  if (paymentOutcome === "failed") {
    return {
      paymentStatus: "failed",
      bookingStatus: "unconfirmed",
      issueVoucher: false,
    };
  }

  if (paymentOutcome === "cancelled") {
    return {
      paymentStatus: "voided",
      bookingStatus: "cancelled",
      issueVoucher: false,
    };
  }

  // paymentOutcome === "paid" (only reached after server-verified gateway webhook or authorized staff bank verification)
  if (paymentMethod === "bnpl") {
    // BNPL bookings always start pending/unconfirmed until settled by finance/staff verification.
    return {
      paymentStatus: "paid",
      bookingStatus: fulfillmentType === "ticket_required" ? "processing" : "confirmed",
      issueVoucher: fulfillmentType === "instant",
    };
  }

  if (fulfillmentType === "ticket_required") {
    return {
      paymentStatus: "paid",
      bookingStatus: "processing",
      issueVoucher: false,
    };
  }

  return {
    paymentStatus: "paid",
    bookingStatus: "confirmed",
    issueVoucher: true,
  };
}

/**
 * Determines the initial booking & payment statuses at booking creation time.
 *
 * Security rule: NEVER mark a booking Paid on client submission or redirect.
 * Both BNPL / bank transfer and gateway-initiated bookings start as:
 *   payment_status = "pending", booking_status = "unconfirmed"
 * until verified server-side via gateway callback/webhook or authorized staff verification.
 */
export function resolveInitialStorefrontBookingStatus(
  paymentMethod: BookingPaymentMethod,
): ResolvedPaymentOutcome {
  void paymentMethod;
  return {
    paymentStatus: "pending",
    bookingStatus: "unconfirmed",
    issueVoucher: false,
  };
}

/**
 * Builds an immutable voucher payload for eligible instant-confirmed bookings.
 * Preserves the permanent `NGK-YYYY-NNNNNN` booking reference.
 */
export function buildBookingVoucherPayload(input: {
  bookingReference: string;
  tourId: string;
  tourTitle: string;
  serviceDate: string;
  leadGuestName: string;
  adults: number;
  children: number;
  infants: number;
  extras: Array<{
    id: string;
    name: string;
    quantity: number;
    totalMinor: number;
  }>;
  currencyCode: string;
  totalMinor: number;
  issuedAt?: string;
}): BookingVoucherSnapshotPayload {
  const ref = input.bookingReference.trim();
  return {
    schemaVersion: 1,
    voucherCode: `VCH-${ref}`,
    bookingReference: ref,
    tourId: input.tourId,
    tourTitle: input.tourTitle.trim() || "NGK Tour",
    serviceDate: input.serviceDate,
    leadGuestName: input.leadGuestName.trim(),
    adults: input.adults,
    children: input.children,
    infants: input.infants,
    extras: input.extras,
    currencyCode: input.currencyCode,
    totalMinor: input.totalMinor,
    issuedAt: input.issuedAt ?? new Date().toISOString(),
  };
}

/**
 * Maps a tour's confirmation mode / ticket requirement metadata into a fulfillment type.
 * - `on_request` or explicit `requiresTicketPass` → `ticket_required` (stays in `processing` until staff issues tickets)
 * - otherwise → `instant` (auto-confirmed + auto-voucher once paid)
 */
export function resolveTourFulfillmentType(input: {
  confirmationMode?: "instant" | "on_request" | null;
  requiresTicketPass?: boolean | null;
}): TourFulfillmentType {
  if (input.requiresTicketPass === true || input.confirmationMode === "on_request") {
    return "ticket_required";
  }
  return "instant";
}
