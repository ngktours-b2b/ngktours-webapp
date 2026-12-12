import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER,
  minorToMajorCurrencyUnits,
  parseTourCardReferencePriceItems,
  resolveEffectiveTourCardReferencePaxTier,
  validateTourCardReferencePaxTier,
} from "@/lib/tours/card-reference-price";
import { parseTourPricingOverrideSettings } from "@/lib/engines/tour-settings-validation";

test("validateTourCardReferencePaxTier accepts positive integers within bounds", () => {
  assert.deepEqual(validateTourCardReferencePaxTier(20), { ok: true, value: 20 });
  assert.deepEqual(validateTourCardReferencePaxTier("15"), { ok: true, value: 15 });
  assert.equal(validateTourCardReferencePaxTier(0).ok, false);
  assert.equal(validateTourCardReferencePaxTier(1.5).ok, false);
  assert.equal(validateTourCardReferencePaxTier(501).ok, false);
});

test("resolveEffectiveTourCardReferencePaxTier prefers valid override", () => {
  assert.equal(
    resolveEffectiveTourCardReferencePaxTier({
      globalPaxTier: 20,
      overrideEnabled: false,
      overridePaxTier: 10,
    }),
    20,
  );
  assert.equal(
    resolveEffectiveTourCardReferencePaxTier({
      globalPaxTier: 20,
      overrideEnabled: true,
      overridePaxTier: 10,
    }),
    10,
  );
  assert.equal(
    resolveEffectiveTourCardReferencePaxTier({
      globalPaxTier: 20,
      overrideEnabled: true,
      overridePaxTier: null,
    }),
    20,
  );
  assert.equal(DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER, 20);
});

test("resolveEffectiveTourCardReferencePaxTier falls back on fractional/zero/negative/out-of-range overrides", () => {
  for (const bad of [1.5, 10.1, 0, -1, 501, Number.NaN]) {
    assert.equal(
      resolveEffectiveTourCardReferencePaxTier({
        globalPaxTier: 20,
        overrideEnabled: true,
        overridePaxTier: bad,
      }),
      20,
      `expected global fallback for override ${String(bad)}`,
    );
  }
});

test("parseTourCardReferencePriceItems maps exact unit prices without multiplying by pax", () => {
  const items = parseTourCardReferencePriceItems({
    ok: true,
    items: [
      {
        tourId: "11111111-1111-4111-8111-111111111111",
        ok: true,
        paxTier: 20,
        currencyCode: "USD",
        adultUnitMinor: 5000,
      },
      {
        tourId: "22222222-2222-4222-8222-222222222222",
        ok: false,
        code: "missing_pricing_level",
        paxTier: 20,
      },
    ],
  });

  assert.equal(items.length, 2);
  assert.equal(items[0]?.ok, true);
  if (items[0]?.ok) {
    assert.equal(items[0].priceMajor, 50);
    assert.equal(items[0].adultUnitMinor, 5000);
    assert.equal(items[0].paxTier, 20);
  }
  assert.equal(items[1]?.ok, false);
  if (items[1] && !items[1].ok) {
    assert.equal(items[1].code, "missing_pricing_level");
  }
  assert.equal(minorToMajorCurrencyUnits(5000), 50);
});

test("parseTourPricingOverrideSettings defaults card reference override off", () => {
  const parsed = parseTourPricingOverrideSettings({});
  assert.equal(parsed.cardReferencePaxTierOverrideEnabled, false);
  assert.equal(parsed.cardReferencePaxTier, null);

  const enabled = parseTourPricingOverrideSettings({
    cardReferencePaxTierOverrideEnabled: true,
    cardReferencePaxTier: 10,
  });
  assert.equal(enabled.cardReferencePaxTierOverrideEnabled, true);
  assert.equal(enabled.cardReferencePaxTier, 10);
});
