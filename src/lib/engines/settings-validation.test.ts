import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidIanaTimezone,
  isValidIsoDate,
  parseGlobalAvailabilityDefaults,
  parseGlobalPricingDefaults,
  validateGeneralAvailabilityInput,
  validateGeneralPricingInput,
} from "./settings-validation";

test("isValidIsoDate validates calendar dates strictly", () => {
  assert.equal(isValidIsoDate("2026-12-10"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false); // 2026 is not a leap year
  assert.equal(isValidIsoDate("2028-02-29"), true);
  assert.equal(isValidIsoDate("12-10-2026"), false);
  assert.equal(isValidIsoDate(""), false);
});

test("isValidIanaTimezone validates real IANA timezones", () => {
  assert.equal(isValidIanaTimezone("UTC"), true);
  assert.equal(isValidIanaTimezone("Asia/Dubai"), true);
  assert.equal(isValidIanaTimezone("Europe/London"), true);
  assert.equal(isValidIanaTimezone("Not/A_Real_Zone"), false);
  assert.equal(isValidIanaTimezone(""), false);
});

test("validateGeneralPricingInput accepts valid pricing, adjustments, discounts, and cancellation windows", () => {
  const result = validateGeneralPricingInput({
    baseCurrency: "usd",
    defaultTourPricingLevels: 45,
    defaultTaxRateBps: 500,
    taxInclusive: true,
    defaultHoldMinutes: 20,
    defaultConfirmationMode: "instant",
    defaultIsRefundable: true,
    pricingDefaults: {
      priceAdjustments: [
        {
          id: "peak-1",
          name: "Weekend Peak",
          kind: "peak_day",
          valueType: "percentage",
          direction: "increase",
          percentageBps: 1500,
          fixedAmountMinor: null,
          startDate: "2026-12-01",
          endDate: "2026-12-31",
          weekdays: [5, 6],
          months: [12],
          isActive: true,
        },
        {
          id: "season-1",
          name: "Summer Fixed Discount",
          kind: "seasonal",
          valueType: "fixed_amount",
          direction: "decrease",
          percentageBps: null,
          fixedAmountMinor: 1500,
          startDate: null,
          endDate: null,
          weekdays: [],
          months: [6, 7, 8],
          isActive: true,
        },
      ],
      discounts: {
        allowGlobalDiscounts: true,
        maxDiscountPercentageBps: 4000,
        allowStackingWithAdjustments: false,
        defaultDiscountType: "percentage",
        defaultDiscountPercentageBps: 1000,
        defaultDiscountFixedMinor: null,
      },
    },
    cancellationWindows: [
      {
        hoursBeforeStart: 24,
        chargeType: "percentage",
        chargePercentageBps: 5000,
        description: "50% fee within 24h",
        isActive: true,
      },
      {
        hoursBeforeStart: 48,
        chargeType: "fixed_amount",
        chargeFixedMinor: 2500,
        currencyCode: "USD",
        description: "$25 admin fee within 48h",
        isActive: true,
      },
    ],
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.baseCurrency, "USD");
    assert.equal(result.data.defaultTourPricingLevels, 45);
    assert.equal(result.data.pricingDefaults.priceAdjustments.length, 2);
    assert.equal(result.data.cancellationWindows.length, 2);
  }
});

test("validateGeneralPricingInput rejects duplicate cancellation window hours and invalid date ranges", () => {
  const dup = validateGeneralPricingInput({
    baseCurrency: "USD",
    defaultTourPricingLevels: 45,
    defaultTaxRateBps: 0,
    taxInclusive: true,
    defaultHoldMinutes: 15,
    defaultConfirmationMode: "instant",
    defaultIsRefundable: true,
    pricingDefaults: {
      priceAdjustments: [],
      discounts: {
        allowGlobalDiscounts: true,
        maxDiscountPercentageBps: 5000,
        allowStackingWithAdjustments: false,
        defaultDiscountType: "percentage",
        defaultDiscountPercentageBps: 0,
      },
    },
    cancellationWindows: [
      { hoursBeforeStart: 24, chargeType: "percentage", chargePercentageBps: 5000 },
      { hoursBeforeStart: 24, chargeType: "percentage", chargePercentageBps: 10000 },
    ],
  });
  assert.equal(dup.ok, false);

  const badDates = validateGeneralPricingInput({
    baseCurrency: "USD",
    defaultTourPricingLevels: 45,
    defaultTaxRateBps: 0,
    taxInclusive: true,
    defaultHoldMinutes: 15,
    defaultConfirmationMode: "instant",
    defaultIsRefundable: true,
    pricingDefaults: {
      priceAdjustments: [
        {
          id: "bad-1",
          name: "Bad Range",
          kind: "seasonal",
          valueType: "percentage",
          direction: "increase",
          percentageBps: 500,
          startDate: "2026-12-20",
          endDate: "2026-12-10",
        },
      ],
      discounts: {
        allowGlobalDiscounts: true,
        maxDiscountPercentageBps: 5000,
        allowStackingWithAdjustments: false,
        defaultDiscountType: "percentage",
        defaultDiscountPercentageBps: 0,
      },
    },
    cancellationWindows: [],
  });
  assert.equal(badDates.ok, false);
});

test("validateGeneralAvailabilityInput validates weekdays, months, periods, recurring rules, closures, cutoff, and timezone without capacity limits", () => {
  const result = validateGeneralAvailabilityInput({
    defaultCutoffHours: 12,
    defaultTimezone: "Asia/Dubai",
    availabilityDefaults: {
      defaultOpenStatus: "open",
      allWeekdays: false,
      allowedWeekdays: [1, 2, 3, 4, 5],
      allMonths: false,
      allowedMonths: [10, 11, 12, 1, 2, 3],
      periodRules: [
        {
          id: "p1",
          label: "Winter Peak Open",
          status: "open",
          startDate: "2026-11-01",
          endDate: "2027-03-31",
          isActive: true,
        },
      ],
      recurringRules: [
        {
          id: "r1",
          label: "Sunday Closed in Summer",
          status: "closed",
          allWeekdays: false,
          weekdays: [7],
          allMonths: false,
          months: [6, 7, 8],
          startDate: null,
          endDate: null,
          isActive: true,
        },
      ],
      closureRules: [
        {
          id: "c1",
          label: "New Year Maintenance",
          startDate: "2027-01-01",
          endDate: "2027-01-02",
          reason: "Public holiday",
          isActive: true,
        },
      ],
    },
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.defaultCutoffHours, 12);
    assert.equal(result.data.defaultTimezone, "Asia/Dubai");
    assert.deepEqual(result.data.availabilityDefaults.allowedWeekdays, [1, 2, 3, 4, 5]);
    assert.deepEqual(result.data.availabilityDefaults.allowedMonths, [1, 2, 3, 10, 11, 12]);
    // Confirm no capacity field exists in global availability defaults
    assert.equal(
      "capacity" in (result.data.availabilityDefaults as unknown as Record<string, unknown>),
      false
    );
  }
});

test("validateGeneralAvailabilityInput rejects empty selected weekdays or invalid timezone", () => {
  const emptyWeekdays = validateGeneralAvailabilityInput({
    defaultCutoffHours: 24,
    defaultTimezone: "UTC",
    availabilityDefaults: {
      defaultOpenStatus: "open",
      allWeekdays: false,
      allowedWeekdays: [],
      allMonths: true,
      allowedMonths: [],
      periodRules: [],
      recurringRules: [],
      closureRules: [],
    },
  });
  assert.equal(emptyWeekdays.ok, false);

  const badTz = validateGeneralAvailabilityInput({
    defaultCutoffHours: 24,
    defaultTimezone: "Mars/Olympus",
    availabilityDefaults: {
      defaultOpenStatus: "open",
      allWeekdays: true,
      allowedWeekdays: [1, 2, 3, 4, 5, 6, 7],
      allMonths: true,
      allowedMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      periodRules: [],
      recurringRules: [],
      closureRules: [],
    },
  });
  assert.equal(badTz.ok, false);
});

test("parseGlobalPricingDefaults and parseGlobalAvailabilityDefaults handle empty JSON safely", () => {
  const pricing = parseGlobalPricingDefaults({});
  assert.deepEqual(pricing.priceAdjustments, []);
  assert.equal(pricing.discounts.allowGlobalDiscounts, true);

  const avail = parseGlobalAvailabilityDefaults({});
  assert.equal(avail.allWeekdays, true);
  assert.equal(avail.allMonths, true);
  assert.equal(avail.defaultOpenStatus, "open");
});
