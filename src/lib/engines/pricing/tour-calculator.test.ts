import assert from "node:assert/strict";
import test from "node:test";
import {
  FALLBACK_ENGINE_DEFAULTS,
  resolveEffectiveEngineDefaults,
} from "@/lib/engines/defaults-resolver";
import {
  buildTourPricingSnapshot,
  calculateTourPriceQuote,
  computeTaxMinor,
  parseIsoCalendarWeekday,
} from "@/lib/engines/pricing/tour-calculator";
import {
  DEFAULT_TOUR_PRICING_LEVELS,
  type EngineGlobalDefaults,
  type ServicePricingConfig,
  type TourPricingLevel,
  type TourPricingRule,
} from "@/types/booking-engine";

const TOUR_ID = "11111111-1111-4111-8111-111111111111";
const CONFIG_ID = "22222222-2222-4222-8222-222222222222";

function makeConfig(overrides: Partial<ServicePricingConfig> = {}): ServicePricingConfig {
  return {
    id: CONFIG_ID,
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

function makeRule(overrides: Partial<TourPricingRule> = {}): TourPricingRule {
  return {
    id: "rule-base",
    pricingConfigId: CONFIG_ID,
    tourId: TOUR_ID,
    ruleName: "Standard Adult-Indexed Rates",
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
    ...overrides,
  };
}

function makeManualLevel(
  paxIndex: number,
  adultPriceMinor: number,
  childPriceMinor: number,
  ruleId = "rule-base",
): TourPricingLevel {
  return {
    id: `lvl-${ruleId}-${paxIndex}`,
    pricingRuleId: ruleId,
    tourId: TOUR_ID,
    paxIndex,
    adultPriceMinor,
    childPriceMinor,
    infantPriceMinor: 0,
    netAdultCostMinor: null,
    netChildCostMinor: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

test("resolveEffectiveEngineDefaults uses global row for all scalar fields and ignores legacy seeded tour rows", async () => {
  assert.equal(DEFAULT_TOUR_PRICING_LEVELS, 45);
  assert.equal(FALLBACK_ENGINE_DEFAULTS.tourPricingLevels, 45);

  const globalRow: EngineGlobalDefaults = {
    id: "g1",
    scope: "global",
    baseCurrency: "EUR",
    defaultTimezone: "Europe/London",
    defaultCancellationPolicyId: "pol-global",
    defaultHoldMinutes: 30,
    defaultCutoffHours: 12,
    defaultTaxRateBps: 750,
    taxInclusive: false,
    defaultConfirmationMode: "on_request",
    defaultTourPricingLevels: 60,
    defaultIsRefundable: false,
    pricingDefaults: {},
    availabilityDefaults: {},
    bookingDefaults: {},
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };

  // Every scalar field reflects the global row
  const resolved = resolveEffectiveEngineDefaults({ globalRow });
  assert.equal(resolved.currencyCode, "EUR");
  assert.equal(resolved.timezone, "Europe/London");
  assert.equal(resolved.cancellationPolicyId, "pol-global");
  assert.equal(resolved.holdMinutes, 30);
  assert.equal(resolved.cutoffHours, 12);
  assert.equal(resolved.taxRateBps, 750);
  assert.equal(resolved.taxInclusive, false);
  assert.equal(resolved.confirmationMode, "on_request");
  assert.equal(resolved.tourPricingLevels, 60);
  assert.equal(resolved.isRefundable, false);

  // Even when a database contains a legacy seeded `scope = 'tour'` row with different values,
  // loadEffectiveEngineDefaults(supabase, "tour") queries `scope = 'global'` exclusively.
  const { loadEffectiveEngineDefaults } = await import("@/lib/engines/defaults");
  const dbRows = [
    {
      id: "g1",
      scope: "global",
      base_currency: "EUR",
      default_timezone: "Europe/London",
      default_cancellation_policy_id: "pol-global",
      default_hold_minutes: 30,
      default_cutoff_hours: 12,
      default_tax_rate_bps: 750,
      tax_inclusive: false,
      default_confirmation_mode: "on_request",
      default_tour_pricing_levels: 60,
      default_is_refundable: false,
      pricing_defaults: {},
      availability_defaults: {},
      booking_defaults: {},
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "g2",
      scope: "tour",
      base_currency: "USD",
      default_timezone: "Asia/Dubai",
      default_cancellation_policy_id: "pol-legacy-tour",
      default_hold_minutes: 15,
      default_cutoff_hours: 24,
      default_tax_rate_bps: 0,
      tax_inclusive: true,
      default_confirmation_mode: "instant",
      default_tour_pricing_levels: 45,
      default_is_refundable: true,
      pricing_defaults: {},
      availability_defaults: {},
      booking_defaults: {},
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    },
  ];

  const mockSupabase = {
    from() {
      return {
        select() {
          return {
            eq(_col: string, val: string) {
              return {
                async maybeSingle() {
                  return {
                    data: dbRows.find((r) => r.scope === val) ?? null,
                    error: null,
                  };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as Parameters<typeof loadEffectiveEngineDefaults>[0];

  const loadedForTour = await loadEffectiveEngineDefaults(mockSupabase, "tour");
  assert.equal(loadedForTour.currencyCode, "EUR");
  assert.equal(loadedForTour.timezone, "Europe/London");
  assert.equal(loadedForTour.cancellationPolicyId, "pol-global");
  assert.equal(loadedForTour.holdMinutes, 30);
  assert.equal(loadedForTour.cutoffHours, 12);
  assert.equal(loadedForTour.taxRateBps, 750);
  assert.equal(loadedForTour.taxInclusive, false);
  assert.equal(loadedForTour.confirmationMode, "on_request");
  assert.equal(loadedForTour.tourPricingLevels, 60);
  assert.equal(loadedForTour.isRefundable, false);
});

test("calculateTourPriceQuote inherits global defaults when tour overrides are null and honors explicit tour overrides", () => {
  const globalDefaults = resolveEffectiveEngineDefaults({
    globalRow: {
      id: "g1",
      scope: "global",
      baseCurrency: "EUR",
      defaultTimezone: "Europe/Paris",
      defaultCancellationPolicyId: "pol-global",
      defaultHoldMinutes: 25,
      defaultCutoffHours: 12,
      defaultTaxRateBps: 500,
      taxInclusive: false,
      defaultConfirmationMode: "instant",
      defaultTourPricingLevels: 60,
      defaultIsRefundable: true,
      pricingDefaults: {},
      availabilityDefaults: {},
      bookingDefaults: {},
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
  });

  const rule = makeRule({
    pricingModel: "per_person",
    adultPriceMinor: 10000,
    childPriceMinor: 5000,
  });

  // 1) Null individual-tour settings inherit global defaults
  const inherited = calculateTourPriceQuote({
    request: { tourId: TOUR_ID, serviceDate: "2026-12-15", adults: 1, children: 0 },
    config: makeConfig({
      currencyCode: null,
      taxRateBps: null,
      taxInclusive: null,
      tourPricingLevelCount: null,
      cancellationPolicyId: null,
    }),
    rules: [rule],
    effectiveDefaults: globalDefaults,
  });
  assert.equal(inherited.ok, true);
  if (inherited.ok) {
    assert.equal(inherited.currencyCode, "EUR");
    assert.equal(inherited.taxRateBps, 500);
    assert.equal(inherited.taxInclusive, false);
    assert.equal(inherited.taxMinor, 500);
    assert.equal(inherited.totalMinor, 10500);
    assert.equal(inherited.pricingLevelCount, 60);
    assert.equal(inherited.cancellationPolicyId, "pol-global");
  }

  // 2) Explicit individual-tour overrides take precedence over global defaults
  const overridden = calculateTourPriceQuote({
    request: { tourId: TOUR_ID, serviceDate: "2026-12-15", adults: 1, children: 0 },
    config: makeConfig({
      currencyCode: "AED",
      taxRateBps: 1000,
      taxInclusive: true,
      tourPricingLevelCount: 80,
      cancellationPolicyId: "pol-tour-override",
    }),
    rules: [rule],
    effectiveDefaults: globalDefaults,
  });
  assert.equal(overridden.ok, true);
  if (overridden.ok) {
    assert.equal(overridden.currencyCode, "AED");
    assert.equal(overridden.taxRateBps, 1000);
    assert.equal(overridden.taxInclusive, true);
    assert.equal(overridden.totalMinor, 10000);
    assert.equal(overridden.pricingLevelCount, 80);
    assert.equal(overridden.cancellationPolicyId, "pol-tour-override");
  }
});

test("parseIsoCalendarWeekday validates calendar dates and maps ISO weekdays", () => {
  assert.equal(parseIsoCalendarWeekday("2026-12-10"), 4);
  assert.equal(parseIsoCalendarWeekday("2026-12-13"), 7);
  assert.equal(parseIsoCalendarWeekday("2026-02-30"), null);
});

test("computeTaxMinor handles inclusive and exclusive basis points without floating-point drift", () => {
  assert.deepEqual(computeTaxMinor(10000, 500, false), {
    taxMinor: 500,
    totalMinor: 10500,
  });
  assert.deepEqual(computeTaxMinor(10500, 500, true), {
    taxMinor: 500,
    totalMinor: 10500,
  });
});

test("adult_indexed pricing uses adult quantity for BOTH Adult N and Child N regardless of child or infant count", () => {
  const rule = makeRule();
  // Manually entered individual prices (no formula)
  const levels: TourPricingLevel[] = [
    makeManualLevel(1, 25000, 18000),
    makeManualLevel(5, 11500, 7200),
    makeManualLevel(7, 9900, 6100),
  ];

  // Example: 5 adults + 2 children + 3 infants -> uses Adult 5 (11500) and Child 5 (7200), infants = 0
  const quote = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 5,
      children: 2,
      infants: 3,
    },
    config: makeConfig(),
    rules: [rule],
    levels,
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });

  assert.equal(quote.ok, true);
  if (!quote.ok) return;
  assert.equal(quote.pricingIndex, 5);
  assert.equal(quote.pricingLevelCount, 45);
  assert.equal(quote.adultUnitMinor, 11500);
  assert.equal(quote.childUnitMinor, 7200);
  assert.equal(quote.infantUnitMinor, 0);
  // 5 * 11500 (57500) + 2 * 7200 (14400) + 3 * 0 = 71900
  assert.equal(quote.subtotalMinor, 71900);
  assert.equal(quote.totalMinor, 71900);

  // Even with 10 children (total pax = 15), 5 adults STILL uses Adult 5 and Child 5
  const manyChildren = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 5,
      children: 10,
      infants: 2,
    },
    config: makeConfig(),
    rules: [rule],
    levels,
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(manyChildren.ok, true);
  if (!manyChildren.ok) return;
  assert.equal(manyChildren.pricingIndex, 5);
  assert.equal(manyChildren.adultUnitMinor, 11500);
  assert.equal(manyChildren.childUnitMinor, 7200);
  assert.equal(manyChildren.subtotalMinor, 5 * 11500 + 10 * 7200);

  const snapshot = buildTourPricingSnapshot(TOUR_ID, quote, "2026-12-10T10:00:00.000Z");
  assert.equal(snapshot.pricingIndex, 5);
  assert.equal(snapshot.pricingLevelCount, 45);
  assert.equal(snapshot.totalMinor, 71900);
});

test("children cannot book without at least one adult", () => {
  const quote = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 0,
      children: 3,
      infants: 0,
    },
    config: makeConfig(),
    rules: [makeRule()],
    levels: [makeManualLevel(1, 20000, 10000)],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });

  assert.equal(quote.ok, false);
  if (quote.ok) return;
  assert.equal(quote.code, "invalid_pax");
});

test("default ceiling is 45 levels, individual tours can increase to 60 or 100, and missing manual levels never auto-calculate", () => {
  const rule = makeRule();

  // Default 45 ceiling rejects adult index 46
  const exceedsDefault = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 46,
      children: 0,
    },
    config: makeConfig({ tourPricingLevelCount: null }),
    rules: [rule],
    levels: [makeManualLevel(46, 5500, 3500)],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(exceedsDefault.ok, false);
  if (exceedsDefault.ok) return;
  assert.equal(exceedsDefault.code, "exceeds_pricing_levels");

  // Tour configured for 100 levels accepts manually entered Adult 60 & Child 60
  const expanded = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 60,
      children: 4,
    },
    config: makeConfig({ tourPricingLevelCount: 100 }),
    rules: [rule],
    levels: [makeManualLevel(60, 4800, 3100)],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(expanded.ok, true);
  if (!expanded.ok) return;
  assert.equal(expanded.pricingIndex, 60);
  assert.equal(expanded.pricingLevelCount, 100);
  assert.equal(expanded.subtotalMinor, 60 * 4800 + 4 * 3100);

  // Missing manual level fails explicitly rather than generating a calculated tier
  const missingManual = calculateTourPriceQuote({
    request: {
      tourId: TOUR_ID,
      serviceDate: "2026-12-15",
      adults: 12,
      children: 1,
    },
    config: makeConfig({ tourPricingLevelCount: 45 }),
    rules: [rule],
    levels: [makeManualLevel(1, 20000, 10000), makeManualLevel(45, 5000, 3000)],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(missingManual.ok, false);
  if (missingManual.ok) return;
  assert.equal(missingManual.code, "missing_pricing_level");
});
