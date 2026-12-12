import {
  BOOKING_STATUSES,
  PAYMENT_STATUSES,
  type BookingStatus,
  type CancellationPolicyWindow,
  type EngineConfirmationMode,
  type PaymentStatus,
} from "@/types/booking-engine";
import { resolveBookingAndPaymentOutcome } from "@/lib/engines/booking/payment-rules";
import {
  getAllowedNextBookingStatuses,
  getAllowedNextPaymentStatuses,
} from "@/lib/engines/booking/state-machine";

export interface BookingWorkflowStep {
  step: number;
  title: string;
  description: string;
  implementationRef: string;
}

export const BOOKING_WORKFLOW_STEPS: readonly BookingWorkflowStep[] = [
  {
    step: 1,
    title: "Storefront Booking Request",
    description:
      "Authorized B2B agent or staff submits a booking request with service ID, travel date, passenger counts (adults >= 1 for tours), optional extras, and payment method.",
    implementationRef: "src/app/(public)/tours/booking-engine-actions.ts",
  },
  {
    step: 2,
    title: "Server-Side Validation & Quote Calculation",
    description:
      "Server verifies active agent/staff status, service availability, cutoff hours, passenger bounds, extras, and calculates authoritative totals using the Pricing & Availability Engines. Client-submitted prices are never trusted.",
    implementationRef: "src/lib/engines/tour-evaluation.ts",
  },
  {
    step: 3,
    title: "Idempotent Booking Creation",
    description:
      "Bookings are created via the audited SECURITY DEFINER RPC engine_create_booking with an idempotency key so duplicate submissions return the existing record safely. Non-manager callers are forced to unconfirmed / pending.",
    implementationRef: "public.engine_create_booking (Phase 1 + Phase 6 hardening)",
  },
  {
    step: 4,
    title: "Permanent Booking Reference",
    description:
      "PostgreSQL sequence public.booking_reference_seq generates a unique, permanent NGK-YYYY-NNNNNN booking reference that never changes across status updates or voucher issuance.",
    implementationRef: "public.booking_reference_seq",
  },
  {
    step: 5,
    title: "Immutable Pricing & Policy Snapshots",
    description:
      "Pricing breakdown and active cancellation policy windows are written to append-only public.booking_snapshots so future edits to global defaults or tour rules never alter historical bookings.",
    implementationRef: "public.booking_snapshots",
  },
  {
    step: 6,
    title: "Independent Booking & Payment Lifecycle",
    description:
      "Booking confirmation and payment verification transition independently through audited RPCs (admin_record_booking_payment_outcome, engine_transition_booking_status). Eligible confirmed bookings receive an immutable voucher snapshot (VCH-NGK-...).",
    implementationRef: "public.admin_record_booking_payment_outcome",
  },
  {
    step: 7,
    title: "Append-Only Status History & Audit Trail",
    description:
      "Every booking and payment transition is logged in immutable public.booking_status_history and public.audit_logs with actor attribution and reasons.",
    implementationRef: "public.booking_status_history & public.audit_logs",
  },
] as const;

export interface StatusReferenceItem<T extends string> {
  code: T;
  label: string;
  description: string;
  isTerminal: boolean;
}

const BOOKING_STATUS_DESCRIPTIONS: Record<BookingStatus, { label: string; description: string }> = {
  draft: {
    label: "Draft",
    description: "Initial unsaved or pre-submission internal booking record.",
  },
  unconfirmed: {
    label: "Unconfirmed",
    description:
      "Default initial status for storefront/agent bookings awaiting payment verification (gateway callback, bank transfer, or BNPL).",
  },
  pending_confirmation: {
    label: "Pending Confirmation",
    description: "Awaiting operational or supplier confirmation.",
  },
  processing: {
    label: "Processing",
    description:
      "Payment is verified, and staff/operations must complete manual ticket or pass issuance before confirmation.",
  },
  confirmed: {
    label: "Confirmed",
    description:
      "Booking is confirmed for fulfillment; eligible instant bookings receive an immutable voucher snapshot.",
  },
  on_request: {
    label: "On Request",
    description: "Requires manual availability confirmation before confirming.",
  },
  cancelled: {
    label: "Cancelled",
    description: "Booking has been cancelled (terminal state).",
  },
  completed: {
    label: "Completed",
    description: "Service has been delivered and completed (terminal state).",
  },
  expired: {
    label: "Expired",
    description: "Hold window elapsed before confirmation (terminal state).",
  },
  no_show: {
    label: "No Show",
    description: "Travellers did not attend the scheduled service (terminal state).",
  },
};

const PAYMENT_STATUS_DESCRIPTIONS: Record<PaymentStatus, { label: string; description: string }> = {
  unpaid: {
    label: "Unpaid",
    description: "No payment attempt or commitment recorded yet.",
  },
  pending: {
    label: "Pending",
    description:
      "Default initial status awaiting server-verified gateway callback or staff verification of bank transfer / BNPL.",
  },
  authorized: {
    label: "Authorized",
    description: "Funds authorized by payment provider, pending capture.",
  },
  partially_paid: {
    label: "Partially Paid",
    description: "Partial payment verified; remaining balance due.",
  },
  paid: {
    label: "Paid",
    description:
      "Full payment verified server-side (by gateway webhook or authorized staff). Does not automatically imply fulfillment completion.",
  },
  partially_refunded: {
    label: "Partially Refunded",
    description: "Portion of verified payment has been refunded.",
  },
  refunded: {
    label: "Refunded",
    description: "Full payment refunded (terminal state).",
  },
  failed: {
    label: "Failed",
    description: "Payment attempt failed; booking remains unconfirmed.",
  },
  voided: {
    label: "Voided",
    description: "Payment cancelled or voided before settlement (terminal state).",
  },
};

export const BOOKING_STATUS_REFERENCE: readonly StatusReferenceItem<BookingStatus>[] =
  BOOKING_STATUSES.map((code) => ({
    code,
    label: BOOKING_STATUS_DESCRIPTIONS[code].label,
    description: BOOKING_STATUS_DESCRIPTIONS[code].description,
    isTerminal: getAllowedNextBookingStatuses(code).length === 0,
  }));

export const PAYMENT_STATUS_REFERENCE: readonly StatusReferenceItem<PaymentStatus>[] =
  PAYMENT_STATUSES.map((code) => ({
    code,
    label: PAYMENT_STATUS_DESCRIPTIONS[code].label,
    description: PAYMENT_STATUS_DESCRIPTIONS[code].description,
    isTerminal: getAllowedNextPaymentStatuses(code).length === 0,
  }));

export interface PaymentFulfillmentRuleRow {
  id: string;
  scenario: string;
  paymentMethodLabel: string;
  fulfillmentLabel: string;
  resultingPaymentStatus: PaymentStatus;
  resultingBookingStatus: BookingStatus;
  issuesVoucher: boolean;
  notes: string;
}

export const BOOKING_PAYMENT_OUTCOME_MATRIX: readonly PaymentFulfillmentRuleRow[] = [
  {
    id: "gateway-instant-paid",
    scenario: "Successful payment with instant confirmation",
    paymentMethodLabel: "Payment Gateway",
    fulfillmentLabel: "Instant Confirmation",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "gateway",
        paymentOutcome: "paid",
        fulfillmentType: "instant",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Generates immutable VCH-NGK-YYYY-NNNNNN voucher snapshot automatically.",
  },
  {
    id: "gateway-ticket-paid",
    scenario: "Successful payment requiring ticket or pass issuance",
    paymentMethodLabel: "Payment Gateway",
    fulfillmentLabel: "Ticket / Pass Required",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "gateway",
        paymentOutcome: "paid",
        fulfillmentType: "ticket_required",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Payment is Paid while booking enters Processing until staff issues tickets/passes.",
  },
  {
    id: "bank-bnpl-pending",
    scenario: "Bank transfer or BNPL awaiting staff verification",
    paymentMethodLabel: "Bank Transfer / BNPL",
    fulfillmentLabel: "Any",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "bank_transfer",
        paymentOutcome: "pending",
        fulfillmentType: "instant",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Remains Pending / Unconfirmed until authorized staff verifies receipt.",
  },
  {
    id: "bank-verified-instant",
    scenario: "Staff verifies bank transfer (instant service)",
    paymentMethodLabel: "Bank Transfer",
    fulfillmentLabel: "Instant Confirmation",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "bank_transfer",
        paymentOutcome: "paid",
        fulfillmentType: "instant",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Transitions via admin_record_booking_payment_outcome; issues voucher snapshot.",
  },
  {
    id: "bank-verified-ticket",
    scenario: "Staff verifies bank transfer (ticket/pass required)",
    paymentMethodLabel: "Bank Transfer",
    fulfillmentLabel: "Ticket / Pass Required",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "bank_transfer",
        paymentOutcome: "paid",
        fulfillmentType: "ticket_required",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Transitions to Paid / Processing until manual ticket/pass issuance completes.",
  },
  {
    id: "gateway-failed",
    scenario: "Failed payment attempt",
    paymentMethodLabel: "Payment Gateway",
    fulfillmentLabel: "Any",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "gateway",
        paymentOutcome: "failed",
        fulfillmentType: "instant",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Booking stays Unconfirmed; no voucher is issued.",
  },
  {
    id: "gateway-cancelled",
    scenario: "Cancelled payment",
    paymentMethodLabel: "Payment Gateway",
    fulfillmentLabel: "Any",
    ...(() => {
      const res = resolveBookingAndPaymentOutcome({
        paymentMethod: "gateway",
        paymentOutcome: "cancelled",
        fulfillmentType: "instant",
      });
      return {
        resultingPaymentStatus: res.paymentStatus,
        resultingBookingStatus: res.bookingStatus,
        issuesVoucher: res.issueVoucher,
      };
    })(),
    notes: "Payment is Voided and booking is Cancelled.",
  },
] as const;

export type BookingCapabilityStatus = "implemented" | "planned";

export interface BookingEngineCapabilityItem {
  id: string;
  title: string;
  description: string;
  status: BookingCapabilityStatus;
  icon: string;
}

export const BOOKING_ENGINE_CAPABILITIES: readonly BookingEngineCapabilityItem[] = [
  {
    id: "tour-storefront-booking",
    title: "Tours Storefront Booking Creation",
    description:
      "Server-validated tour booking creation with idempotency keys, permanent NGK-YYYY-NNNNNN references, and Phase 6 caller hardening.",
    status: "implemented",
    icon: "tour",
  },
  {
    id: "immutable-snapshots",
    title: "Immutable Pricing, Policy & Voucher Snapshots",
    description:
      "Append-only booking_snapshots preserve historical prices, cancellation windows, and VCH-NGK-... voucher records.",
    status: "implemented",
    icon: "receipt_long",
  },
  {
    id: "staff-payment-verification",
    title: "Staff Payment Verification RPC",
    description:
      "Audited admin_record_booking_payment_outcome RPC transitions verified bank/BNPL payments into Paid + Confirmed or Processing.",
    status: "implemented",
    icon: "verified",
  },
  {
    id: "payment-gateway-webhooks",
    title: "Live Payment Gateway Checkout & Webhooks",
    description:
      "External payment provider adapter and signed webhook settlement pending vendor approval.",
    status: "planned",
    icon: "credit_card",
  },
  {
    id: "tms-operations-console",
    title: "TMS Booking Operations Console",
    description:
      "Operational booking queue, manual ticket/pass upload, and staff fulfillment UI planned in the TMS portal.",
    status: "planned",
    icon: "support_agent",
  },
  {
    id: "other-service-categories",
    title: "Packages, Hotels & Transfers Booking",
    description:
      "Storefront and engine booking flows for non-tour categories planned for upcoming phases.",
    status: "planned",
    icon: "hub",
  },
] as const;

export interface BookingEngineOverviewPermissions {
  canManageGlobalDefaults: boolean;
  canViewPricingEngine: boolean;
  canViewBulkPriceEditor: boolean;
  canManageBookings: boolean;
  canManageBookingPayments: boolean;
}

export interface BookingEngineOverviewData {
  migrationPending: boolean;
  loadError: string | null;
  globalDefaults: {
    baseCurrency: string;
    defaultTimezone: string;
    defaultConfirmationMode: EngineConfirmationMode;
    defaultHoldMinutes: number;
    defaultCutoffHours: number;
    defaultIsRefundable: boolean;
    updatedAt: string;
  };
  globalCancellationWindows: CancellationPolicyWindow[];
  serviceCancellationOverrideCount: number;
  permissions: BookingEngineOverviewPermissions;
}
