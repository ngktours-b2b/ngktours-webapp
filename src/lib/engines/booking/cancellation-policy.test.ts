import assert from "node:assert/strict";
import test from "node:test";
import {
  buildImmutableCancellationPolicySnapshot,
  calculateCancellationDeadlines,
  evaluateCancellationCharge,
  resolveEffectiveCancellationPolicy,
} from "@/lib/engines/booking/cancellation-policy";
import type { CancellationPolicyWindow } from "@/types/booking-engine";

function makeWindow(
  overrides: Partial<CancellationPolicyWindow> = {},
): CancellationPolicyWindow {
  return {
    id: "win-1",
    ownerType: "global_default",
    defaultScope: "tour",
    pricingConfigId: null,
    hoursBeforeStart: 24,
    chargeType: "percentage",
    chargePercentageBps: 10000,
    chargeFixedMinor: null,
    currencyCode: null,
    description: "Within 24h: 100% charge",
    sortOrder: 10,
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

test("resolveEffectiveCancellationPolicy enforces mandatory refundable selection for tours and supports global vs override windows", () => {
  // Missing refundable selection on tour is rejected
  const missing = resolveEffectiveCancellationPolicy({
    config: {
      serviceType: "tour",
      isRefundable: null,
      useGlobalCancellationPolicy: true,
      cancellationPolicyId: null,
    },
    globalIsRefundable: true,
    globalWindows: [makeWindow()],
    serviceWindows: [],
  });
  assert.equal(missing.ok, false);

  // Inherit global default windows when useGlobalCancellationPolicy = true
  const inherited = resolveEffectiveCancellationPolicy({
    config: {
      serviceType: "tour",
      isRefundable: true,
      useGlobalCancellationPolicy: true,
      cancellationPolicyId: null,
    },
    globalIsRefundable: true,
    globalWindows: [makeWindow({ id: "g-win", hoursBeforeStart: 48, chargePercentageBps: 5000 })],
    serviceWindows: [makeWindow({ id: "s-win", ownerType: "service_override", hoursBeforeStart: 72 })],
  });
  assert.equal(inherited.ok, true);
  if (!inherited.ok) return;
  assert.equal(inherited.policy.policySource, "global_default");
  assert.equal(inherited.policy.windows[0]?.id, "g-win");

  // Individual tour override windows win when useGlobalCancellationPolicy = false
  const overridden = resolveEffectiveCancellationPolicy({
    config: {
      serviceType: "tour",
      isRefundable: true,
      useGlobalCancellationPolicy: false,
      cancellationPolicyId: null,
    },
    globalIsRefundable: true,
    globalWindows: [makeWindow({ id: "g-win", hoursBeforeStart: 48 })],
    serviceWindows: [
      makeWindow({
        id: "s-win",
        ownerType: "service_override",
        defaultScope: null,
        pricingConfigId: "cfg-1",
        hoursBeforeStart: 72,
        chargeType: "fixed_amount",
        chargePercentageBps: null,
        chargeFixedMinor: 2500,
        currencyCode: "USD",
      }),
    ],
  });
  assert.equal(overridden.ok, true);
  if (!overridden.ok) return;
  assert.equal(overridden.policy.policySource, "service_override");
  assert.equal(overridden.policy.windows[0]?.id, "s-win");
});

test("evaluateCancellationCharge evaluates multiple time-based windows (fixed & percentage) from scheduled tour start time", () => {
  const scheduledStartAt = "2026-12-20T09:00:00.000Z";
  const windows: CancellationPolicyWindow[] = [
    makeWindow({
      id: "win-72h",
      hoursBeforeStart: 72,
      chargeType: "fixed_amount",
      chargePercentageBps: null,
      chargeFixedMinor: 2500, // $25.00 fixed fee between 72h and 24h
      currencyCode: "USD",
      description: "24h–72h before start: $25 admin fee",
    }),
    makeWindow({
      id: "win-24h",
      hoursBeforeStart: 24,
      chargeType: "percentage",
      chargePercentageBps: 10000, // 100% within 24h
      chargeFixedMinor: null,
      description: "Less than 24h before start: 100% charge",
    }),
  ];

  // Deadlines are computed directly from scheduled tour start time
  const deadlines = calculateCancellationDeadlines(scheduledStartAt, windows);
  assert.equal(deadlines.length, 2);
  assert.equal(deadlines[0]?.deadlineAt, "2026-12-17T09:00:00.000Z"); // 72h before
  assert.equal(deadlines[1]?.deadlineAt, "2026-12-19T09:00:00.000Z"); // 24h before

  // > 72h before start -> free cancellation
  const free = evaluateCancellationCharge({
    policy: { isRefundable: true, windows },
    scheduledStartAt,
    cancelledAt: "2026-12-16T09:00:00.000Z", // 96h before
    bookingTotalMinor: 50000,
  });
  assert.equal(free.chargeMinor, 0);
  assert.equal(free.refundMinor, 50000);

  // Between 72h and 24h before start -> $25 fixed fee
  const mid = evaluateCancellationCharge({
    policy: { isRefundable: true, windows },
    scheduledStartAt,
    cancelledAt: "2026-12-18T09:00:00.000Z", // 48h before
    bookingTotalMinor: 50000,
  });
  assert.equal(mid.chargeMinor, 2500);
  assert.equal(mid.refundMinor, 47500);
  assert.equal(mid.appliedWindow?.windowId, "win-72h");

  // < 24h before start -> 100% percentage charge
  const late = evaluateCancellationCharge({
    policy: { isRefundable: true, windows },
    scheduledStartAt,
    cancelledAt: "2026-12-19T21:00:00.000Z", // 12h before
    bookingTotalMinor: 50000,
  });
  assert.equal(late.chargeMinor, 50000);
  assert.equal(late.refundMinor, 0);
  assert.equal(late.appliedWindow?.windowId, "win-24h");

  // Non-refundable tour always charges 100% even 30 days ahead
  const nonRef = evaluateCancellationCharge({
    policy: { isRefundable: false, windows },
    scheduledStartAt,
    cancelledAt: "2026-11-20T09:00:00.000Z",
    bookingTotalMinor: 50000,
  });
  assert.equal(nonRef.chargeMinor, 50000);
  assert.equal(nonRef.refundMinor, 0);
});

test("buildImmutableCancellationPolicySnapshot locks deadlines and window charges at booking time", () => {
  const scheduledStartAt = "2026-12-20T09:00:00.000Z";
  const resolved = resolveEffectiveCancellationPolicy({
    config: {
      serviceType: "tour",
      isRefundable: true,
      useGlobalCancellationPolicy: false,
      cancellationPolicyId: "pol-1",
    },
    globalIsRefundable: true,
    globalWindows: [],
    serviceWindows: [
      makeWindow({
        id: "win-48h",
        ownerType: "service_override",
        defaultScope: null,
        pricingConfigId: "cfg-1",
        hoursBeforeStart: 48,
        chargeType: "percentage",
        chargePercentageBps: 5000,
      }),
    ],
  });
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;

  const snap = buildImmutableCancellationPolicySnapshot({
    policy: resolved.policy,
    scheduledStartAt,
    capturedAt: "2026-12-10T10:00:00.000Z",
  });

  assert.equal(snap.isRefundable, true);
  assert.equal(snap.policySource, "service_override");
  assert.equal(snap.scheduledStartAt, scheduledStartAt);
  assert.equal(snap.freeCancelHours, 48);
  assert.equal(snap.windows.length, 1);
  assert.equal(snap.windows[0]?.deadlineAt, "2026-12-18T09:00:00.000Z");
  assert.equal(snap.windows[0]?.chargePercentageBps, 5000);
});
