import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  BookingChannel,
  BookingHistoryChangeType,
  BookingItemRecord,
  BookingItemStatus,
  BookingRecord,
  BookingSnapshotRecord,
  BookingSnapshotType,
  BookingStatus,
  BookingStatusHistoryRecord,
  CreateBookingInput,
  EngineServiceType,
  PaymentStatus,
} from "@/types/booking-engine";
import type { Database, Json } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  canTransitionBookingStatus,
  canTransitionPaymentStatus,
  isValidBookingReference,
} from "@/lib/engines/booking/state-machine";
import {
  canManageBookingPayments,
  canManageBookings,
} from "@/lib/engines/permissions";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { mapSafeAdminError } from "@/lib/validation/cms";

type BookingRow = Database["public"]["Tables"]["bookings"]["Row"];
type BookingItemRow = Database["public"]["Tables"]["booking_items"]["Row"];
type BookingSnapshotRow = Database["public"]["Tables"]["booking_snapshots"]["Row"];
type BookingHistoryRow =
  Database["public"]["Tables"]["booking_status_history"]["Row"];

function asObject(value: Json | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asNullableObject(
  value: Json | null | undefined,
): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function mapBookingRow(row: BookingRow): BookingRecord {
  return {
    id: row.id,
    bookingReference: row.booking_reference,
    channel: row.channel as BookingChannel,
    bookingStatus: row.booking_status as BookingStatus,
    paymentStatus: row.payment_status as PaymentStatus,
    customerUserId: row.customer_user_id,
    agentUserId: row.agent_user_id,
    leadGuestName: row.lead_guest_name,
    leadGuestEmail: row.lead_guest_email,
    leadGuestPhone: row.lead_guest_phone,
    leadGuestNationality: row.lead_guest_nationality,
    currencyCode: row.currency_code,
    subtotalMinor: row.subtotal_minor,
    discountMinor: row.discount_minor,
    taxMinor: row.tax_minor,
    totalMinor: row.total_minor,
    amountPaidMinor: row.amount_paid_minor,
    exchangeRateSnapshot: asNullableObject(row.exchange_rate_snapshot),
    specialRequests: row.special_requests,
    holdExpiresAt: row.hold_expires_at,
    confirmedAt: row.confirmed_at,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    idempotencyKey: row.idempotency_key,
    metadata: asObject(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBookingItemRow(row: BookingItemRow): BookingItemRecord {
  return {
    id: row.id,
    bookingId: row.booking_id,
    serviceType: row.service_type as EngineServiceType,
    serviceId: row.service_id,
    tourId: row.tour_id,
    serviceTitleSnapshot: row.service_title_snapshot,
    serviceSlugSnapshot: row.service_slug_snapshot,
    serviceDate: row.service_date,
    serviceEndDate: row.service_end_date,
    serviceStartAt: row.service_start_at,
    adults: row.adults,
    children: row.children,
    infants: row.infants,
    quantity: row.quantity,
    currencyCode: row.currency_code,
    unitPriceMinor: row.unit_price_minor,
    subtotalMinor: row.subtotal_minor,
    discountMinor: row.discount_minor,
    taxMinor: row.tax_minor,
    totalMinor: row.total_minor,
    itemStatus: row.item_status as BookingItemStatus,
    serviceDetailsSnapshot: asObject(row.service_details_snapshot),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBookingSnapshotRow(row: BookingSnapshotRow): BookingSnapshotRecord {
  return {
    id: row.id,
    bookingId: row.booking_id,
    bookingItemId: row.booking_item_id,
    snapshotType: row.snapshot_type as BookingSnapshotType,
    schemaVersion: row.schema_version,
    currencyCode: row.currency_code,
    pricingConfigId: row.pricing_config_id,
    cancellationPolicyId: row.cancellation_policy_id,
    payload: asObject(row.payload),
    capturedAt: row.captured_at,
    capturedBy: row.captured_by,
  };
}

function mapBookingHistoryRow(
  row: BookingHistoryRow,
): BookingStatusHistoryRecord {
  return {
    id: row.id,
    bookingId: row.booking_id,
    changeType: row.change_type as BookingHistoryChangeType,
    previousBookingStatus:
      (row.previous_booking_status as BookingStatus | null) ?? null,
    newBookingStatus: (row.new_booking_status as BookingStatus | null) ?? null,
    previousPaymentStatus:
      (row.previous_payment_status as PaymentStatus | null) ?? null,
    newPaymentStatus: (row.new_payment_status as PaymentStatus | null) ?? null,
    reason: row.reason,
    actorUserId: row.actor_user_id,
    actorEmail: row.actor_email,
    metadata: asObject(row.metadata),
    createdAt: row.created_at,
  };
}

export interface BookingDetailBundle {
  booking: BookingRecord;
  items: BookingItemRecord[];
  snapshots: BookingSnapshotRecord[];
  history: BookingStatusHistoryRecord[];
}

/**
 * Loads a booking with its items, immutable snapshots, and audit history
 * strictly under caller-session RLS.
 */
export async function getBookingById(
  supabase: SupabaseClient<Database>,
  bookingId: string,
): Promise<BookingDetailBundle | null> {
  const { data: bookingRow, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("id", bookingId)
    .maybeSingle();

  if (error || !bookingRow) return null;

  const [itemsRes, snapshotsRes, historyRes] = await Promise.all([
    supabase
      .from("booking_items")
      .select("*")
      .eq("booking_id", bookingRow.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("booking_snapshots")
      .select("*")
      .eq("booking_id", bookingRow.id)
      .order("captured_at", { ascending: true }),
    supabase
      .from("booking_status_history")
      .select("*")
      .eq("booking_id", bookingRow.id)
      .order("created_at", { ascending: true }),
  ]);

  return {
    booking: mapBookingRow(bookingRow),
    items: (itemsRes.data ?? []).map(mapBookingItemRow),
    snapshots: (snapshotsRes.data ?? []).map(mapBookingSnapshotRow),
    history: (historyRes.data ?? []).map(mapBookingHistoryRow),
  };
}

export async function getBookingByReference(
  supabase: SupabaseClient<Database>,
  bookingReference: string,
): Promise<BookingDetailBundle | null> {
  const normalizedRef = bookingReference.trim().toUpperCase();
  if (!isValidBookingReference(normalizedRef)) return null;

  const { data: bookingRow, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("booking_reference", normalizedRef)
    .maybeSingle();

  if (error || !bookingRow) return null;

  const [itemsRes, snapshotsRes, historyRes] = await Promise.all([
    supabase
      .from("booking_items")
      .select("*")
      .eq("booking_id", bookingRow.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("booking_snapshots")
      .select("*")
      .eq("booking_id", bookingRow.id)
      .order("captured_at", { ascending: true }),
    supabase
      .from("booking_status_history")
      .select("*")
      .eq("booking_id", bookingRow.id)
      .order("created_at", { ascending: true }),
  ]);

  return {
    booking: mapBookingRow(bookingRow),
    items: (itemsRes.data ?? []).map(mapBookingItemRow),
    snapshots: (snapshotsRes.data ?? []).map(mapBookingSnapshotRow),
    history: (historyRes.data ?? []).map(mapBookingHistoryRow),
  };
}

/**
 * Creates a central booking atomically with permanent reference, line items,
 * immutable price/policy snapshots, and audit history.
 */
export async function createBooking(
  supabase: SupabaseClient<Database>,
  actorUserId: string,
  input: CreateBookingInput,
): Promise<{ ok: true; data: BookingRecord } | { ok: false; error: string }> {
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: "At least one booking item is required." };
  }

  for (const item of input.items) {
    if (item.serviceType === "tour" && Math.trunc(item.adults) < 1) {
      return {
        ok: false,
        error: "Tour bookings require at least one adult passenger.",
      };
    }
  }

  const rl = await enforceRateLimit({
    key: `engine:booking:create:${actorUserId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many booking requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("engine_create_booking", {
    p_channel: input.channel,
    p_lead_guest_name: input.leadGuestName.trim(),
    p_lead_guest_email: input.leadGuestEmail.trim().toLowerCase(),
    p_currency_code: input.currencyCode.trim().toUpperCase(),
    p_subtotal_minor: Math.trunc(input.subtotalMinor),
    p_total_minor: Math.trunc(input.totalMinor),
    p_items: input.items as unknown as Json,
    p_booking_status: input.bookingStatus ?? "pending_confirmation",
    p_payment_status: input.paymentStatus ?? "unpaid",
    p_discount_minor: Math.trunc(input.discountMinor ?? 0),
    p_tax_minor: Math.trunc(input.taxMinor ?? 0),
    p_lead_guest_phone: input.leadGuestPhone?.trim() ?? "",
    p_lead_guest_nationality: input.leadGuestNationality ?? null,
    p_customer_user_id: input.customerUserId ?? null,
    p_agent_user_id: input.agentUserId ?? null,
    p_exchange_rate_snapshot: (input.exchangeRateSnapshot ?? null) as Json | null,
    p_special_requests: input.specialRequests?.trim() ?? "",
    p_hold_expires_at: input.holdExpiresAt ?? null,
    p_idempotency_key: input.idempotencyKey?.trim() ?? null,
    p_booking_policy_snapshot: (input.bookingLevelPolicySnapshot ?? null) as Json | null,
    p_metadata: (input.metadata ?? {}) as Json,
  });

  if (error || !data) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to create booking.") };
  }

  return { ok: true, data: mapBookingRow(data) };
}

/**
 * Updates `booking_status` independently from `payment_status`.
 */
export async function updateBookingStatus(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: {
    bookingId: string;
    currentStatus: BookingStatus;
    newStatus: BookingStatus;
    reason?: string;
  },
): Promise<{ ok: true; data: BookingRecord } | { ok: false; error: string }> {
  if (!canManageBookings(actor)) {
    return { ok: false, error: "You do not have permission to update booking status." };
  }

  if (!canTransitionBookingStatus(input.currentStatus, input.newStatus)) {
    return {
      ok: false,
      error: `Booking status cannot transition from ${input.currentStatus} to ${input.newStatus}.`,
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:booking:status:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_update_booking_status", {
    p_booking_id: input.bookingId,
    p_new_booking_status: input.newStatus,
    p_reason: input.reason?.trim() ?? "",
  });

  if (error || !data) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to update booking status.") };
  }

  return { ok: true, data: mapBookingRow(data) };
}

/**
 * Updates `payment_status` independently from `booking_status`.
 */
export async function updateBookingPaymentStatus(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: {
    bookingId: string;
    currentPaymentStatus: PaymentStatus;
    newPaymentStatus: PaymentStatus;
    amountPaidMinor?: number | null;
    reason?: string;
  },
): Promise<{ ok: true; data: BookingRecord } | { ok: false; error: string }> {
  if (!canManageBookingPayments(actor)) {
    return { ok: false, error: "You do not have permission to update payment status." };
  }

  if (
    input.currentPaymentStatus !== input.newPaymentStatus &&
    !canTransitionPaymentStatus(input.currentPaymentStatus, input.newPaymentStatus)
  ) {
    return {
      ok: false,
      error: `Payment status cannot transition from ${input.currentPaymentStatus} to ${input.newPaymentStatus}.`,
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:booking:payment:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_update_booking_payment_status",
    {
      p_booking_id: input.bookingId,
      p_new_payment_status: input.newPaymentStatus,
      p_amount_paid_minor:
        input.amountPaidMinor !== undefined && input.amountPaidMinor !== null
          ? Math.trunc(input.amountPaidMinor)
          : null,
      p_reason: input.reason?.trim() ?? "",
    },
  );

  if (error || !data) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to update payment status.") };
  }

  return { ok: true, data: mapBookingRow(data) };
}

/**
 * Records a server-verified payment outcome (e.g., authorized staff bank-transfer
 * verification or future verified gateway webhook) using the Phase 4 status matrix.
 *
 * Updates `payment_status` and `booking_status` independently via
 * `admin_record_booking_payment_outcome`, preserves `booking_reference` permanently,
 * and persists an immutable `'voucher'` snapshot when `voucherPayload` is provided
 * for an eligible instant-confirmed booking.
 */
export async function recordBookingPaymentOutcome(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: {
    bookingId: string;
    currentPaymentStatus: PaymentStatus;
    newPaymentStatus: PaymentStatus;
    currentBookingStatus: BookingStatus;
    newBookingStatus: BookingStatus;
    amountPaidMinor?: number | null;
    reason?: string;
    voucherPayload?: Record<string, unknown> | null;
  },
): Promise<{ ok: true; data: BookingRecord } | { ok: false; error: string }> {
  if (!canManageBookingPayments(actor) && !canManageBookings(actor)) {
    return {
      ok: false,
      error: "You do not have permission to verify or record booking payments.",
    };
  }

  if (
    input.currentPaymentStatus !== input.newPaymentStatus &&
    !canTransitionPaymentStatus(input.currentPaymentStatus, input.newPaymentStatus)
  ) {
    return {
      ok: false,
      error: `Payment status cannot transition from ${input.currentPaymentStatus} to ${input.newPaymentStatus}.`,
    };
  }

  if (
    input.currentBookingStatus !== input.newBookingStatus &&
    !canTransitionBookingStatus(input.currentBookingStatus, input.newBookingStatus)
  ) {
    return {
      ok: false,
      error: `Booking status cannot transition from ${input.currentBookingStatus} to ${input.newBookingStatus}.`,
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:booking:payment-outcome:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_record_booking_payment_outcome",
    {
      p_booking_id: input.bookingId,
      p_new_payment_status: input.newPaymentStatus,
      p_new_booking_status: input.newBookingStatus,
      p_amount_paid_minor:
        input.amountPaidMinor !== undefined && input.amountPaidMinor !== null
          ? Math.trunc(input.amountPaidMinor)
          : null,
      p_reason: input.reason?.trim() ?? "",
      p_voucher_payload: (input.voucherPayload ?? null) as Json | null,
    },
  );

  if (error || !data) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to record booking payment outcome."),
    };
  }

  return { ok: true, data: mapBookingRow(data) };
}
