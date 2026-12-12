import assert from "node:assert/strict";
import test from "node:test";
import { evaluateServiceAvailability } from "@/lib/engines/availability/evaluator";
import { FALLBACK_ENGINE_DEFAULTS } from "@/lib/engines/defaults-resolver";
import type {
  ServiceAvailabilityConfig,
  ServiceAvailabilityRule,
} from "@/types/booking-engine";

const TOUR_ID = "11111111-1111-4111-8111-111111111111";
const AVAIL_ID = "33333333-3333-4333-8333-333333333333";

function makeConfig(
  overrides: Partial<ServiceAvailabilityConfig> = {},
): ServiceAvailabilityConfig {
  return {
    id: AVAIL_ID,
    serviceType: "tour",
    serviceId: TOUR_ID,
    tourId: TOUR_ID,
    availabilityMode: "daily",
    useGlobalDefaults: true,
    timezone: null,
    cutoffHours: null,
    minAdvanceDays: 0,
    maxAdvanceDays: 365,
    defaultCapacity: 10,
    operatingDays: [1, 2, 3, 4, 5, 6, 7],
    isActive: true,
    customSettings: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeRule(
  overrides: Partial<ServiceAvailabilityRule> = {},
): ServiceAvailabilityRule {
  return {
    id: "avail-rule-1",
    availabilityConfigId: AVAIL_ID,
    ruleType: "blackout",
    startDate: "2026-12-25",
    endDate: "2026-12-25",
    daysOfWeek: null,
    capacityOverride: null,
    cutoffHoursOverride: null,
    priority: 100,
    reason: "Holiday closure",
    isActive: true,
    metadata: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

test("evaluateServiceAvailability blocks blackouts and enforces remaining capacity", () => {
  const now = new Date("2026-12-10T10:00:00.000Z");

  const blackoutRes = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-25",
      requestedPax: 2,
      now,
    },
    config: makeConfig(),
    rules: [makeRule()],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(blackoutRes.available, false);
  assert.equal(blackoutRes.status, "blackout");
  assert.equal(blackoutRes.appliedRuleId, "avail-rule-1");

  const capRes = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-20",
      requestedPax: 4,
      bookedPax: 8,
      now,
    },
    config: makeConfig({ defaultCapacity: 10 }),
    rules: [],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(capRes.available, false);
  assert.equal(capRes.status, "insufficient_capacity");
  assert.equal(capRes.remainingCapacity, 2);
});

test("evaluateServiceAvailability enforces weekly operating days, specific_dates open overrides, and cutoff hours", () => {
  const now = new Date("2026-12-10T10:00:00.000Z");

  // 2026-12-13 is Sunday (ISO 7); schedule only operates Mon-Fri
  const nonOperating = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-13",
      requestedPax: 2,
      now,
    },
    config: makeConfig({
      availabilityMode: "weekly_schedule",
      operatingDays: [1, 2, 3, 4, 5],
    }),
    rules: [],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(nonOperating.available, false);
  assert.equal(nonOperating.status, "non_operating_day");

  // Explicit open rule opens a specific_dates service with overridden capacity
  const specificOpen = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-20",
      requestedPax: 5,
      bookedPax: 2,
      now,
    },
    config: makeConfig({
      availabilityMode: "specific_dates",
      defaultCapacity: 4,
    }),
    rules: [
      makeRule({
        id: "open-special",
        ruleType: "open",
        startDate: "2026-12-20",
        endDate: "2026-12-20",
        capacityOverride: 12,
      }),
    ],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(specificOpen.available, true);
  assert.equal(specificOpen.status, "available");
  assert.equal(specificOpen.remainingCapacity, 10);

  // Cutoff check: 2026-12-11T00:00:00Z is only 14 hours after 2026-12-10T10:00:00Z (< 24h default cutoff)
  const cutoffPassed = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-11",
      requestedPax: 1,
      now,
    },
    config: makeConfig(),
    rules: [],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(cutoffPassed.available, false);
  assert.equal(cutoffPassed.status, "cutoff_passed");

  // Null individual-tour timezone/cutoff inherit global defaults; explicit tour overrides win
  const customGlobalDefaults = {
    ...FALLBACK_ENGINE_DEFAULTS,
    timezone: "Europe/London",
    cutoffHours: 6,
  };

  const inheritedAvail = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-11",
      requestedPax: 1,
      now,
    },
    config: makeConfig({ timezone: null, cutoffHours: null }),
    rules: [],
    effectiveDefaults: customGlobalDefaults,
  });
  assert.equal(inheritedAvail.available, true);
  assert.equal(inheritedAvail.effectiveTimezone, "Europe/London");
  assert.equal(inheritedAvail.effectiveCutoffHours, 6);

  const overriddenAvail = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-11",
      requestedPax: 1,
      now,
    },
    config: makeConfig({ timezone: "America/New_York", cutoffHours: 36 }),
    rules: [],
    effectiveDefaults: customGlobalDefaults,
  });
  assert.equal(overriddenAvail.available, false);
  assert.equal(overriddenAvail.status, "cutoff_passed");
  assert.equal(overriddenAvail.effectiveTimezone, "America/New_York");
  assert.equal(overriddenAvail.effectiveCutoffHours, 36);
});
