import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { TourPricingRule } from "@/types/booking-engine";
import {
  DUPLICATE_ACTIVE_ADULT_INDEXED_MESSAGE,
  resolveAdultIndexedMatrixForEditor,
} from "@/lib/engines/pricing/adult-indexed-matrix";
import { mapSafeAdminError } from "@/lib/validation/cms";
import {
  calculateTourPriceQuote,
  selectBestTourPricingRule,
} from "@/lib/engines/pricing/tour-calculator";
import { FALLBACK_ENGINE_DEFAULTS } from "@/lib/engines/defaults-resolver";

const ROOT = process.cwd();
const PHASE1 =
  "-- PHASE 1: PRICING, AVAILABILITY & BOOKING ENGINE FOUNDATION";

function makeRule(
  overrides: Partial<TourPricingRule> & Pick<TourPricingRule, "id" | "isActive">,
): TourPricingRule {
  return {
    pricingConfigId: "cfg-1",
    tourId: "tour-1",
    ruleName: "Matrix",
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
    metadata: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

test("resolveAdultIndexedMatrixForEditor prefers the single active adult_indexed matrix", () => {
  const active = makeRule({ id: "active", isActive: true, priority: 100 });
  const inactive = makeRule({
    id: "inactive",
    isActive: false,
    priority: 10,
    createdAt: "2025-01-01T00:00:00.000Z",
  });
  const other = makeRule({
    id: "per-person",
    isActive: true,
    pricingModel: "per_person",
    priority: 1,
  });

  const resolved = resolveAdultIndexedMatrixForEditor([inactive, other, active]);
  assert.equal(resolved.status, "active");
  if (resolved.status === "active") {
    assert.equal(resolved.rule.id, "active");
  }
});

test("inactive adult_indexed rules remain reusable when no active matrix exists", () => {
  const inactiveOlder = makeRule({
    id: "old",
    isActive: false,
    priority: 50,
    createdAt: "2025-01-01T00:00:00.000Z",
  });
  const inactiveNewer = makeRule({
    id: "new",
    isActive: false,
    priority: 100,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  // Caller passes rules ordered priority ASC, created_at ASC (loadTourPricingRules).
  const resolved = resolveAdultIndexedMatrixForEditor([
    inactiveOlder,
    inactiveNewer,
  ]);
  assert.equal(resolved.status, "inactive");
  if (resolved.status === "inactive") {
    assert.equal(resolved.rule.id, "old");
  }
});

test("duplicate active adult_indexed matrices are reported (not auto-picked)", () => {
  const a = makeRule({ id: "a", isActive: true, priority: 10 });
  const b = makeRule({ id: "b", isActive: true, priority: 20 });
  const resolved = resolveAdultIndexedMatrixForEditor([a, b]);
  assert.equal(resolved.status, "duplicate_active");
  if (resolved.status === "duplicate_active") {
    assert.deepEqual(
      resolved.rules.map((r) => r.id),
      ["a", "b"],
    );
  }
  assert.ok(DUPLICATE_ACTIVE_ADULT_INDEXED_MESSAGE.includes("Only one active"));
});

test("missing adult_indexed matrix returns missing", () => {
  const resolved = resolveAdultIndexedMatrixForEditor([
    makeRule({ id: "pp", isActive: true, pricingModel: "per_person" }),
  ]);
  assert.equal(resolved.status, "missing");
});

test("SQL enforces one active adult_indexed matrix and rejects a second via RPC", () => {
  const full = fs.readFileSync(path.join(ROOT, "database-ngk.sql"), "utf8");
  const patch = fs.readFileSync(path.join(ROOT, "database-ngk-patch.sql"), "utf8");

  for (const [label, sql] of [
    ["database-ngk.sql", full],
    ["database-ngk-patch.sql", patch],
  ] as const) {
    assert.ok(
      sql.includes(
        "CREATE UNIQUE INDEX IF NOT EXISTS tour_pricing_rules_one_active_adult_indexed_uidx",
      ),
      `${label} missing partial unique index`,
    );
    assert.ok(
      sql.includes(
        "ON public.tour_pricing_rules (pricing_config_id)\n  WHERE is_active = true AND pricing_model = 'adult_indexed';",
      ) ||
        sql.includes(
          "ON public.tour_pricing_rules (pricing_config_id)\r\n  WHERE is_active = true AND pricing_model = 'adult_indexed';",
        ),
      `${label} unique index predicate incorrect`,
    );
    assert.ok(
      sql.includes("duplicate_active_adult_indexed_matrix"),
      `${label} upsert must reject second active adult_indexed matrix`,
    );
    assert.ok(
      sql.includes("Cannot create tour_pricing_rules_one_active_adult_indexed_uidx"),
      `${label} must fail closed on existing duplicates before index create`,
    );
    const guardStart = sql.indexOf(
      "-- One active adult_indexed matrix per tour pricing configuration",
    );
    const guardEnd = sql.indexOf(
      "CREATE UNIQUE INDEX IF NOT EXISTS tour_pricing_rules_one_active_adult_indexed_uidx",
      guardStart,
    );
    assert.ok(guardStart >= 0 && guardEnd > guardStart, `${label} guard block missing`);
    const guard = sql.slice(guardStart, guardEnd);
    assert.equal(
      /UPDATE\s+public\.tour_pricing_rules/i.test(guard),
      false,
      `${label} must not auto-modify pricing rows in the duplicate guard`,
    );
    assert.equal(
      /DELETE\s+FROM\s+public\.tour_pricing_rules/i.test(guard),
      false,
      `${label} must not delete pricing rows in the duplicate guard`,
    );
  }

  const fullIdx = full.indexOf(PHASE1);
  const patchIdx = patch.indexOf(PHASE1);
  assert.ok(fullIdx >= 0 && patchIdx >= 0);
  assert.equal(
    full.slice(fullIdx),
    patch.slice(patchIdx),
    "PHASE 1→EOF must stay identical",
  );
});

test("CMS save action reuses active matrix and never creates a second active one", () => {
  const src = fs.readFileSync(
    path.join(
      ROOT,
      "src/app/cmsadmin/dashboard/content/tours/[id]/pricing-availability/actions.ts",
    ),
    "utf8",
  );
  assert.ok(src.includes("resolveAdultIndexedMatrixForEditor"));
  assert.ok(src.includes("duplicate_active"));
  assert.ok(src.includes("status === \"inactive\""));
  assert.ok(src.includes("isActive: true"));
  // Active path updates levels on existing id without inserting a new rule.
  assert.ok(src.includes('matrixResolution.status === "active"'));
  assert.ok(src.includes("primaryRuleId = matrixResolution.rule.id"));
});

test("mapSafeAdminError surfaces duplicate active adult_indexed matrix clearly", () => {
  assert.equal(
    mapSafeAdminError(
      { code: "P0001", message: "duplicate_active_adult_indexed_matrix" },
      "fallback",
    ),
    DUPLICATE_ACTIVE_ADULT_INDEXED_MESSAGE,
  );
});

test("booking quote selection remains date-dependent and uses selected passenger count", () => {
  const weekday = makeRule({
    id: "weekday",
    isActive: true,
    priority: 10,
    daysOfWeek: [1, 2, 3, 4, 5],
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  });
  const weekend = makeRule({
    id: "weekend",
    isActive: true,
    priority: 5,
    daysOfWeek: [6, 7],
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  });

  // Booking quote helpers are unchanged: still date/weekday aware when
  // evaluating the (single) active matrix and selected passenger count.
  assert.equal(
    selectBestTourPricingRule([weekday], "2026-12-15", 2, 3)?.id,
    "weekday",
  );
  assert.equal(
    selectBestTourPricingRule([weekend], "2026-12-19", 6, 3)?.id,
    "weekend",
  );
  assert.equal(
    selectBestTourPricingRule([weekday], "2026-12-19", 6, 3),
    null,
  );

  const quote = calculateTourPriceQuote({
    request: {
      tourId: "tour-1",
      serviceDate: "2026-12-15",
      adults: 3,
      children: 0,
      infants: 0,
    },
    config: {
      id: "cfg-1",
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
      overrideSettings: {},
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    rules: [weekday],
    levels: [
      {
        id: "l3",
        pricingRuleId: "weekday",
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
    ],
    effectiveDefaults: FALLBACK_ENGINE_DEFAULTS,
  });
  assert.equal(quote.ok, true);
  if (!quote.ok) return;
  assert.equal(quote.pricingIndex, 3);
  assert.equal(quote.adultUnitMinor, 8000);
  assert.equal(quote.subtotalMinor, 24000);
});
