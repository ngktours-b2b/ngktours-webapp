import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  resolveEffectiveTourCardReferencePaxTier,
  minorToMajorCurrencyUnits,
} from "@/lib/tours/card-reference-price";
import {
  calculateTourPriceQuote,
  selectBestTourPricingRule,
} from "@/lib/engines/pricing/tour-calculator";
import { FALLBACK_ENGINE_DEFAULTS } from "@/lib/engines/defaults-resolver";
import type {
  ServicePricingConfig,
  TourPricingLevel,
  TourPricingRule,
} from "@/types/booking-engine";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import type { VerifiedStorefrontUser } from "@/types/rbac";

const ROOT = process.cwd();
const PHASE1_MARKER =
  "-- PHASE 1: PRICING, AVAILABILITY & BOOKING ENGINE FOUNDATION";
const RPC_NAME =
  "CREATE OR REPLACE FUNCTION public.storefront_list_tour_card_reference_prices";

function readSql(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function extractCardReferenceRpc(sql: string): string {
  const start = sql.indexOf(RPC_NAME);
  assert.ok(start >= 0, "missing storefront_list_tour_card_reference_prices");
  const end = sql.indexOf(
    "REVOKE ALL ON FUNCTION public.storefront_list_tour_card_reference_prices",
    start,
  );
  assert.ok(end > start, "missing REVOKE after card reference RPC");
  return sql.slice(start, end);
}

/**
 * Mirrors the SQL card-display matrix selection:
 * the single active adult_indexed rule on the tour's pricing_config
 * (DB unique index) — no date/weekday/pax filters.
 */
function selectPrimaryAdultIndexedRule(
  rules: readonly {
    id: string;
    pricingConfigId: string;
    tourId: string;
    pricingModel: string;
    isActive: boolean;
    validFrom?: string | null;
    validTo?: string | null;
    daysOfWeek?: number[] | null;
    minPax?: number | null;
    maxPax?: number | null;
  }[],
  tourId: string,
  pricingConfigId: string,
) {
  return (
    rules.find(
      (r) =>
        r.tourId === tourId &&
        r.pricingConfigId === pricingConfigId &&
        r.isActive &&
        r.pricingModel === "adult_indexed",
    ) ?? null
  );
}

function lookupExactAdultUnit(
  levels: readonly { pricingRuleId: string; paxIndex: number; adultPriceMinor: number }[],
  ruleId: string,
  paxTier: number,
): number | null {
  const level = levels.find(
    (l) => l.pricingRuleId === ruleId && l.paxIndex === paxTier,
  );
  return level ? level.adultPriceMinor : null;
}

test("PHASE 1→EOF slices are identical in database-ngk.sql and database-ngk-patch.sql", () => {
  const full = readSql("database-ngk.sql");
  const patch = readSql("database-ngk-patch.sql");
  const fullIdx = full.indexOf(PHASE1_MARKER);
  const patchIdx = patch.indexOf(PHASE1_MARKER);
  assert.ok(fullIdx >= 0);
  assert.ok(patchIdx >= 0);
  assert.equal(
    full.slice(fullIdx),
    patch.slice(patchIdx),
    "PHASE 1→EOF must stay byte-identical across full schema and patch",
  );
});

test("storefront_list_tour_card_reference_prices is a direct matrix lookup (no date rule selection)", () => {
  for (const file of ["database-ngk.sql", "database-ngk-patch.sql"] as const) {
    const rpc = extractCardReferenceRpc(readSql(file));

    assert.ok(rpc.includes("SECURITY DEFINER"));
    assert.ok(rpc.includes("SET search_path = ''"));
    assert.ok(
      rpc.includes(
        "IF auth.uid() IS NULL OR NOT public.current_user_has_verified_mfa() THEN",
      ),
      `${file}: MFA gate required`,
    );
    assert.ok(
      rpc.includes("IF NOT public.current_user_is_eligible_storefront_buyer() THEN"),
      `${file}: eligible buyer gate required`,
    );
    assert.ok(rpc.includes("PERFORM p_service_date"));
    assert.ok(
      rpc.includes("tour_pricing_rules_one_active_adult_indexed_uidx"),
      `${file}: card RPC must rely on single-active-matrix unique index`,
    );
    assert.ok(rpc.includes("AND r.pricing_config_id = v_config.id"));
    assert.ok(rpc.includes("AND r.pricing_model = 'adult_indexed'"));
    assert.ok(rpc.includes("AND l.pax_index = v_effective_tier"));
    assert.ok(rpc.includes("'adultUnitMinor', v_level.adult_price_minor"));

    // Date-dependent booking filters must not appear in the rule SELECT WHERE.
    const ruleSelectIdx = rpc.indexOf("SELECT r.*");
    assert.ok(ruleSelectIdx >= 0);
    const ruleSelect = rpc.slice(ruleSelectIdx, ruleSelectIdx + 900);
    assert.equal(ruleSelect.includes("valid_from"), false, `${file}: no valid_from filter`);
    assert.equal(ruleSelect.includes("valid_to"), false, `${file}: no valid_to filter`);
    assert.equal(ruleSelect.includes("days_of_week"), false, `${file}: no days_of_week filter`);
    assert.equal(ruleSelect.includes("min_pax"), false, `${file}: no min_pax filter`);
    assert.equal(ruleSelect.includes("max_pax"), false, `${file}: no max_pax filter`);
    assert.equal(ruleSelect.includes("ISODOW"), false, `${file}: no weekday extraction`);
    assert.equal(ruleSelect.includes("ORDER BY"), false, `${file}: no priority ordering needed`);
    assert.equal(
      ruleSelect.includes("p_service_date"),
      false,
      `${file}: rule select must ignore p_service_date`,
    );

    // No booking-total multiplication in the RPC.
    assert.equal(rpc.includes(" * v_effective_tier"), false);
    assert.equal(rpc.includes("* v_level.adult_price_minor"), false);
    assert.ok(!/\badult_price_minor\s*\*/.test(rpc));

    // Override integrity: floor check, no trunc().
    assert.ok(rpc.includes("v_override_tier_num = floor(v_override_tier_num)"));
    assert.equal(rpc.includes("trunc("), false);

    const grants = readSql(file);
    assert.ok(
      grants.includes(
        "REVOKE ALL ON FUNCTION public.storefront_list_tour_card_reference_prices(uuid[], date) FROM PUBLIC, anon, service_role;",
      ),
    );
    assert.ok(
      grants.includes(
        "GRANT EXECUTE ON FUNCTION public.storefront_list_tour_card_reference_prices(uuid[], date) TO authenticated;",
      ),
    );
  }
});

test("global tier 20 and override 10 read exact stored matrix units (no nearby substitute)", () => {
  const configId = "cfg-1";
  const tourId = "tour-a";
  const rules = [
    {
      id: "rule-primary",
      pricingConfigId: configId,
      tourId,
      pricingModel: "adult_indexed",
      isActive: true,
      validFrom: "2099-01-01",
      validTo: "2099-12-31",
      daysOfWeek: [1],
      minPax: 1,
      maxPax: 5,
    },
    {
      id: "rule-inactive-history",
      pricingConfigId: configId,
      tourId,
      pricingModel: "adult_indexed",
      isActive: false,
    },
  ];
  const levels = [
    { pricingRuleId: "rule-primary", paxIndex: 10, adultPriceMinor: 7500 },
    { pricingRuleId: "rule-primary", paxIndex: 19, adultPriceMinor: 5100 },
    { pricingRuleId: "rule-primary", paxIndex: 20, adultPriceMinor: 5000 },
    { pricingRuleId: "rule-primary", paxIndex: 21, adultPriceMinor: 4900 },
    { pricingRuleId: "rule-inactive-history", paxIndex: 20, adultPriceMinor: 9999 },
  ];

  const primary = selectPrimaryAdultIndexedRule(rules, tourId, configId);
  assert.equal(primary?.id, "rule-primary");

  // Even with date/weekday/pax windows that would exclude this rule for booking,
  // card display still uses the primary adult_indexed matrix.
  const globalTier = resolveEffectiveTourCardReferencePaxTier({
    globalPaxTier: 20,
    overrideEnabled: false,
    overridePaxTier: 10,
  });
  assert.equal(globalTier, 20);
  assert.equal(lookupExactAdultUnit(levels, primary!.id, globalTier), 5000);
  assert.equal(minorToMajorCurrencyUnits(5000), 50);

  const overrideTier = resolveEffectiveTourCardReferencePaxTier({
    globalPaxTier: 20,
    overrideEnabled: true,
    overridePaxTier: 10,
  });
  assert.equal(overrideTier, 10);
  assert.equal(lookupExactAdultUnit(levels, primary!.id, overrideTier), 7500);
  assert.equal(minorToMajorCurrencyUnits(7500), 75);

  // Missing exact tier → unavailable (nearby 19/21 must not substitute).
  assert.equal(lookupExactAdultUnit(levels, primary!.id, 22), null);
});

test("invalid overrides fall back to the global tier", () => {
  const cases: Array<{
    enabled: boolean;
    tier: number | null;
    expected: number;
  }> = [
    { enabled: false, tier: 10, expected: 20 },
    { enabled: true, tier: 10, expected: 10 },
    { enabled: true, tier: 10.5, expected: 20 },
    { enabled: true, tier: 0, expected: 20 },
    { enabled: true, tier: -5, expected: 20 },
    { enabled: true, tier: 501, expected: 20 },
    { enabled: true, tier: null, expected: 20 },
  ];
  for (const c of cases) {
    assert.equal(
      resolveEffectiveTourCardReferencePaxTier({
        globalPaxTier: 20,
        overrideEnabled: c.enabled,
        overridePaxTier: c.tier,
      }),
      c.expected,
    );
  }
});

test("card display unit is not a booking total and ignores service date", () => {
  const unitMinor = 5000;
  const paxTier = 20;
  // Card display returns the stored unit, never unit * pax.
  assert.equal(minorToMajorCurrencyUnits(unitMinor), 50);
  assert.notEqual(unitMinor * paxTier, unitMinor);

  const primary = selectPrimaryAdultIndexedRule(
    [
      {
        id: "r1",
        pricingConfigId: "c1",
        tourId: "t1",
        pricingModel: "adult_indexed",
        isActive: true,
        validFrom: "2020-01-01",
        validTo: "2020-12-31",
        daysOfWeek: [7],
        minPax: 50,
        maxPax: 100,
      },
    ],
    "t1",
    "c1",
  );
  assert.equal(primary?.id, "r1");
});

test("booking quotes remain date-dependent and use selected passenger counts", () => {
  const config: ServicePricingConfig = {
    id: "cfg",
    serviceType: "tour",
    serviceId: "tour-1",
    tourId: "tour-1",
    currencyCode: "USD",
    useGlobalDefaults: true,
    taxRateBps: null,
    taxInclusive: null,
    cancellationPolicyId: null,
    tourPricingLevelCount: null,
    isRefundable: true,
    useGlobalCancellationPolicy: true,
    isActive: true,
    version: 1,
    overrideSettings: {
      cardReferencePaxTierOverrideEnabled: true,
      cardReferencePaxTier: 20,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  const weekdayRule: TourPricingRule = {
    id: "rule-weekday",
    pricingConfigId: "cfg",
    tourId: "tour-1",
    ruleName: "Weekday",
    pricingModel: "adult_indexed",
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
    daysOfWeek: [1, 2, 3, 4, 5],
    minPax: 1,
    maxPax: null,
    adultPriceMinor: 0,
    childPriceMinor: 0,
    infantPriceMinor: 0,
    groupPriceMinor: null,
    netAdultCostMinor: null,
    netChildCostMinor: null,
    priority: 10,
    isActive: true,
    metadata: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const weekendRule: TourPricingRule = {
    ...weekdayRule,
    id: "rule-weekend",
    ruleName: "Weekend",
    daysOfWeek: [6, 7],
    priority: 5,
  };

  // Tuesday 2026-12-15 → weekday rule; Saturday 2026-12-19 → weekend rule
  assert.equal(
    selectBestTourPricingRule([weekdayRule, weekendRule], "2026-12-15", 2, 3)?.id,
    "rule-weekday",
  );
  assert.equal(
    selectBestTourPricingRule([weekdayRule, weekendRule], "2026-12-19", 6, 3)?.id,
    "rule-weekend",
  );

  const levels: TourPricingLevel[] = [
    {
      id: "l3",
      pricingRuleId: "rule-weekday",
      tourId: "tour-1",
      paxIndex: 3,
      adultPriceMinor: 8000,
      childPriceMinor: 4000,
      infantPriceMinor: 0,
      netAdultCostMinor: null,
      netChildCostMinor: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "l20",
      pricingRuleId: "rule-weekday",
      tourId: "tour-1",
      paxIndex: 20,
      adultPriceMinor: 5000,
      childPriceMinor: 2500,
      infantPriceMinor: 0,
      netAdultCostMinor: null,
      netChildCostMinor: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const quote = calculateTourPriceQuote({
    request: {
      tourId: "tour-1",
      serviceDate: "2026-12-15",
      adults: 3,
      children: 1,
      infants: 0,
    },
    config,
    rules: [weekdayRule, weekendRule],
    levels,
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(quote.ok, true);
  if (!quote.ok) return;
  // Booking uses selected adults (3), not the card reference tier (20).
  assert.equal(quote.pricingIndex, 3);
  assert.equal(quote.adultUnitMinor, 8000);
  assert.equal(quote.subtotalMinor, 3 * 8000 + 1 * 4000);
  assert.notEqual(quote.subtotalMinor, 5000);
});

test("anonymous and unauthorized users cannot view storefront prices; eligible users can", () => {
  assert.equal(canViewStorefrontPrices(null), false);
  assert.equal(canViewStorefrontPrices(undefined), false);

  // Non-active / ineligible callers never produce VerifiedStorefrontUser.
  // canViewStorefrontPrices also rejects non-active status if one were forged.
  assert.equal(
    canViewStorefrontPrices({
      userId: "00000000-0000-4000-8000-000000000001",
      email: "suspended@example.com",
      fullName: "Suspended",
      status: "suspended",
      accountType: "agent",
      roleSlugs: ["b2b_agent"],
      permissions: ["tms.agent.portal"],
    } as unknown as VerifiedStorefrontUser),
    false,
  );

  const active: VerifiedStorefrontUser = {
    userId: "00000000-0000-4000-8000-000000000002",
    email: "agent@example.com",
    fullName: "Agent",
    status: "active",
    accountType: "agent",
    roleSlugs: ["b2b_agent"],
    permissions: ["tms.agent.portal"],
  };
  assert.equal(canViewStorefrontPrices(active), true);

  // Call sites must gate before RPC; RPC itself rejects ineligible sessions.
  const loader = fs.readFileSync(
    path.join(ROOT, "src/lib/tours/load-tour-card-reference-prices.ts"),
    "utf8",
  );
  assert.ok(loader.includes("storefront_list_tour_card_reference_prices"));
  assert.ok(loader.includes('import "server-only"'));
  assert.equal(loader.includes("createSupabaseAdminClient"), false);

  for (const relative of [
    "src/app/(public)/layout.tsx",
    "src/app/(public)/tours/search/page.tsx",
    "src/app/(public)/destinations/[slug]/page.tsx",
    "src/lib/catalog/load-storefront-featured-catalog.ts",
  ] as const) {
    const src = fs.readFileSync(path.join(ROOT, relative), "utf8");
    assert.ok(
      src.includes("canViewStorefrontPrices") ||
        src.includes("canViewPrices") ||
        src.includes("loadCanViewStorefrontPrices"),
      `${relative} must gate price attachment`,
    );
    assert.ok(
      src.includes("loadTourCardReferencePrices"),
      `${relative} must use the auth-gated loader`,
    );
  }
});
