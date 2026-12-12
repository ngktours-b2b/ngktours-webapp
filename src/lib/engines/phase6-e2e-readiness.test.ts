import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import { evaluateServiceAvailability } from "@/lib/engines/availability/evaluator";
import {
  calculateCancellationDeadlines,
  resolveEffectiveCancellationPolicy,
} from "@/lib/engines/booking/cancellation-policy";
import {
  buildBookingVoucherPayload,
  resolveBookingAndPaymentOutcome,
  resolveInitialStorefrontBookingStatus,
} from "@/lib/engines/booking/payment-rules";
import {
  buildPolicySnapshotPayload,
  canTransitionBookingStatus,
  canTransitionPaymentStatus,
  isValidBookingReference,
} from "@/lib/engines/booking/state-machine";
import { resolveEffectiveEngineDefaults } from "@/lib/engines/defaults-resolver";
import {
  buildTourPricingSnapshot,
  calculateTourPriceQuote,
} from "@/lib/engines/pricing/tour-calculator";
import {
  BOOKING_CHANNELS,
  type CancellationPolicyWindow,
  type ServiceAvailabilityConfig,
  type ServicePricingConfig,
  type TourPricingLevel,
  type TourPricingRule,
} from "@/types/booking-engine";
import type { VerifiedStorefrontUser } from "@/types/rbac";

const ROOT = process.cwd();

test("Phase 6 E2E workflow: CMS defaults → Availability → 5-step Pricing → Snapshots → Payment → Voucher", () => {
  // 1) CMS Global Defaults
  const defaults = resolveEffectiveEngineDefaults({});

  // 2) Availability: open date with no daily capacity limit; explicit closure blocks booking
  const availConfig: ServiceAvailabilityConfig = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    serviceType: "tour",
    serviceId: "11111111-1111-4111-8111-111111111111",
    tourId: "11111111-1111-4111-8111-111111111111",
    availabilityMode: "daily",
    useGlobalDefaults: false,
    timezone: "UTC",
    cutoffHours: 12,
    minAdvanceDays: 0,
    maxAdvanceDays: 365,
    defaultCapacity: null, // No daily passenger capacity restrictions
    operatingDays: [0, 1, 2, 3, 4, 5, 6],
    isActive: true,
    customSettings: {
      allWeekdays: true,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      allMonths: true,
      months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      periodRules: [
        {
          id: "c1",
          label: "Maintenance Closure",
          status: "closed",
          startDate: "2026-08-10",
          endDate: "2026-08-10",
          isActive: true,
        },
      ],
      recurringRules: [],
      closures: [],
    },
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  const openAvail = evaluateServiceAvailability({
    config: availConfig,
    rules: [],
    effectiveDefaults: defaults,
    request: {
      serviceType: "tour",
      serviceId: availConfig.serviceId,
      serviceDate: "2026-08-15",
      requestedPax: 50, // Large group succeeds (no daily capacity cap)
      now: new Date("2026-08-01T10:00:00Z"),
    },
  });
  assert.equal(openAvail.available, true);

  const closedAvail = evaluateServiceAvailability({
    config: availConfig,
    rules: [],
    effectiveDefaults: defaults,
    request: {
      serviceType: "tour",
      serviceId: availConfig.serviceId,
      serviceDate: "2026-08-10",
      requestedPax: 2,
      now: new Date("2026-08-01T10:00:00Z"),
    },
  });
  assert.equal(closedAvail.available, false);

  // 3) Pricing: adult-indexed 1..N, infant $0 without shifting index, discount on pax only, extras not discounted
  const pricingConfig: ServicePricingConfig = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    serviceType: "tour",
    serviceId: availConfig.serviceId,
    tourId: availConfig.serviceId,
    currencyCode: "USD",
    useGlobalDefaults: false,
    taxRateBps: 1000, // 10%
    taxInclusive: false,
    cancellationPolicyId: null,
    tourPricingLevelCount: 45,
    isRefundable: true,
    useGlobalCancellationPolicy: false,
    isActive: true,
    version: 1,
    overrideSettings: {
      discount: {
        name: "Early Bird 10%",
        valueType: "percentage",
        percentageBps: 1000,
        fixedAmountMinor: null,
        startDate: "2026-08-01",
        endDate: "2026-08-31",
        weekdays: [],
        isActive: true,
      },
      extras: [
        {
          id: "pickup",
          name: "Private Hotel Pickup",
          description: "Round-trip transfer",
          unitPriceMinor: 5000,
          minQuantity: 1,
          maxQuantity: 10,
          isActive: true,
        },
      ],
    },
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  const rule: TourPricingRule = {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    pricingConfigId: pricingConfig.id,
    tourId: availConfig.serviceId,
    ruleName: "Standard",
    pricingModel: "adult_indexed",
    validFrom: null,
    validTo: null,
    daysOfWeek: null,
    minPax: 1,
    maxPax: 45,
    adultPriceMinor: 10000,
    childPriceMinor: 6000,
    infantPriceMinor: 0,
    groupPriceMinor: null,
    netAdultCostMinor: null,
    netChildCostMinor: null,
    priority: 1,
    isActive: true,
    metadata: {},
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  const levels: TourPricingLevel[] = [
    {
      id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
      pricingRuleId: rule.id,
      tourId: availConfig.serviceId,
      paxIndex: 1,
      adultPriceMinor: 12000,
      childPriceMinor: 7000,
      infantPriceMinor: 0,
      netAdultCostMinor: null,
      netChildCostMinor: null,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    {
      id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
      pricingRuleId: rule.id,
      tourId: availConfig.serviceId,
      paxIndex: 2,
      adultPriceMinor: 10000,
      childPriceMinor: 6000,
      infantPriceMinor: 0,
      netAdultCostMinor: null,
      netChildCostMinor: null,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ];

  // Children without adults must be rejected
  const noAdultQuote = calculateTourPriceQuote({
    config: pricingConfig,
    rules: [rule],
    levels,
    effectiveDefaults: defaults,
    request: {
      tourId: availConfig.serviceId,
      serviceDate: "2026-08-15",
      adults: 0,
      children: 2,
      infants: 0,
    },
  });
  assert.equal(noAdultQuote.ok, false);

  // 2 adults + 1 child + 1 infant + 1 extra ($50)
  // Base pax: 2*10000 + 1*6000 = 26000 (infant $0, index stays 2)
  // Discount 10% on pax only: 2600 → discounted pax = 23400
  // Extras: 5000 (not discounted) → pre-tax total = 28400
  // Tax 10% exclusive: 2840 → total = 31240
  const quote = calculateTourPriceQuote({
    config: pricingConfig,
    rules: [rule],
    levels,
    effectiveDefaults: defaults,
    request: {
      tourId: availConfig.serviceId,
      serviceDate: "2026-08-15",
      adults: 2,
      children: 1,
      infants: 1,
      selectedExtras: [{ extraId: "pickup", quantity: 1 }],
    },
  });
  assert.equal(quote.ok, true);
  if (!quote.ok) return;
  assert.equal(quote.pricingIndex, 2);
  assert.equal(quote.infantUnitMinor, 0);
  assert.equal(quote.discountMinor, 2600);
  assert.equal(quote.extrasMinor, 5000);
  assert.equal(quote.taxMinor, 2840);
  assert.equal(quote.totalMinor, 31240);

  // 4) Immutable Pricing & Cancellation Snapshots
  const pricingSnapshot = buildTourPricingSnapshot(availConfig.serviceId, quote);
  assert.equal(pricingSnapshot.totalMinor, 31240);

  const windows: CancellationPolicyWindow[] = [
    {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      ownerType: "service_override",
      defaultScope: null,
      pricingConfigId: pricingConfig.id,
      hoursBeforeStart: 24,
      chargeType: "percentage",
      chargePercentageBps: 5000, // 50%
      chargeFixedMinor: null,
      currencyCode: "USD",
      description: "50% fee within 24 hours",
      sortOrder: 0,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ];
  const resolvedPolicy = resolveEffectiveCancellationPolicy({
    config: pricingConfig,
    globalIsRefundable: defaults.isRefundable,
    globalWindows: [],
    serviceWindows: windows,
  });
  assert.equal(resolvedPolicy.ok, true);
  if (!resolvedPolicy.ok) return;
  const deadlines = calculateCancellationDeadlines(
    "2026-08-15T09:00:00Z",
    resolvedPolicy.policy.windows,
  );
  const policySnapshot = buildPolicySnapshotPayload({
    cancellationPolicyId: null,
    policySlug: null,
    policyName: resolvedPolicy.policy.policyName,
    policySource: resolvedPolicy.policy.policySource,
    freeCancelHours: null,
    isRefundable: true,
    scheduledStartAt: "2026-08-15T09:00:00Z",
    windows: deadlines,
    summary: resolvedPolicy.policy.summary,
  });
  assert.equal(policySnapshot.windows.length, 1);

  // 5) Initial storefront booking → Pending / Unconfirmed → Staff verification → Paid / Confirmed + Voucher
  const initial = resolveInitialStorefrontBookingStatus("bank_transfer");
  assert.equal(initial.paymentStatus, "pending");
  assert.equal(initial.bookingStatus, "unconfirmed");

  const verified = resolveBookingAndPaymentOutcome({
    paymentMethod: "bank_transfer",
    paymentOutcome: "paid",
    fulfillmentType: "instant",
  });
  assert.equal(canTransitionPaymentStatus(initial.paymentStatus, verified.paymentStatus), true);
  assert.equal(canTransitionBookingStatus(initial.bookingStatus, verified.bookingStatus), true);
  assert.equal(verified.issueVoucher, true);

  const ref = "NGK-2026-000123";
  assert.equal(isValidBookingReference(ref), true);
  const voucher = buildBookingVoucherPayload({
    bookingReference: ref,
    tourId: availConfig.serviceId,
    tourTitle: "Cappadocia Sunrise",
    serviceDate: "2026-08-15",
    leadGuestName: "Approved B2B Agent",
    adults: 2,
    children: 1,
    infants: 1,
    extras: [{ id: "pickup", name: "Private Hotel Pickup", quantity: 1, totalMinor: 5000 }],
    currencyCode: "USD",
    totalMinor: quote.totalMinor,
  });
  assert.equal(voucher.bookingReference, ref);
  assert.equal(voucher.voucherCode, `VCH-${ref}`);
});

test("Phase 6 storefront access control: only active B2B agents and staff access pricing/booking", () => {
  assert.equal(canViewStorefrontPrices(null), false);
  assert.equal(canViewStorefrontPrices(undefined), false);

  const activeAgent: VerifiedStorefrontUser = {
    userId: "11111111-1111-4111-8111-111111111111",
    email: "agent@agency.com",
    fullName: "Active Agent",
    status: "active",
    accountType: "agent",
    roleSlugs: ["b2b_agent"],
    permissions: ["tms.agent.portal"],
  };
  assert.equal(canViewStorefrontPrices(activeAgent), true);

  const activeStaff: VerifiedStorefrontUser = {
    ...activeAgent,
    accountType: "staff",
    roleSlugs: ["admin"],
  };
  assert.equal(canViewStorefrontPrices(activeStaff), true);
});

test("Phase 6 shared architecture compatibility: single central bookings model across channels", () => {
  assert.ok(BOOKING_CHANNELS.includes("storefront"));
  assert.ok(BOOKING_CHANNELS.includes("b2b_portal"));
  assert.ok(BOOKING_CHANNELS.includes("tms"));
  assert.ok(BOOKING_CHANNELS.includes("api"));
  assert.ok(BOOKING_CHANNELS.includes("manual"));
});

test("Phase 6 SQL consistency, deployment-model separation & defense-in-depth lock across database-ngk.sql and database-ngk-patch.sql", () => {
  const fullSql = fs.readFileSync(path.join(ROOT, "database-ngk.sql"), "utf8");
  const patchSql = fs.readFileSync(path.join(ROOT, "database-ngk-patch.sql"), "utf8");

  // 1. Full schema completeness in database-ngk.sql
  assert.ok(
    fullSql.includes("CREATE OR REPLACE FUNCTION public.is_valid_bcp47_language_tag"),
    "database-ngk.sql must retain core schema functions such as is_valid_bcp47_language_tag",
  );
  for (const historicalObject of [
    "CREATE TABLE IF NOT EXISTS public.cms_pages",
    "CREATE TABLE IF NOT EXISTS public.cms_global_countries",
    "CREATE TABLE IF NOT EXISTS public.tours",
    "CREATE TABLE IF NOT EXISTS public.tour_variant_groups",
  ]) {
    assert.ok(
      fullSql.includes(historicalObject),
      `database-ngk.sql must retain full schema object: ${historicalObject}`,
    );
    assert.ok(
      !patchSql.includes(historicalObject),
      `database-ngk-patch.sql must not duplicate historical CMS/Tours object: ${historicalObject}`,
    );
  }

  // 2. Pricing & Booking Engine Phases 1–6 consistency between database-ngk.sql and database-ngk-patch.sql
  const marker = "-- PHASE 1: PRICING, AVAILABILITY & BOOKING ENGINE FOUNDATION";
  const fullIdx = fullSql.indexOf(marker);
  const patchIdx = patchSql.indexOf(marker);
  assert.ok(fullIdx >= 0, "database-ngk.sql must contain Pricing & Booking Engine Phase 1–6");
  assert.ok(patchIdx >= 0, "database-ngk-patch.sql must contain Pricing & Booking Engine Phase 1–6");

  const fullSlice = fullSql.slice(fullIdx).replace(/\r\n/g, "\n").trim();
  const patchSlice = patchSql.slice(patchIdx).replace(/\r\n/g, "\n").trim();
  assert.equal(
    fullSlice,
    patchSlice,
    "Pricing & Booking Engine Phases 1–6 SQL must remain 100% identical in database-ngk.sql and database-ngk-patch.sql",
  );

  // 3. Patch header documents prerequisites & contains no standalone executable diagnostic SELECT statements
  assert.ok(
    patchSql.includes("Prerequisites (must already exist from database-ngk.sql"),
    "database-ngk-patch.sql header must document prerequisite modules",
  );
  const patchLines = patchSql.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < patchLines.length; i++) {
    const line = patchLines[i];
    if (/^SELECT\b/i.test(line)) {
      const prev = (patchLines[i - 1] ?? "").trim();
      assert.ok(
        /^(INSERT INTO|\)$|AS \$\$)/i.test(prev),
        `Unexpected standalone executable SELECT at database-ngk-patch.sql:${i + 1}: ${line}`,
      );
    }
  }

  // 4. Phase 6 defense-in-depth fix inside engine_create_booking in BOTH files
  for (const [label, sql] of [
    ["database-ngk.sql", fullSql],
    ["database-ngk-patch.sql", patchSql],
  ] as const) {
    assert.ok(
      sql.includes("v_booking_status := 'unconfirmed';"),
      `${label}: engine_create_booking must force non-manager callers to unconfirmed`,
    );
    assert.ok(
      sql.includes("v_payment_status := 'pending';"),
      `${label}: engine_create_booking must force non-manager callers to pending`,
    );
  }
});
