"use server";

import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import {
  getVerifiedStaffContext,
  getVerifiedStorefrontUserContext,
} from "@/lib/auth/staff-auth";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import {
  calculateCancellationDeadlines,
  resolveEffectiveCancellationPolicy,
} from "@/lib/engines/booking/cancellation-policy";
import {
  buildBookingVoucherPayload,
  resolveBookingAndPaymentOutcome,
  resolveInitialStorefrontBookingStatus,
  resolveTourFulfillmentType,
} from "@/lib/engines/booking/payment-rules";
import {
  createBooking,
  getBookingById,
  recordBookingPaymentOutcome,
} from "@/lib/engines/booking/service";
import { buildPolicySnapshotPayload } from "@/lib/engines/booking/state-machine";
import { buildTourPricingSnapshot } from "@/lib/engines/pricing/tour-calculator";
import {
  evaluateStorefrontTourViaScopedRpc,
  loadStorefrontTourCalendarSelectableDates,
} from "@/lib/engines/storefront-evaluation-loader";
import { parseTourPricingOverrideSettings } from "@/lib/engines/tour-settings-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AvailabilityCheckResult,
  BookingPaymentMethod,
  BookingRecord,
  SelectedTourExtraInput,
  TourExtraItem,
  TourPriceQuoteResult,
} from "@/types/booking-engine";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface StorefrontTourQuoteActionResult {
  ok: boolean;
  error?: string;
  available?: boolean;
  availability?: AvailabilityCheckResult;
  quote?: Extract<TourPriceQuoteResult, { ok: true }> | null;
  availableExtras?: TourExtraItem[];
  cancellationSummary?: string;
  fulfillmentType?: "instant" | "ticket_required";
}

export interface CreateStorefrontTourBookingInput {
  tourId: string;
  tourTitle: string;
  tourSlug: string;
  serviceDate: string;
  adults: number;
  children: number;
  infants: number;
  selectedExtras: SelectedTourExtraInput[];
  leadGuestName: string;
  leadGuestEmail: string;
  leadGuestPhone: string;
  leadGuestNationality?: string | null;
  specialRequests?: string;
  paymentMethod: BookingPaymentMethod;
  idempotencyKey: string;
}

export interface CreateStorefrontTourBookingResult {
  ok: boolean;
  error?: string;
  booking?: BookingRecord;
  paymentMessage?: string;
}

function sanitizeExtrasInput(
  raw: SelectedTourExtraInput[] | undefined,
): SelectedTourExtraInput[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: SelectedTourExtraInput[] = [];
  for (const item of raw) {
    if (!item || typeof item.extraId !== "string") continue;
    const extraId = item.extraId.trim();
    const qty = Math.trunc(Number(item.quantity));
    if (!extraId || !Number.isFinite(qty) || qty <= 0 || qty > 500) continue;
    cleaned.push({ extraId, quantity: qty });
  }
  return cleaned;
}

/**
 * Resolves Tour Detail calendar buckets for an inclusive month/range using the
 * central Availability Engine (same rules as single-date booking).
 * Returns selectable dates plus closed/non-operating/blackout dates for UI markers.
 */
export async function loadStorefrontTourCalendarAvailabilityAction(input: {
  tourId: string;
  fromDate: string;
  toDate: string;
  adults?: number;
  children?: number;
  infants?: number;
}): Promise<
  | { ok: true; selectableDates: string[]; closedDates: string[] }
  | { ok: false; error: string }
> {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (!mfa.ok) {
    return {
      ok: false,
      error: "Multi-factor authentication verification is required to view pricing.",
    };
  }

  const viewer = await getVerifiedStorefrontUserContext(supabase);
  if (!viewer || !canViewStorefrontPrices(viewer)) {
    return {
      ok: false,
      error: "Approved B2B agent or authorized staff access is required to view pricing.",
    };
  }

  if (!UUID_RE.test(input.tourId)) {
    return { ok: false, error: "Invalid tour identifier." };
  }
  if (!ISO_DATE_RE.test(input.fromDate) || !ISO_DATE_RE.test(input.toDate)) {
    return { ok: false, error: "Invalid calendar date range." };
  }
  if (input.fromDate > input.toDate) {
    return { ok: false, error: "Invalid calendar date range." };
  }

  // Cap range to keep calendar requests bounded (about two months).
  const fromMs = Date.parse(`${input.fromDate}T00:00:00.000Z`);
  const toMs = Date.parse(`${input.toDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(fromMs) ||
    !Number.isFinite(toMs) ||
    toMs - fromMs > 62 * 86_400_000
  ) {
    return { ok: false, error: "Calendar range is too large." };
  }

  const adults = Math.trunc(Number(input.adults ?? 1));
  const children = Math.trunc(Number(input.children ?? 0));
  const infants = Math.trunc(Number(input.infants ?? 0));
  if (!Number.isFinite(adults) || adults < 1 || adults > 500) {
    return { ok: false, error: "At least 1 adult is required." };
  }
  if (!Number.isFinite(children) || children < 0 || children > 500) {
    return { ok: false, error: "Invalid children count." };
  }
  if (!Number.isFinite(infants) || infants < 0 || infants > 50) {
    return { ok: false, error: "Invalid infants count." };
  }

  const rl = await enforceRateLimit({
    key: `storefront:tour:calendar:${viewer.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many calendar requests. Please try again shortly." };
  }

  const requestedPax = adults + children + infants;
  return loadStorefrontTourCalendarSelectableDates(
    supabase,
    {
      tourId: input.tourId,
      fromDate: input.fromDate,
      toDate: input.toDate,
      requestedPax,
    },
    viewer,
  );
}

/**
 * Evaluates date availability, date-specific pricing quote, and permitted tour extras
 * for an authenticated, approved B2B agent or authorized staff member.
 *
 * Anonymous, pending, rejected, and suspended users are rejected server-side with zero
 * pricing data exposed.
 */
export async function evaluateStorefrontTourBookingAction(input: {
  tourId: string;
  serviceDate: string;
  adults: number;
  children: number;
  infants?: number;
  selectedExtras?: SelectedTourExtraInput[];
}): Promise<StorefrontTourQuoteActionResult> {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (!mfa.ok) {
    return {
      ok: false,
      error: "Multi-factor authentication verification is required to view pricing.",
    };
  }

  const viewer = await getVerifiedStorefrontUserContext(supabase);

  if (!viewer || !canViewStorefrontPrices(viewer)) {
    return {
      ok: false,
      error: "Approved B2B agent or authorized staff access is required to view pricing.",
    };
  }

  if (!UUID_RE.test(input.tourId)) {
    return { ok: false, error: "Invalid tour identifier." };
  }
  if (!ISO_DATE_RE.test(input.serviceDate)) {
    return { ok: false, error: "Invalid travel date." };
  }

  const adults = Math.trunc(Number(input.adults));
  const children = Math.trunc(Number(input.children));
  const infants = Math.trunc(Number(input.infants ?? 0));
  if (!Number.isFinite(adults) || adults < 1 || adults > 500) {
    return { ok: false, error: "At least 1 adult is required." };
  }
  if (!Number.isFinite(children) || children < 0 || children > 500) {
    return { ok: false, error: "Invalid children count." };
  }
  if (!Number.isFinite(infants) || infants < 0 || infants > 50) {
    return { ok: false, error: "Invalid infants count." };
  }

  const rl = await enforceRateLimit({
    key: `storefront:tour:quote:${viewer.userId}`,
    limit: 120,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many quote requests. Please try again shortly." };
  }

  const selectedExtras = sanitizeExtrasInput(input.selectedExtras);
  const evalRes = await evaluateStorefrontTourViaScopedRpc(
    supabase,
    {
      tourId: input.tourId,
      serviceDate: input.serviceDate,
      adults,
      children,
      infants,
      selectedExtras,
    },
    viewer,
  );

  if (!evalRes.ok) {
    return {
      ok: false,
      error: evalRes.error,
    };
  }

  const { evaluation, pricingConfig, defaults } = evalRes.bundle;

  const override = pricingConfig
    ? parseTourPricingOverrideSettings(pricingConfig.overrideSettings)
    : null;
  const availableExtras = (override?.extras ?? []).filter((e) => e.isActive);

  if (!evaluation.available) {
    return {
      ok: true,
      available: false,
      availability: evaluation.availability,
      quote: null,
      availableExtras,
    };
  }

  if (!evaluation.quote || !evaluation.quote.ok) {
    return {
      ok: false,
      available: true,
      availability: evaluation.availability,
      error:
        evaluation.quote && !evaluation.quote.ok
          ? evaluation.quote.message
          : "Pricing is not configured for this tour.",
      availableExtras,
    };
  }

  const isRefundable = pricingConfig?.isRefundable ?? defaults.isRefundable;
  const cancellationSummary = isRefundable
    ? "Refundable according to effective cancellation policy windows."
    : "Non-refundable booking.";

  const fulfillmentType = resolveTourFulfillmentType({
    confirmationMode:
      evaluation.availability.status === "on_request" ? "on_request" : "instant",
  });

  return {
    ok: true,
    available: true,
    availability: evaluation.availability,
    quote: evaluation.quote,
    availableExtras,
    cancellationSummary,
    fulfillmentType,
  };
}

/**
 * Creates a real, transactional Tour Booking through the central Booking Engine.
 *
 * Security & Integrity guarantees:
 * - Requires active, approved B2B agent or authorized staff (`canViewStorefrontPrices`).
 * - Revalidates availability, booking cutoff, passenger rules, permitted extras, and
 *   current pricing on the server (NEVER trusts client-submitted quotes/totals).
 * - Persists permanent `NGK-YYYY-NNNNNN` reference, immutable pricing snapshot,
 *   immutable cancellation policy snapshot, and audit history atomically via `engine_create_booking`.
 * - Enforces idempotency via `idempotencyKey`.
 * - NEVER marks a booking `paid` from client submission; starts `pending` / `unconfirmed`.
 */
export async function createStorefrontTourBookingAction(
  input: CreateStorefrontTourBookingInput,
): Promise<CreateStorefrontTourBookingResult> {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (!mfa.ok) {
    return {
      ok: false,
      error:
        "Multi-factor authentication verification is required before creating bookings.",
    };
  }

  const viewer = await getVerifiedStorefrontUserContext(supabase);

  if (!viewer || !canViewStorefrontPrices(viewer)) {
    return {
      ok: false,
      error:
        "Only approved, active B2B agents or authorized staff may create bookings.",
    };
  }

  if (!UUID_RE.test(input.tourId)) {
    return { ok: false, error: "Invalid tour identifier." };
  }
  if (!ISO_DATE_RE.test(input.serviceDate)) {
    return { ok: false, error: "Please choose a valid travel date." };
  }

  const leadGuestName = input.leadGuestName.trim();
  const leadGuestEmail = input.leadGuestEmail.trim().toLowerCase();
  const leadGuestPhone = input.leadGuestPhone.trim();
  if (leadGuestName.length < 2 || leadGuestName.length > 160) {
    return { ok: false, error: "Lead guest full name must be 2–160 characters." };
  }
  if (!EMAIL_RE.test(leadGuestEmail) || leadGuestEmail.length > 254) {
    return { ok: false, error: "Please enter a valid lead guest email address." };
  }
  if (leadGuestPhone.length > 40) {
    return { ok: false, error: "Phone number is too long." };
  }

  const adults = Math.trunc(Number(input.adults));
  const children = Math.trunc(Number(input.children));
  const infants = Math.trunc(Number(input.infants ?? 0));
  if (!Number.isFinite(adults) || adults < 1 || adults > 500) {
    return { ok: false, error: "At least 1 adult is required." };
  }
  if (!Number.isFinite(children) || children < 0 || children > 500) {
    return { ok: false, error: "Invalid children count." };
  }
  if (!Number.isFinite(infants) || infants < 0 || infants > 50) {
    return { ok: false, error: "Invalid infants count." };
  }

  const paymentMethod: BookingPaymentMethod =
    input.paymentMethod === "bnpl" ||
    input.paymentMethod === "bank_transfer" ||
    input.paymentMethod === "gateway"
      ? input.paymentMethod
      : "bank_transfer";

  const idempotencyKey = input.idempotencyKey.trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return { ok: false, error: "Missing or invalid booking idempotency key." };
  }

  const rl = await enforceRateLimit({
    key: `storefront:tour:book:${viewer.userId}`,
    limit: 20,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Too many booking attempts. Please wait a moment and try again.",
    };
  }

  const selectedExtras = sanitizeExtrasInput(input.selectedExtras);

  // 1) Server-side revalidation of availability, cutoff, passengers, extras & pricing
  const evalRes = await evaluateStorefrontTourViaScopedRpc(
    supabase,
    {
      tourId: input.tourId,
      serviceDate: input.serviceDate,
      adults,
      children,
      infants,
      selectedExtras,
    },
    viewer,
  );

  if (!evalRes.ok) {
    return {
      ok: false,
      error: evalRes.error,
    };
  }

  const {
    evaluation,
    pricingConfig,
    defaults,
    globalCancellationWindows: globalWindows,
    serviceCancellationWindows: serviceWindows,
  } = evalRes.bundle;

  if (!evaluation.available) {
    return {
      ok: false,
      error:
        evaluation.availability.reason ||
        "The selected travel date is not available for booking.",
    };
  }

  if (!evaluation.quote || !evaluation.quote.ok) {
    return {
      ok: false,
      error:
        evaluation.quote && !evaluation.quote.ok
          ? evaluation.quote.message
          : "Unable to calculate authoritative pricing for this tour.",
    };
  }

  // Validate that every submitted extra is active & configured on this tour
  const override = pricingConfig
    ? parseTourPricingOverrideSettings(pricingConfig.overrideSettings)
    : null;
  const activeExtraIds = new Set(
    (override?.extras ?? []).filter((e) => e.isActive).map((e) => e.id),
  );
  for (const extra of selectedExtras) {
    if (!activeExtraIds.has(extra.extraId)) {
      return {
        ok: false,
        error: "One or more selected extras are no longer available for this tour.",
      };
    }
  }

  const quote = evaluation.quote;

  // 2) Resolve effective cancellation policy & build immutable policy snapshot
  const effectivePolicy = pricingConfig
    ? resolveEffectiveCancellationPolicy({
        config: pricingConfig,
        globalIsRefundable: defaults.isRefundable,
        globalWindows,
        serviceWindows,
      })
    : {
        ok: true as const,
        policy: {
          isRefundable: defaults.isRefundable,
          policySource: "global_default" as const,
          cancellationPolicyId: defaults.cancellationPolicyId,
          policySlug: null,
          policyName: defaults.isRefundable
            ? "Refundable Cancellation Policy"
            : "Non-Refundable",
          summary: defaults.isRefundable
            ? "Time-based cancellation windows apply."
            : "Non-refundable booking.",
          windows: globalWindows.filter((w) => w.isActive),
        },
      };

  if (!effectivePolicy.ok) {
    return { ok: false, error: effectivePolicy.error };
  }

  const scheduledStartAt = `${input.serviceDate}T09:00:00Z`;
  const deadlines = calculateCancellationDeadlines(
    scheduledStartAt,
    effectivePolicy.policy.windows,
  );
  const policySnapshot = buildPolicySnapshotPayload({
    cancellationPolicyId: effectivePolicy.policy.cancellationPolicyId,
    policySlug: effectivePolicy.policy.policySlug,
    policyName: effectivePolicy.policy.policyName,
    policySource: effectivePolicy.policy.policySource,
    freeCancelHours: null,
    isRefundable: effectivePolicy.policy.isRefundable,
    scheduledStartAt,
    windows: deadlines,
    summary: effectivePolicy.policy.summary,
  });

  // 3) Build immutable pricing snapshot (including adjustments, discount, extras & tax)
  const basePricingSnapshot = buildTourPricingSnapshot(input.tourId, quote);
  const pricingSnapshot = {
    ...basePricingSnapshot,
    adjustmentMinor: quote.adjustmentMinor,
    appliedAdjustmentNames: quote.appliedAdjustmentNames,
    appliedDiscountName: quote.appliedDiscountName,
    extrasMinor: quote.extrasMinor,
    appliedExtras: quote.appliedExtras,
  };

  // 4) Resolve initial statuses — NEVER mark Paid from client submission
  const initialStatus = resolveInitialStorefrontBookingStatus(paymentMethod);
  const fulfillmentType = resolveTourFulfillmentType({
    confirmationMode:
      evaluation.availability.status === "on_request" ? "on_request" : "instant",
  });

  const created = await createBooking(supabase, viewer.userId, {
    channel: viewer.accountType === "agent" ? "b2b_portal" : "storefront",
    bookingStatus: initialStatus.bookingStatus,
    paymentStatus: initialStatus.paymentStatus,
    leadGuestName,
    leadGuestEmail,
    leadGuestPhone,
    leadGuestNationality: input.leadGuestNationality?.trim() || null,
    agentUserId: viewer.accountType === "agent" ? viewer.userId : null,
    customerUserId: null,
    currencyCode: quote.currencyCode,
    subtotalMinor: quote.subtotalMinor,
    discountMinor: quote.discountMinor,
    taxMinor: quote.taxMinor,
    totalMinor: quote.totalMinor,
    specialRequests: input.specialRequests?.trim() ?? "",
    idempotencyKey,
    bookingLevelPolicySnapshot: policySnapshot,
    metadata: {
      paymentMethod,
      fulfillmentType,
      source: "storefront_tour_booking_engine",
      selectedExtras: quote.appliedExtras,
    },
    items: [
      {
        serviceType: "tour",
        serviceId: input.tourId,
        serviceTitleSnapshot: input.tourTitle.trim() || "NGK Tour",
        serviceSlugSnapshot: input.tourSlug.trim() || input.tourId,
        serviceDate: input.serviceDate,
        serviceStartAt: scheduledStartAt,
        adults: quote.adults,
        children: quote.children,
        infants: quote.infants,
        quantity: 1,
        currencyCode: quote.currencyCode,
        unitPriceMinor: quote.adultUnitMinor,
        subtotalMinor: quote.subtotalMinor,
        discountMinor: quote.discountMinor,
        taxMinor: quote.taxMinor,
        totalMinor: quote.totalMinor,
        itemStatus: "pending",
        serviceDetailsSnapshot: {
          extras: quote.appliedExtras.map((e) => ({
            id: e.extraId,
            name: e.name,
            quantity: e.quantity,
            totalMinor: e.lineTotalMinor,
          })),
          fulfillmentType,
          timezone: evaluation.availability.effectiveTimezone,
        },
        pricingSnapshot,
        policySnapshot,
      },
    ],
  });

  if (!created.ok) {
    return { ok: false, error: created.error };
  }

  const paymentMessage =
    paymentMethod === "gateway"
      ? "Booking saved as Unconfirmed (Payment Pending). Online payment gateway settlement requires an approved gateway webhook."
      : paymentMethod === "bnpl"
        ? "Booking saved as Unconfirmed (Payment Pending) under BNPL awaiting verification."
        : "Booking saved as Unconfirmed (Payment Pending) awaiting bank transfer verification by staff.";

  return {
    ok: true,
    booking: created.data,
    paymentMessage,
  };
}

/**
 * Authorized staff action to verify a bank transfer or record a server-verified
 * payment outcome, updating payment_status & booking_status independently and
 * automatically issuing an immutable voucher snapshot for instant-confirmed tours.
 */
export async function verifyStaffBookingPaymentAction(input: {
  bookingId: string;
  paymentMethod: BookingPaymentMethod;
  paymentOutcome: "paid" | "pending" | "failed" | "cancelled";
  reason?: string;
}): Promise<
  | { ok: true; booking: BookingRecord; voucherIssued: boolean }
  | { ok: false; error: string }
> {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (!mfa.ok) {
    return {
      ok: false,
      error: "Multi-factor authentication verification is required.",
    };
  }

  const staff = await getVerifiedStaffContext(supabase);
  if (!staff) {
    return { ok: false, error: "Authorized staff session required." };
  }

  if (!UUID_RE.test(input.bookingId)) {
    return { ok: false, error: "Invalid booking identifier." };
  }

  const details = await getBookingById(supabase, input.bookingId);
  if (!details) {
    return { ok: false, error: "Booking not found." };
  }

  const primaryItem = details.items[0];
  const metaFulfillment =
    details.booking.metadata.fulfillmentType === "ticket_required"
      ? "ticket_required"
      : "instant";

  const resolved = resolveBookingAndPaymentOutcome({
    paymentMethod: input.paymentMethod,
    paymentOutcome: input.paymentOutcome,
    fulfillmentType: metaFulfillment,
  });

  const voucherPayload =
    resolved.issueVoucher && primaryItem
      ? buildBookingVoucherPayload({
          bookingReference: details.booking.bookingReference,
          tourId: primaryItem.tourId ?? primaryItem.serviceId,
          tourTitle: primaryItem.serviceTitleSnapshot,
          serviceDate: primaryItem.serviceDate,
          leadGuestName: details.booking.leadGuestName,
          adults: primaryItem.adults,
          children: primaryItem.children,
          infants: primaryItem.infants,
          extras: Array.isArray(primaryItem.serviceDetailsSnapshot.extras)
            ? (primaryItem.serviceDetailsSnapshot.extras as Array<{
                id: string;
                name: string;
                quantity: number;
                totalMinor: number;
              }>)
            : [],
          currencyCode: details.booking.currencyCode,
          totalMinor: details.booking.totalMinor,
        })
      : null;

  const updated = await recordBookingPaymentOutcome(supabase, staff, {
    bookingId: details.booking.id,
    currentPaymentStatus: details.booking.paymentStatus,
    newPaymentStatus: resolved.paymentStatus,
    currentBookingStatus: details.booking.bookingStatus,
    newBookingStatus: resolved.bookingStatus,
    amountPaidMinor:
      resolved.paymentStatus === "paid"
        ? details.booking.totalMinor
        : details.booking.amountPaidMinor,
    reason:
      input.reason?.trim() ||
      `Payment outcome (${input.paymentOutcome}) verified via ${input.paymentMethod}`,
    voucherPayload: voucherPayload as unknown as Record<string, unknown> | null,
  });

  if (!updated.ok) {
    return { ok: false, error: updated.error };
  }

  return {
    ok: true,
    booking: updated.data,
    voucherIssued: Boolean(voucherPayload),
  };
}
