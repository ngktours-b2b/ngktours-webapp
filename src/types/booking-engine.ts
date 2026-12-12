/**
 * Shared domain types for the NGK Tours Pricing, Availability & Booking Engines.
 *
 * Designed as reusable modular-monolith contracts for:
 * - Storefront (public/B2B discovery & booking)
 * - CMS (admin configuration)
 * - Future TMS / Finance / External APIs
 *
 * Tour pricing structures remain strictly separate from other service categories.
 */

export const ENGINE_SERVICE_TYPES = [
  "tour",
  "package",
  "hotel",
  "transfer",
] as const;
export type EngineServiceType = (typeof ENGINE_SERVICE_TYPES)[number];

export const ENGINE_DEFAULT_SCOPES = [
  "global",
  "tour",
  "package",
  "hotel",
  "transfer",
] as const;
export type EngineDefaultScope = (typeof ENGINE_DEFAULT_SCOPES)[number];

export const ENGINE_CONFIRMATION_MODES = ["instant", "on_request"] as const;
export type EngineConfirmationMode = (typeof ENGINE_CONFIRMATION_MODES)[number];

export const DEFAULT_TOUR_PRICING_LEVELS = 45;
export const MAX_TOUR_PRICING_LEVELS = 500;

export const TOUR_PRICING_MODELS = [
  "adult_indexed",
  "per_person",
  "per_group",
  "tiered_group",
  "private_vehicle",
] as const;
export type TourPricingModel = (typeof TOUR_PRICING_MODELS)[number];

export const CANCELLATION_CHARGE_TYPES = [
  "percentage",
  "fixed_amount",
] as const;
export type CancellationChargeType = (typeof CANCELLATION_CHARGE_TYPES)[number];

export const CANCELLATION_WINDOW_OWNER_TYPES = [
  "global_default",
  "service_override",
] as const;
export type CancellationWindowOwnerType =
  (typeof CANCELLATION_WINDOW_OWNER_TYPES)[number];

export const AVAILABILITY_MODES = [
  "daily",
  "weekly_schedule",
  "specific_dates",
  "on_request",
  "closed",
] as const;
export type AvailabilityMode = (typeof AVAILABILITY_MODES)[number];

export const AVAILABILITY_RULE_TYPES = [
  "open",
  "blackout",
  "capacity_override",
  "cutoff_override",
  "on_request",
] as const;
export type AvailabilityRuleType = (typeof AVAILABILITY_RULE_TYPES)[number];

export const BOOKING_CHANNELS = [
  "storefront",
  "b2b_portal",
  "tms",
  "api",
  "manual",
] as const;
export type BookingChannel = (typeof BOOKING_CHANNELS)[number];

export const BOOKING_STATUSES = [
  "draft",
  "unconfirmed",
  "pending_confirmation",
  "processing",
  "confirmed",
  "on_request",
  "cancelled",
  "completed",
  "expired",
  "no_show",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "unpaid",
  "pending",
  "authorized",
  "partially_paid",
  "paid",
  "partially_refunded",
  "refunded",
  "failed",
  "voided",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const BOOKING_ITEM_STATUSES = [
  "pending",
  "confirmed",
  "on_request",
  "cancelled",
  "completed",
] as const;
export type BookingItemStatus = (typeof BOOKING_ITEM_STATUSES)[number];

export const BOOKING_SNAPSHOT_TYPES = [
  "pricing",
  "cancellation_policy",
  "availability",
  "terms",
  "voucher",
] as const;
export type BookingSnapshotType = (typeof BOOKING_SNAPSHOT_TYPES)[number];

export const BOOKING_PAYMENT_METHODS = [
  "gateway",
  "bnpl",
  "bank_transfer",
] as const;
export type BookingPaymentMethod = (typeof BOOKING_PAYMENT_METHODS)[number];

export const TOUR_FULFILLMENT_TYPES = ["instant", "ticket_required"] as const;
export type TourFulfillmentType = (typeof TOUR_FULFILLMENT_TYPES)[number];

export const PAYMENT_VERIFICATION_OUTCOMES = [
  "paid",
  "pending",
  "failed",
  "cancelled",
] as const;
export type PaymentVerificationOutcome =
  (typeof PAYMENT_VERIFICATION_OUTCOMES)[number];

export interface BookingVoucherSnapshotPayload {
  schemaVersion: 1;
  voucherCode: string;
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
  issuedAt: string;
}

export const BOOKING_HISTORY_CHANGE_TYPES = [
  "created",
  "booking_status",
  "payment_status",
  "note",
  "snapshot_added",
] as const;
export type BookingHistoryChangeType =
  (typeof BOOKING_HISTORY_CHANGE_TYPES)[number];

// ---------------------------------------------------------------------------
// Global Defaults & Resolution
// ---------------------------------------------------------------------------

export interface EngineGlobalDefaults {
  id: string;
  scope: EngineDefaultScope;
  baseCurrency: string;
  defaultTimezone: string;
  defaultCancellationPolicyId: string | null;
  defaultHoldMinutes: number;
  defaultCutoffHours: number;
  defaultTaxRateBps: number;
  taxInclusive: boolean;
  defaultConfirmationMode: EngineConfirmationMode;
  defaultTourPricingLevels: number;
  defaultIsRefundable: boolean;
  pricingDefaults: Record<string, unknown>;
  availabilityDefaults: Record<string, unknown>;
  bookingDefaults: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ResolvedEngineDefaults {
  currencyCode: string;
  timezone: string;
  cancellationPolicyId: string | null;
  holdMinutes: number;
  cutoffHours: number;
  taxRateBps: number;
  taxInclusive: boolean;
  confirmationMode: EngineConfirmationMode;
  tourPricingLevels: number;
  isRefundable: boolean;
  pricingDefaults: GlobalPricingDefaultsPayload;
  availabilityDefaults: GlobalAvailabilityDefaultsPayload;
}

export interface UpsertEngineGlobalDefaultsInput {
  scope: EngineDefaultScope;
  baseCurrency: string;
  defaultTimezone: string;
  defaultCancellationPolicyId?: string | null;
  defaultHoldMinutes: number;
  defaultCutoffHours: number;
  defaultTaxRateBps: number;
  taxInclusive: boolean;
  defaultConfirmationMode: EngineConfirmationMode;
  defaultTourPricingLevels?: number;
  defaultIsRefundable?: boolean;
  pricingDefaults?: Record<string, unknown>;
  availabilityDefaults?: Record<string, unknown>;
  bookingDefaults?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Pricing Engine (Central Config + Category-Separated Tour Pricing Rules)
// ---------------------------------------------------------------------------

export interface ServicePricingConfig {
  id: string;
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  currencyCode: string | null;
  useGlobalDefaults: boolean;
  taxRateBps: number | null;
  taxInclusive: boolean | null;
  cancellationPolicyId: string | null;
  /** Per-tour override for max manually configured adult/child levels (default 45; e.g. 60, 100). */
  tourPricingLevelCount: number | null;
  /** Mandatory refundable/non-refundable selection for tours. */
  isRefundable: boolean | null;
  /** When true, refundable tours inherit global/category cancellation windows unless overridden. */
  useGlobalCancellationPolicy: boolean;
  isActive: boolean;
  version: number;
  overrideSettings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertServicePricingConfigInput {
  serviceType: EngineServiceType;
  serviceId: string;
  currencyCode?: string | null;
  useGlobalDefaults?: boolean;
  taxRateBps?: number | null;
  taxInclusive?: boolean | null;
  cancellationPolicyId?: string | null;
  tourPricingLevelCount?: number | null;
  isRefundable?: boolean | null;
  useGlobalCancellationPolicy?: boolean;
  isActive?: boolean;
  overrideSettings?: Record<string, unknown>;
}

/**
 * Individually entered Adult N + Child N price pair for a tour pricing rule.
 * Adult quantity determines `paxIndex` for both adults and children.
 * Infants default to 0 and never affect `paxIndex`.
 */
export interface TourPricingLevel {
  id: string;
  pricingRuleId: string;
  tourId: string;
  paxIndex: number;
  adultPriceMinor: number;
  childPriceMinor: number;
  infantPriceMinor: number;
  netAdultCostMinor: number | null;
  netChildCostMinor: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertTourPricingLevelInput {
  paxIndex: number;
  adultPriceMinor: number;
  childPriceMinor: number;
  infantPriceMinor?: number;
  netAdultCostMinor?: number | null;
  netChildCostMinor?: number | null;
}

export interface TourPricingTierBracket {
  minPax: number;
  maxPax: number | null;
  priceMinor: number;
}

/**
 * Tour-specific pricing rule. Kept intentionally separate from future
 * hotel, transfer, and package pricing tables.
 */
export interface TourPricingRule {
  id: string;
  pricingConfigId: string;
  tourId: string;
  ruleName: string;
  pricingModel: TourPricingModel;
  validFrom: string | null;
  validTo: string | null;
  daysOfWeek: number[] | null;
  minPax: number;
  maxPax: number | null;
  adultPriceMinor: number;
  childPriceMinor: number;
  infantPriceMinor: number;
  groupPriceMinor: number | null;
  netAdultCostMinor: number | null;
  netChildCostMinor: number | null;
  priority: number;
  isActive: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertTourPricingRuleInput {
  id?: string | null;
  pricingConfigId: string;
  tourId: string;
  ruleName: string;
  pricingModel: TourPricingModel;
  validFrom?: string | null;
  validTo?: string | null;
  daysOfWeek?: number[] | null;
  minPax?: number;
  maxPax?: number | null;
  adultPriceMinor: number;
  childPriceMinor?: number;
  infantPriceMinor?: number;
  groupPriceMinor?: number | null;
  netAdultCostMinor?: number | null;
  netChildCostMinor?: number | null;
  priority?: number;
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}

export interface SelectedTourExtraInput {
  extraId: string;
  quantity: number;
}

export interface AppliedTourExtraLine {
  extraId: string;
  name: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

export interface TourPriceQuoteRequest {
  tourId: string;
  serviceDate: string; // YYYY-MM-DD
  adults: number;
  children: number;
  infants?: number;
  discountMinor?: number;
  selectedExtras?: SelectedTourExtraInput[];
}

export type TourPriceQuoteResult =
  | {
      ok: true;
      currencyCode: string;
      pricingConfigId: string;
      pricingConfigVersion: number;
      matchedRuleId: string;
      matchedRuleName: string;
      pricingModel: TourPricingModel;
      /** Adult-determined pricing index used for both adult and child rates (null for non-indexed models). */
      pricingIndex: number | null;
      /** Configured pricing level ceiling for this tour (default 45, overridable e.g. 60, 100). */
      pricingLevelCount: number;
      adults: number;
      children: number;
      infants: number;
      adultUnitMinor: number;
      childUnitMinor: number;
      infantUnitMinor: number;
      /** Step 1: Base passenger prices before peak/seasonal adjustments, discount, and extras. */
      basePassengerSubtotalMinor: number;
      /** Step 2: Signed peak/seasonal adjustment minor units (+ increase, - reduction). */
      adjustmentMinor: number;
      appliedAdjustmentNames: string[];
      /** Step 3: Passenger subtotal after adjustments (base + adjustmentMinor, clamped >= 0). */
      subtotalMinor: number;
      /** Discount applied to adults & children only (never extras). */
      discountMinor: number;
      appliedDiscountName: string | null;
      /** Step 4: Fixed-unit extras total (not discounted). */
      extrasMinor: number;
      appliedExtras: AppliedTourExtraLine[];
      /** Step 5: Tax & final total. */
      taxRateBps: number;
      taxInclusive: boolean;
      taxMinor: number;
      totalMinor: number;
      cancellationPolicyId: string | null;
    }
  | {
      ok: false;
      code:
        | "pricing_inactive"
        | "no_matching_rule"
        | "invalid_pax"
        | "invalid_date"
        | "invalid_tier"
        | "invalid_extras"
        | "missing_pricing_level"
        | "exceeds_pricing_levels";
      message: string;
    };

// ---------------------------------------------------------------------------
// Cancellation Policy Windows & Evaluation
// ---------------------------------------------------------------------------

export interface CancellationPolicyWindow {
  id: string;
  ownerType: CancellationWindowOwnerType;
  defaultScope: EngineDefaultScope | null;
  pricingConfigId: string | null;
  hoursBeforeStart: number;
  chargeType: CancellationChargeType;
  chargePercentageBps: number | null;
  chargeFixedMinor: number | null;
  currencyCode: string | null;
  description: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertCancellationPolicyWindowInput {
  hoursBeforeStart: number;
  chargeType: CancellationChargeType;
  chargePercentageBps?: number | null;
  chargeFixedMinor?: number | null;
  currencyCode?: string | null;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface CancellationDeadlineEntry {
  windowId: string | null;
  hoursBeforeStart: number;
  deadlineAt: string; // ISO UTC timestamp computed from scheduledStartAt - hoursBeforeStart
  chargeType: CancellationChargeType;
  chargePercentageBps: number | null;
  chargeFixedMinor: number | null;
  currencyCode: string | null;
  description: string;
}

export interface ResolvedCancellationPolicy {
  isRefundable: boolean;
  policySource: "service_override" | "global_default";
  cancellationPolicyId: string | null;
  policySlug: string | null;
  policyName: string;
  summary: string;
  windows: CancellationPolicyWindow[];
}

export interface CancellationEvaluationResult {
  isRefundable: boolean;
  scheduledStartAt: string;
  cancelledAt: string;
  hoursRemaining: number;
  chargeMinor: number;
  refundMinor: number;
  appliedWindow: CancellationDeadlineEntry | null;
  deadlines: CancellationDeadlineEntry[];
}

// ---------------------------------------------------------------------------
// Availability Engine
// ---------------------------------------------------------------------------

export interface ServiceAvailabilityConfig {
  id: string;
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  availabilityMode: AvailabilityMode;
  useGlobalDefaults: boolean;
  timezone: string | null;
  cutoffHours: number | null;
  minAdvanceDays: number;
  maxAdvanceDays: number;
  defaultCapacity: number | null;
  operatingDays: number[];
  isActive: boolean;
  customSettings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertServiceAvailabilityConfigInput {
  serviceType: EngineServiceType;
  serviceId: string;
  availabilityMode: AvailabilityMode;
  useGlobalDefaults?: boolean;
  timezone?: string | null;
  cutoffHours?: number | null;
  minAdvanceDays?: number;
  maxAdvanceDays?: number;
  defaultCapacity?: number | null;
  operatingDays?: number[];
  isActive?: boolean;
  customSettings?: Record<string, unknown>;
}

export interface ServiceAvailabilityRule {
  id: string;
  availabilityConfigId: string;
  ruleType: AvailabilityRuleType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  daysOfWeek: number[] | null;
  capacityOverride: number | null;
  cutoffHoursOverride: number | null;
  priority: number;
  reason: string;
  isActive: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertServiceAvailabilityRuleInput {
  id?: string | null;
  availabilityConfigId: string;
  ruleType: AvailabilityRuleType;
  startDate: string;
  endDate: string;
  daysOfWeek?: number[] | null;
  capacityOverride?: number | null;
  cutoffHoursOverride?: number | null;
  priority?: number;
  reason?: string;
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}

export interface AvailabilityCheckRequest {
  serviceType: EngineServiceType;
  serviceId: string;
  serviceDate: string; // YYYY-MM-DD
  requestedPax: number;
  bookedPax?: number;
  now?: Date;
}

export interface AvailabilityCheckResult {
  available: boolean;
  status:
    | "available"
    | "on_request"
    | "closed"
    | "blackout"
    | "cutoff_passed"
    | "outside_advance_window"
    | "non_operating_day"
    | "insufficient_capacity"
    | "invalid_request";
  reason: string;
  remainingCapacity: number | null;
  effectiveCapacity: number | null;
  effectiveCutoffHours: number;
  effectiveTimezone: string;
  appliedRuleId: string | null;
}

// ---------------------------------------------------------------------------
// Booking Engine (Central Records, Independent Statuses, Immutable Snapshots)
// ---------------------------------------------------------------------------

export interface BookingRecord {
  id: string;
  bookingReference: string;
  channel: BookingChannel;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  customerUserId: string | null;
  agentUserId: string | null;
  leadGuestName: string;
  leadGuestEmail: string;
  leadGuestPhone: string;
  leadGuestNationality: string | null;
  currencyCode: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  exchangeRateSnapshot: Record<string, unknown> | null;
  specialRequests: string;
  holdExpiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string;
  idempotencyKey: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BookingItemRecord {
  id: string;
  bookingId: string;
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  serviceTitleSnapshot: string;
  serviceSlugSnapshot: string;
  serviceDate: string;
  serviceEndDate: string | null;
  serviceStartAt: string | null;
  adults: number;
  children: number;
  infants: number;
  quantity: number;
  currencyCode: string;
  unitPriceMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  itemStatus: BookingItemStatus;
  serviceDetailsSnapshot: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BookingSnapshotRecord {
  id: string;
  bookingId: string;
  bookingItemId: string | null;
  snapshotType: BookingSnapshotType;
  schemaVersion: number;
  currencyCode: string;
  pricingConfigId: string | null;
  cancellationPolicyId: string | null;
  payload: Record<string, unknown>;
  capturedAt: string;
  capturedBy: string | null;
}

export interface BookingStatusHistoryRecord {
  id: string;
  bookingId: string;
  changeType: BookingHistoryChangeType;
  previousBookingStatus: BookingStatus | null;
  newBookingStatus: BookingStatus | null;
  previousPaymentStatus: PaymentStatus | null;
  newPaymentStatus: PaymentStatus | null;
  reason: string;
  actorUserId: string | null;
  actorEmail: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface BookingPricingSnapshotPayload {
  schemaVersion: 1;
  serviceType: EngineServiceType;
  serviceId: string;
  pricingConfigId: string | null;
  pricingConfigVersion: number | null;
  matchedRuleId: string | null;
  matchedRuleName: string | null;
  pricingModel: string | null;
  pricingIndex: number | null;
  pricingLevelCount: number | null;
  currencyCode: string;
  adults: number;
  children: number;
  infants: number;
  adultUnitMinor: number;
  childUnitMinor: number;
  infantUnitMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  taxRateBps: number;
  taxInclusive: boolean;
  taxMinor: number;
  totalMinor: number;
  capturedAt: string;
}

export interface BookingPolicySnapshotPayload {
  schemaVersion: 1;
  cancellationPolicyId: string | null;
  policySlug: string | null;
  policyName: string;
  policySource: "service_override" | "global_default";
  freeCancelHours: number | null;
  isRefundable: boolean;
  scheduledStartAt: string | null;
  windows: CancellationDeadlineEntry[];
  summary: string;
  capturedAt: string;
}

export interface CreateBookingItemInput {
  serviceType: EngineServiceType;
  serviceId: string;
  serviceTitleSnapshot: string;
  serviceSlugSnapshot?: string;
  serviceDate: string; // YYYY-MM-DD
  serviceEndDate?: string | null;
  /** Exact scheduled start timestamp used for cancellation deadline calculation. */
  serviceStartAt?: string | null;
  adults: number;
  children?: number;
  infants?: number;
  quantity?: number;
  currencyCode: string;
  unitPriceMinor: number;
  subtotalMinor: number;
  discountMinor?: number;
  taxMinor?: number;
  totalMinor: number;
  itemStatus?: BookingItemStatus;
  serviceDetailsSnapshot?: Record<string, unknown>;
  pricingSnapshot?: BookingPricingSnapshotPayload | null;
  policySnapshot?: BookingPolicySnapshotPayload | null;
}

export interface CreateBookingInput {
  channel: BookingChannel;
  bookingStatus?: BookingStatus;
  paymentStatus?: PaymentStatus;
  customerUserId?: string | null;
  agentUserId?: string | null;
  leadGuestName: string;
  leadGuestEmail: string;
  leadGuestPhone?: string;
  leadGuestNationality?: string | null;
  currencyCode: string;
  subtotalMinor: number;
  discountMinor?: number;
  taxMinor?: number;
  totalMinor: number;
  exchangeRateSnapshot?: Record<string, unknown> | null;
  specialRequests?: string;
  holdExpiresAt?: string | null;
  idempotencyKey?: string | null;
  metadata?: Record<string, unknown>;
  items: CreateBookingItemInput[];
  bookingLevelPolicySnapshot?: BookingPolicySnapshotPayload | null;
}

// ---------------------------------------------------------------------------
// Phase 2: General Pricing & Availability Settings (CMS Global Defaults)
// ---------------------------------------------------------------------------

export type GlobalPriceAdjustmentKind = "peak_day" | "seasonal";
export type GlobalPriceAdjustmentValueType = "percentage" | "fixed_amount";
export type GlobalPriceAdjustmentDirection = "increase" | "decrease";

export interface GlobalPriceAdjustmentRule {
  id: string;
  name: string;
  kind: GlobalPriceAdjustmentKind;
  valueType: GlobalPriceAdjustmentValueType;
  direction: GlobalPriceAdjustmentDirection;
  /** Basis points when valueType === "percentage" (e.g. 1500 = 15.00%). */
  percentageBps: number | null;
  /** Minor currency units when valueType === "fixed_amount" (e.g. 2500 = $25.00). */
  fixedAmountMinor: number | null;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  /** ISO weekdays 1 (Mon) .. 7 (Sun). Empty means all weekdays. */
  weekdays: number[];
  /** Calendar months 1 (Jan) .. 12 (Dec). Empty means all months. */
  months: number[];
  isActive: boolean;
}

export interface GlobalDiscountDefaults {
  allowGlobalDiscounts: boolean;
  maxDiscountPercentageBps: number; // 0..10000
  allowStackingWithAdjustments: boolean;
  defaultDiscountType: GlobalPriceAdjustmentValueType;
  defaultDiscountPercentageBps: number | null;
  defaultDiscountFixedMinor: number | null;
}

export interface GlobalPricingDefaultsPayload {
  priceAdjustments: GlobalPriceAdjustmentRule[];
  discounts: GlobalDiscountDefaults;
}

export type GlobalAvailabilityPeriodStatus = "open" | "closed";

export interface GlobalAvailabilityPeriodRule {
  id: string;
  label: string;
  status: GlobalAvailabilityPeriodStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  isActive: boolean;
}

export interface GlobalRecurringAvailabilityRule {
  id: string;
  label: string;
  status: GlobalAvailabilityPeriodStatus;
  allWeekdays: boolean;
  weekdays: number[]; // 1..7
  allMonths: boolean;
  months: number[]; // 1..12
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
}

export interface GlobalDateRangeClosureRule {
  id: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason: string;
  isActive: boolean;
}

/**
 * Structured global availability defaults stored in engine_global_defaults.availability_defaults.
 * Intentionally contains NO daily passenger capacity limits.
 */
export interface GlobalAvailabilityDefaultsPayload {
  defaultOpenStatus: GlobalAvailabilityPeriodStatus;
  allWeekdays: boolean;
  allowedWeekdays: number[]; // 1..7 (ISO Mon..Sun)
  allMonths: boolean;
  allowedMonths: number[]; // 1..12
  periodRules: GlobalAvailabilityPeriodRule[];
  recurringRules: GlobalRecurringAvailabilityRule[];
  closureRules: GlobalDateRangeClosureRule[];
}

export interface EngineSettingsAuditEntry {
  id: string;
  createdAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  before: unknown;
  after: unknown;
}

// ---------------------------------------------------------------------------
// Phase 3: Individual Tour Pricing & Availability Extensions
// ---------------------------------------------------------------------------

export interface TourPassengerTypesConfig {
  /** Adults are always enabled (at least 1 adult is mandatory for tours). */
  allowAdults: true;
  allowChildren: boolean;
  allowInfants: boolean;
}

export interface TourDiscountRule {
  name: string;
  valueType: GlobalPriceAdjustmentValueType;
  percentageBps: number | null;
  fixedAmountMinor: number | null;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  /** ISO weekdays 1..7. Empty means all weekdays. */
  weekdays: number[];
  isActive: boolean;
}

export interface TourExtraItem {
  id: string;
  name: string;
  description: string;
  unitPriceMinor: number;
  minQuantity: number | null;
  maxQuantity: number | null;
  isActive: boolean;
}

/**
 * Structured tour-specific pricing settings stored in
 * `service_pricing_configs.override_settings`.
 */
export interface TourPricingOverrideSettings {
  passengerTypes: TourPassengerTypesConfig;
  /** When true, inherits `engine_global_defaults.pricing_defaults.priceAdjustments`. */
  useGlobalAdjustments: boolean;
  /** Used when `useGlobalAdjustments === false`. */
  priceAdjustments: GlobalPriceAdjustmentRule[];
  /** One active tour discount (applies to adults & children, never extras). */
  discount: TourDiscountRule | null;
  /** Tour-specific extras available during booking (not in tour detail editor). */
  extras: TourExtraItem[];
  /**
   * Display-only: when true, tour cards use `cardReferencePaxTier` instead of the
   * Tour Manager global Tour Card Reference Pax Tier. Does not affect booking quotes.
   */
  cardReferencePaxTierOverrideEnabled: boolean;
  /** Display-only positive integer pax tier when override is enabled. */
  cardReferencePaxTier: number | null;
}

export interface TourDateEvaluationResult {
  available: boolean;
  availability: AvailabilityCheckResult;
  quote: TourPriceQuoteResult | null;
}

