import assert from "node:assert/strict";
import test from "node:test";
import type {
  EngineGlobalDefaults,
  ServiceAvailabilityConfig,
  ServicePricingConfig,
  TourPricingLevel,
  TourPricingRule,
} from "@/types/booking-engine";
import { evaluateServiceAvailability } from "@/lib/engines/availability/evaluator";
import { resolveEffectiveEngineDefaults } from "@/lib/engines/defaults-resolver";
import { calculateTourPriceQuote } from "@/lib/engines/pricing/tour-calculator";
import {
  buildCustomAvailabilityCopyFromGlobal,
  validateTourAvailabilitySaveInput,
  validateTourPricingSaveInput,
} from "@/lib/engines/tour-settings-validation";

const TOUR_ID = "11111111-1111-4111-8111-111111111111";
const RULE_ID = "22222222-2222-4222-8222-222222222222";

function makeGlobalRow(
  overrides: Partial<EngineGlobalDefaults> = {},
): EngineGlobalDefaults {
  return {
    id: "g-1",
    scope: "global",
    baseCurrency: "USD",
    defaultTimezone: "Asia/Dubai",
    defaultCancellationPolicyId: null,
    defaultHoldMinutes: 15,
    defaultCutoffHours: 12,
    defaultTaxRateBps: 500, // 5%
    taxInclusive: false,
    defaultConfirmationMode: "instant",
    defaultTourPricingLevels: 45,
    defaultIsRefundable: true,
    pricingDefaults: {
      priceAdjustments: [
        {
          id: "peak-dec",
          name: "December Peak +20%",
          kind: "seasonal",
          valueType: "percentage",
          direction: "increase",
          percentageBps: 2000,
          fixedAmountMinor: null,
          startDate: "2026-12-01",
          endDate: "2026-12-31",
          weekdays: [],
          months: [12],
          isActive: true,
        },
      ],
      discounts: {
        allowGlobalDiscounts: true,
        maxDiscountPercentageBps: 5000,
        allowStackingWithAdjustments: true,
        defaultDiscountType: "percentage",
        defaultDiscountPercentageBps: 0,
        defaultDiscountFixedMinor: null,
      },
    },
    availabilityDefaults: {
      defaultOpenStatus: "open",
      allWeekdays: false,
      allowedWeekdays: [1, 2, 3, 4, 5, 6], // Mon-Sat open, Sunday closed
      allMonths: false,
      allowedMonths: [10, 11, 12, 1, 2, 3],
      periodRules: [
        {
          id: "open-sun-special",
          label: "Special Sunday Open",
          status: "open",
          startDate: "2026-12-20",
          endDate: "2026-12-20",
          isActive: true,
        },
      ],
      recurringRules: [
        {
          id: "rec-fri-closed-nov",
          label: "November Fridays Closed",
          status: "closed",
          allWeekdays: false,
          weekdays: [5],
          allMonths: false,
          months: [11],
          startDate: null,
          endDate: null,
          isActive: true,
        },
      ],
      closureRules: [
        {
          id: "close-holiday",
          label: "Holiday Blackout",
          startDate: "2026-12-25",
          endDate: "2026-12-26",
          reason: "Public holiday closure",
          isActive: true,
        },
      ],
    },
    bookingDefaults: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeTourPricingConfig(
  overrides: Partial<ServicePricingConfig> = {},
): ServicePricingConfig {
  return {
    id: "pc-1",
    serviceType: "tour",
    serviceId: TOUR_ID,
    tourId: TOUR_ID,
    currencyCode: null,
    useGlobalDefaults: true,
    taxRateBps: null,
    taxInclusive: null,
    cancellationPolicyId: null,
    tourPricingLevelCount: null,
    isRefundable: true,
    useGlobalCancellationPolicy: true,
    isActive: true,
    version: 1,
    overrideSettings: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeAdultIndexedRule(): TourPricingRule {
  return {
    id: RULE_ID,
    pricingConfigId: "pc-1",
    tourId: TOUR_ID,
    ruleName: "Standard Passenger Pricing",
    pricingModel: "adult_indexed",
    validFrom: null,
    validTo: null,
    daysOfWeek: null,
    minPax: 1,
    maxPax: null,
    adultPriceMinor: 0,
    childPriceMinor: 0,
    infantPriceMinor: 0,
    groupPriceMinor: null,
    netAdultCostMinor: null,
    netChildCostMinor: null,
    priority: 100,
    isActive: true,
    metadata: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

function makeLevel(
  paxIndex: number,
  adultPriceMinor: number,
  childPriceMinor: number,
  infantPriceMinor = 0,
): TourPricingLevel {
  return {
    id: `lvl-${paxIndex}`,
    pricingRuleId: RULE_ID,
    tourId: TOUR_ID,
    paxIndex,
    adultPriceMinor,
    childPriceMinor,
    infantPriceMinor,
    netAdultCostMinor: null,
    netChildCostMinor: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

function makeAvailConfig(
  overrides: Partial<ServiceAvailabilityConfig> = {},
): ServiceAvailabilityConfig {
  return {
    id: "ac-1",
    serviceType: "tour",
    serviceId: TOUR_ID,
    tourId: TOUR_ID,
    availabilityMode: "daily",
    useGlobalDefaults: true,
    timezone: null,
    cutoffHours: null,
    minAdvanceDays: 0,
    maxAdvanceDays: 365,
    defaultCapacity: null,
    operatingDays: [1, 2, 3, 4, 5, 6, 7],
    isActive: true,
    customSettings: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

test("Pricing Engine enforces exact 5-step calculation order: base -> global adjustment -> tour discount (not extras) -> extras -> tax", () => {
  const effectiveDefaults = resolveEffectiveEngineDefaults({
    globalRow: makeGlobalRow(), // +20% seasonal peak in Dec, 5% exclusive tax
  });

  // 5 adults + 2 children + 1 infant uses Adult 5 ($100) and Child 5 ($50), Infant ($0)
  // Step 1 Base passenger prices: 5 * 10000 + 2 * 5000 + 1 * 0 = 60,000 ($600.00)
  // Step 2 Global seasonal +20% peak adjustment: +12,000 -> adjusted passenger = 72,000 ($720.00)
  // Step 3 Tour discount 10% (adults & children ONLY, NOT extras): -7,200 -> discounted passenger = 64,800 ($648.00)
  // Step 4 Extras: 2 * $25.00 = 5,000 ($50.00, NOT discounted)
  // Step 5 Taxable = 64,800 + 5,000 = 69,800; 5% exclusive tax = 3,490; Final total = 73,290 ($732.90)
  const quote = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 5,
      children: 2,
      infants: 1,
      selectedExtras: [{ extraId: "pickup", quantity: 2 }],
    },
    config: makeTourPricingConfig({
      overrideSettings: {
        passengerTypes: { allowAdults: true, allowChildren: true, allowInfants: true },
        useGlobalAdjustments: true,
        priceAdjustments: [],
        discount: {
          name: "Winter 10% Off",
          valueType: "percentage",
          percentageBps: 1000,
          fixedAmountMinor: null,
          startDate: "2026-12-01",
          endDate: "2026-12-31",
          weekdays: [],
          isActive: true,
        },
        extras: [
          {
            id: "pickup",
            name: "Private Pickup",
            description: "Hotel pickup",
            unitPriceMinor: 2500,
            minQuantity: 1,
            maxQuantity: 5,
            isActive: true,
          },
        ],
      },
    }),
    rules: [makeAdultIndexedRule()],
    levels: [makeLevel(5, 10000, 5000, 0)],
    effectiveDefaults,
  });

  assert.equal(quote.ok, true);
  if (quote.ok) {
    assert.equal(quote.pricingIndex, 5);
    assert.equal(quote.basePassengerSubtotalMinor, 60000);
    assert.equal(quote.adjustmentMinor, 12000);
    assert.equal(quote.subtotalMinor, 72000);
    assert.equal(quote.discountMinor, 7200);
    assert.equal(quote.extrasMinor, 5000);
    assert.equal(quote.taxMinor, 3490);
    assert.equal(quote.totalMinor, 73290);
    assert.deepEqual(quote.appliedAdjustmentNames, ["December Peak +20%"]);
    assert.equal(quote.appliedDiscountName, "Winter 10% Off");
  }
});

test("Pricing Engine supports tour-specific adjustment override, passenger type toggles, and extra quantity bounds", () => {
  const effectiveDefaults = resolveEffectiveEngineDefaults({
    globalRow: makeGlobalRow(), // global has +20% in Dec
  });

  // Tour overrides adjustments with a fixed -$10.00 reduction instead of global +20%
  const quote = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 2,
      children: 0,
      infants: 0,
    },
    config: makeTourPricingConfig({
      overrideSettings: {
        passengerTypes: { allowAdults: true, allowChildren: false, allowInfants: false },
        useGlobalAdjustments: false,
        priceAdjustments: [
          {
            id: "tour-dec-cut",
            name: "Tour Promo -$10",
            kind: "seasonal",
            valueType: "fixed_amount",
            direction: "decrease",
            percentageBps: null,
            fixedAmountMinor: 1000,
            startDate: "2026-12-01",
            endDate: "2026-12-31",
            weekdays: [],
            months: [],
            isActive: true,
          },
        ],
        discount: null,
        extras: [
          {
            id: "vip",
            name: "VIP Lounge",
            description: "",
            unitPriceMinor: 3000,
            minQuantity: 2,
            maxQuantity: 4,
            isActive: true,
          },
        ],
      },
    }),
    rules: [makeAdultIndexedRule()],
    levels: [makeLevel(2, 10000, 5000, 0)],
    effectiveDefaults,
  });

  assert.equal(quote.ok, true);
  if (quote.ok) {
    assert.equal(quote.basePassengerSubtotalMinor, 20000);
    assert.equal(quote.adjustmentMinor, -1000);
    assert.equal(quote.subtotalMinor, 19000);
  }

  // Disabled child passenger type is rejected
  const childRejected = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 2,
      children: 1,
    },
    config: makeTourPricingConfig({
      overrideSettings: {
        passengerTypes: { allowAdults: true, allowChildren: false, allowInfants: false },
      },
    }),
    rules: [makeAdultIndexedRule()],
    levels: [makeLevel(2, 10000, 5000, 0)],
    effectiveDefaults,
  });
  assert.equal(childRejected.ok, false);
  if (!childRejected.ok) {
    assert.equal(childRejected.code, "invalid_pax");
  }

  // Extra quantity below minQuantity is rejected
  const badExtraQty = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 2,
      children: 0,
      selectedExtras: [{ extraId: "vip", quantity: 1 }],
    },
    config: makeTourPricingConfig({
      overrideSettings: {
        extras: [
          {
            id: "vip",
            name: "VIP Lounge",
            description: "",
            unitPriceMinor: 3000,
            minQuantity: 2,
            maxQuantity: 4,
            isActive: true,
          },
        ],
      },
    }),
    rules: [makeAdultIndexedRule()],
    levels: [makeLevel(2, 10000, 5000, 0)],
    effectiveDefaults,
  });
  assert.equal(badExtraQty.ok, false);
  if (!badExtraQty.ok) {
    assert.equal(badExtraQty.code, "invalid_extras");
  }
});

test("Availability Engine evaluates global JSONB closures, periods, recurring rules, weekdays, months without capacity limits", () => {
  const effectiveDefaults = resolveEffectiveEngineDefaults({
    globalRow: makeGlobalRow(),
  });
  const now = new Date("2026-10-01T00:00:00Z");
  const config = makeAvailConfig({ useGlobalDefaults: true });

  // 1) Explicit closure rule blocks booking (2026-12-25)
  const closedHoliday = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-25",
      requestedPax: 100, // Large pax — no daily passenger capacity limit imposed
      now,
    },
    config,
    rules: [],
    effectiveDefaults,
  });
  assert.equal(closedHoliday.available, false);
  assert.equal(closedHoliday.status, "blackout");

  // 2) Sunday (2026-12-13) blocked by allowedWeekdays [1..6]
  const closedSunday = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-13",
      requestedPax: 2,
      now,
    },
    config,
    rules: [],
    effectiveDefaults,
  });
  assert.equal(closedSunday.available, false);
  assert.equal(closedSunday.status, "non_operating_day");

  // 3) Special Sunday open period (2026-12-20) opens an otherwise-closed Sunday
  const specialOpenSunday = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-20",
      requestedPax: 50,
      now,
    },
    config,
    rules: [],
    effectiveDefaults,
  });
  assert.equal(specialOpenSunday.available, true);
  assert.equal(specialOpenSunday.effectiveCapacity, null);

  // 4) Disallowed month (July 2027) blocked by allowedMonths
  const closedMonth = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2027-07-15",
      requestedPax: 2,
      now,
    },
    config,
    rules: [],
    effectiveDefaults,
  });
  assert.equal(closedMonth.available, false);
  assert.equal(closedMonth.status, "non_operating_day");

  // 5) Recurring closure rule (November Friday 2026-11-06) blocks booking
  const recurringClosed = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-11-06",
      requestedPax: 2,
      now,
    },
    config,
    rules: [],
    effectiveDefaults,
  });
  assert.equal(recurringClosed.available, false);
  assert.equal(recurringClosed.status, "closed");
});

test("Custom Availability copy-on-switch stays independent from future global edits, and return-to-global restores inheritance", () => {
  const initialGlobal = resolveEffectiveEngineDefaults({
    globalRow: makeGlobalRow(),
  });

  // Switch to Custom copies global settings deeply
  const copied = buildCustomAvailabilityCopyFromGlobal({
    globalTimezone: initialGlobal.timezone,
    globalCutoffHours: initialGlobal.cutoffHours,
    globalAvailability: initialGlobal.availabilityDefaults,
  });

  // Simulate future global change closing all dates
  const updatedGlobal = resolveEffectiveEngineDefaults({
    globalRow: makeGlobalRow({
      availabilityDefaults: {
        defaultOpenStatus: "closed",
        allWeekdays: true,
        allowedWeekdays: [1, 2, 3, 4, 5, 6, 7],
        allMonths: true,
        allowedMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        periodRules: [],
        recurringRules: [],
        closureRules: [],
      },
    }),
  });

  const now = new Date("2026-10-01T00:00:00Z");

  // Custom tour remains open on 2026-12-15 despite global closing everything
  const customResult = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-15",
      requestedPax: 4,
      now,
    },
    config: makeAvailConfig({
      useGlobalDefaults: false,
      timezone: copied.timezone,
      cutoffHours: copied.cutoffHours,
      customSettings: copied.customAvailability as unknown as Record<string, unknown>,
    }),
    rules: [],
    effectiveDefaults: updatedGlobal,
  });
  assert.equal(customResult.available, true);

  // Switching back to Global clears custom fields and restores global inheritance
  const restored = validateTourAvailabilitySaveInput({
    isActive: true,
    useGlobalDefaults: true,
  });
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.data.useGlobalDefaults, true);
    assert.equal(restored.data.customAvailability, null);
    assert.equal(restored.data.timezone, null);
    assert.equal(restored.data.cutoffHours, null);
  }

  // Tour restored to global now reflects the updated global closed schedule
  const restoredEval = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: TOUR_ID,
      serviceDate: "2026-12-15",
      requestedPax: 4,
      now,
    },
    config: makeAvailConfig({ useGlobalDefaults: true, customSettings: {} }),
    rules: [],
    effectiveDefaults: updatedGlobal,
  });
  assert.equal(restoredEval.available, false);
});

test("validateTourPricingSaveInput enforces mandatory refundable selection and level ceiling up to 500", () => {
  const missingRefundable = validateTourPricingSaveInput(
    {
      useGlobalDefaults: true,
      useGlobalCancellationPolicy: true,
      levels: [],
    },
    "USD",
  );
  assert.equal(missingRefundable.ok, false);

  const valid500 = validateTourPricingSaveInput(
    {
      useGlobalDefaults: true,
      isRefundable: true,
      useGlobalCancellationPolicy: true,
      tourPricingLevelCount: 500,
      levels: [
        { paxIndex: 1, adultPriceMinor: 10000, childPriceMinor: 5000, infantPriceMinor: 0 },
        { paxIndex: 500, adultPriceMinor: 4000, childPriceMinor: 2000, infantPriceMinor: 0 },
      ],
    },
    "USD",
  );
  assert.equal(valid500.ok, true);
});
