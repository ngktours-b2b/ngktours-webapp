import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  canEditBulkPriceDrafts,
  canManageServicePricing,
  canReviewBulkPriceSubmissions,
  canViewBulkPriceEditor,
} from "@/lib/engines/permissions";
import { PERMISSION_CODES, type VerifiedStaffContext } from "@/types/rbac";
import type { BulkEditableServiceRow, BulkPriceDraftItemInput } from "@/types/bulk-pricing";
import {
  formatCompactRecordId,
  validateServiceCode,
} from "@/lib/cms/service-code";
import { buildBulkPriceMatrixModel } from "./matrix";
import {
  detectBulkPriceConflicts,
  extractChangedBulkItems,
  validateBulkPriceDraftInput,
  validateRejectionReason,
} from "./validation";

const ROOT = process.cwd();

function makeStaff(overrides: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "11111111-1111-4111-8111-111111111111",
    email: "staff@ngktours.com",
    fullName: "Staff User",
    status: "active",
    accountType: "staff",
    roleSlugs: ["content_manager"],
    permissions: [],
    ...overrides,
  };
}

function makeDraftItem(
  overrides: Partial<BulkPriceDraftItemInput> = {},
): BulkPriceDraftItemInput {
  return {
    serviceType: "tour",
    serviceId: "11111111-1111-4111-8111-111111111111",
    tourId: "11111111-1111-4111-8111-111111111111",
    pricingConfigId: "22222222-2222-4222-8222-222222222222",
    pricingRuleId: "33333333-3333-4333-8333-333333333333",
    serviceTitleSnapshot: "Cappadocia Sunrise Tour",
    paxIndex: 2,
    currencyCode: "USD",
    originalConfigVersion: 1,
    originalAdultPriceMinor: 12000,
    originalChildPriceMinor: 8500,
    originalLevelUpdatedAt: "2026-12-01T10:00:00Z",
    proposedAdultPriceMinor: 13500,
    proposedChildPriceMinor: 9000,
    ...overrides,
  };
}

test("extractChangedBulkItems retains only modified price levels", () => {
  const unchanged = makeDraftItem({
    paxIndex: 1,
    originalAdultPriceMinor: 10000,
    proposedAdultPriceMinor: 10000,
    originalChildPriceMinor: 7000,
    proposedChildPriceMinor: 7000,
  });
  const changed = makeDraftItem({
    paxIndex: 2,
    originalAdultPriceMinor: 12000,
    proposedAdultPriceMinor: 13000,
  });

  const result = extractChangedBulkItems([unchanged, changed]);
  assert.equal(result.length, 1);
  assert.equal(result[0]?.paxIndex, 2);
});

test("validateBulkPriceDraftInput rejects empty, negative, or duplicate items", () => {
  const emptyRes = validateBulkPriceDraftInput({
    title: "Test",
    notes: "",
    items: [
      makeDraftItem({
        originalAdultPriceMinor: 12000,
        proposedAdultPriceMinor: 12000,
        originalChildPriceMinor: 8500,
        proposedChildPriceMinor: 8500,
      }),
    ],
  });
  assert.equal(emptyRes.ok, false);

  const negativeRes = validateBulkPriceDraftInput({
    title: "Test",
    notes: "",
    items: [makeDraftItem({ proposedAdultPriceMinor: -100 })],
  });
  assert.equal(negativeRes.ok, false);

  const duplicateRes = validateBulkPriceDraftInput({
    title: "Test",
    notes: "",
    items: [makeDraftItem({ paxIndex: 2 }), makeDraftItem({ paxIndex: 2 })],
  });
  assert.equal(duplicateRes.ok, false);

  const validRes = validateBulkPriceDraftInput({
    title: "Summer 2026 Update",
    notes: "Adjusted adult rates",
    items: [
      makeDraftItem({ paxIndex: 1 }),
      makeDraftItem({ paxIndex: 2 }),
    ],
  });
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.changedItems.length, 2);
  }
});

test("validateRejectionReason requires 3–600 characters", () => {
  assert.equal(validateRejectionReason("  ").ok, false);
  assert.equal(validateRejectionReason("No").ok, false);
  assert.equal(validateRejectionReason("Rates exceed seasonal cap").ok, true);
});

test("detectBulkPriceConflicts blocks approval when live prices changed after draft creation", () => {
  const items = [
    makeDraftItem({
      serviceId: "11111111-1111-4111-8111-111111111111",
      serviceTitleSnapshot: "Tour A",
      pricingRuleId: "33333333-3333-4333-8333-333333333333",
      paxIndex: 1,
      originalAdultPriceMinor: 10000,
      originalChildPriceMinor: 7000,
      proposedAdultPriceMinor: 11000,
      proposedChildPriceMinor: 7500,
    }),
    makeDraftItem({
      serviceId: "44444444-4444-4444-8444-444444444444",
      serviceTitleSnapshot: "Tour B",
      pricingRuleId: "55555555-5555-4555-8555-555555555555",
      paxIndex: 2,
      originalAdultPriceMinor: 15000,
      originalChildPriceMinor: 10000,
      proposedAdultPriceMinor: 16000,
      proposedChildPriceMinor: 10500,
    }),
  ];

  // No conflicts when live matches baseline
  const matchingLive = new Map([
    ["33333333-3333-4333-8333-333333333333:1", { adultPriceMinor: 10000, childPriceMinor: 7000 }],
    ["55555555-5555-4555-8555-555555555555:2", { adultPriceMinor: 15000, childPriceMinor: 10000 }],
  ]);
  assert.equal(detectBulkPriceConflicts(items, matchingLive).length, 0);

  // Conflict detected when Tour B live adult price changed to 15500
  const driftedLive = new Map([
    ["33333333-3333-4333-8333-333333333333:1", { adultPriceMinor: 10000, childPriceMinor: 7000 }],
    ["55555555-5555-4555-8555-555555555555:2", { adultPriceMinor: 15500, childPriceMinor: 10000 }],
  ]);
  const conflicts = detectBulkPriceConflicts(items, driftedLive);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0]?.serviceTitle, "Tour B");
  assert.equal(conflicts[0]?.paxIndex, 2);
  assert.equal(conflicts[0]?.expectedAdultPriceMinor, 15000);
  assert.equal(conflicts[0]?.liveAdultPriceMinor, 15500);
});

test("Bulk Pricing RBAC permissions separate editing from Super Admin / Reviewer approval", () => {
  assert.ok(PERMISSION_CODES.includes("cms.bulk_pricing.view"));
  assert.ok(PERMISSION_CODES.includes("cms.bulk_pricing.edit"));
  assert.ok(PERMISSION_CODES.includes("cms.bulk_pricing.review"));

  const viewer = makeStaff({ permissions: ["cms.bulk_pricing.view"] });
  assert.equal(canViewBulkPriceEditor(viewer), true);
  assert.equal(canEditBulkPriceDrafts(viewer), false);
  assert.equal(canReviewBulkPriceSubmissions(viewer), false);

  const editor = makeStaff({ permissions: ["cms.bulk_pricing.view", "cms.bulk_pricing.edit"] });
  assert.equal(canViewBulkPriceEditor(editor), true);
  assert.equal(canEditBulkPriceDrafts(editor), true);
  assert.equal(canReviewBulkPriceSubmissions(editor), false);

  const reviewer = makeStaff({ permissions: ["cms.bulk_pricing.review"] });
  assert.equal(canViewBulkPriceEditor(reviewer), true);
  assert.equal(canReviewBulkPriceSubmissions(reviewer), true);

  const superAdmin = makeStaff({ roleSlugs: ["super_admin"], permissions: [] });
  assert.equal(canViewBulkPriceEditor(superAdmin), true);
  assert.equal(canEditBulkPriceDrafts(superAdmin), true);
  assert.equal(canReviewBulkPriceSubmissions(superAdmin), true);

  // Direct individual pricing permission remains immediate & unaffected
  const tourManager = makeStaff({ permissions: ["tms.tours.manage"] });
  assert.equal(canManageServicePricing(tourManager, "tour"), true);
});

test("SQL schema & patch lock: Bulk Price Editor tables, RLS, conflict-checked atomic RPC, and inheritance safety", () => {
  for (const filename of ["database-ngk.sql", "database-ngk-patch.sql"]) {
    const sql = fs.readFileSync(path.join(ROOT, filename), "utf8");
    for (const perm of [
      "cms.bulk_pricing.view",
      "cms.bulk_pricing.edit",
      "cms.bulk_pricing.review",
    ]) {
      assert.ok(sql.includes(`'${perm}'`), `${filename} must seed permission ${perm}`);
    }
    for (const table of [
      "public.bulk_price_submissions",
      "public.bulk_price_submission_items",
      "public.bulk_price_submission_history",
    ]) {
      assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `${filename} must create ${table}`);
      assert.ok(
        sql.includes(`REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;`),
        `${filename} must revoke direct writes on ${table}`,
      );
      assert.ok(
        sql.includes(`GRANT SELECT ON ${table} TO authenticated;`),
        `${filename} must grant SELECT only to authenticated on ${table}`,
      );
      assert.ok(
        sql.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`),
        `${filename} must enable RLS on ${table}`,
      );
    }
    for (const fn of [
      "admin_save_bulk_price_draft",
      "admin_submit_bulk_price_draft",
      "admin_approve_bulk_price_submission",
      "admin_reject_bulk_price_submission",
      "admin_delete_bulk_price_submission",
    ]) {
      assert.ok(
        sql.includes(`CREATE OR REPLACE FUNCTION public.${fn}`),
        `${filename} must define ${fn}`,
      );
      assert.ok(
        sql.includes(`REVOKE ALL ON FUNCTION public.${fn}`),
        `${filename} must revoke PUBLIC execute on ${fn}`,
      );
    }

    // Verify atomic approval RPC locks rows FOR UPDATE and never alters use_global_defaults
    const approveIdx = sql.indexOf("CREATE OR REPLACE FUNCTION public.admin_approve_bulk_price_submission");
    const rejectIdx = sql.indexOf("CREATE OR REPLACE FUNCTION public.admin_reject_bulk_price_submission");
    const approveBody = sql.slice(approveIdx, rejectIdx);
    assert.ok(approveBody.includes("FOR UPDATE"), "Approval RPC must lock rows FOR UPDATE");
    assert.ok(approveBody.includes("'conflict_blocked'"), "Approval RPC must block on conflicts");
    assert.equal(
      approveBody.includes("use_global_defaults = false"),
      false,
      "Approval RPC must never convert global-inherited tours into custom overrides",
    );

    // Regression lock: every bulk pricing audit log call must pass 6 args (including v_actor_email)
    for (const action of [
      "engine.bulk_pricing.draft_saved",
      "engine.bulk_pricing.submitted",
      "engine.bulk_pricing.conflict_blocked",
      "engine.bulk_pricing.approved",
      "engine.bulk_pricing.rejected",
      "engine.bulk_pricing.deleted",
    ]) {
      assert.ok(
        sql.includes(`v_actor_email,\n      '${action}'`) ||
          sql.includes(`v_actor_email,\n    '${action}'`),
        `${filename} must pass v_actor_email to internal_write_audit_log for ${action}`,
      );
    }
  }
});

test("CMS navigation wires Bulk Price Editor under Price & Booking Engine without duplicates", () => {
  const nav = fs.readFileSync(
    path.join(ROOT, "src/components/cms/CmsDashboardShell.tsx"),
    "utf8",
  );
  const matches = nav.match(/\/cmsadmin\/dashboard\/pricing-booking\/bulk-price-editor/g) ?? [];
  // Referenced once in getHeaderTitle and once in PRICE_BOOKING_ENGINE_UPCOMING_SUBMENU (no duplicate menu item)
  assert.equal(matches.length, 2);
});

test("buildBulkPriceMatrixModel generates dynamic columns across heterogeneous tour pricing structures without inventing prices", () => {
  const services: BulkEditableServiceRow[] = [
    {
      serviceType: "tour",
      serviceId: "tour-a",
      tourId: "tour-a",
      title: "Half Day Classic Dubai",
      slug: "dxb-hd-mix",
      serviceCode: "DXB-HD-MIX",
      tourUpdatedAt: "2026-12-01T10:00:00Z",
      destinationId: "dest-1",
      destinationName: "Dubai",
      pricingConfigId: "cfg-a",
      pricingConfigVersion: 1,
      pricingRuleId: "rule-a",
      pricingRuleName: "Standard Tiered",
      currencyCode: "USD",
      useGlobalDefaults: true,
      levelCount: 3,
      levels: [
        { paxIndex: 1, adultPriceMinor: 25000, childPriceMinor: 15000, updatedAt: null },
        { paxIndex: 2, adultPriceMinor: 12700, childPriceMinor: 7700, updatedAt: null },
        { paxIndex: 3, adultPriceMinor: 9100, childPriceMinor: 5500, updatedAt: null },
      ],
    },
    {
      serviceType: "tour",
      serviceId: "tour-b",
      tourId: "tour-b",
      title: "Full Day Modern Dubai",
      slug: "dxb-fd-mod",
      serviceCode: "DXB-FD-MOD",
      tourUpdatedAt: "2026-12-01T10:00:00Z",
      destinationId: "dest-1",
      destinationName: "Dubai",
      pricingConfigId: "cfg-b",
      pricingConfigVersion: 2,
      pricingRuleId: "rule-b",
      pricingRuleName: "Group & Coach",
      currencyCode: "USD",
      useGlobalDefaults: false,
      levelCount: 4,
      levels: [
        { paxIndex: 1, adultPriceMinor: 49400, childPriceMinor: 30000, updatedAt: null },
        { paxIndex: 5, adultPriceMinor: 11800, childPriceMinor: 7200, updatedAt: null },
        { paxIndex: 10, adultPriceMinor: 7300, childPriceMinor: 4500, updatedAt: null },
      ],
    },
    {
      serviceType: "tour",
      serviceId: "tour-c",
      tourId: "tour-c",
      title: "Unconfigured Tour",
      slug: "dxb-empty",
      serviceCode: null,
      tourUpdatedAt: null,
      destinationId: null,
      destinationName: "Unassigned",
      pricingConfigId: "cfg-c",
      pricingConfigVersion: 1,
      pricingRuleId: "rule-c",
      pricingRuleName: "Default",
      currencyCode: "USD",
      useGlobalDefaults: true,
      levelCount: 0,
      levels: [],
    },
  ];

  const model = buildBulkPriceMatrixModel(services);
  assert.deepEqual(
    model.columns.map((c) => c.paxIndex),
    [1, 2, 3, 4, 5, 10],
  );
  assert.equal(model.sections.length, 3);
  assert.equal(model.sections[0]?.configuredPaxCount, 3);
  assert.equal(model.sections[0]?.configuredPaxIndexes.has(5), false);
  assert.equal(model.sections[0]?.levelsByPax.get(5), undefined);
  assert.equal(model.sections[1]?.configuredPaxCount, 6);
  assert.equal(model.sections[1]?.levelsByPax.get(10)?.adultPriceMinor, 7300);
  assert.equal(model.sections[1]?.levelsByPax.get(2), undefined);
  assert.equal(model.sections[1]?.configuredPaxIndexes.has(2), true);
  assert.equal(model.sections[2]?.configuredPaxCount, 0);
});

test("buildBulkPriceMatrixModel exposes all 1..levelCount columns for empty, partially populated, and fully populated 45-pax tours without inventing prices", () => {
  const baseTour: Omit<BulkEditableServiceRow, "serviceId" | "tourId" | "title" | "pricingRuleId" | "levelCount" | "levels"> = {
    serviceType: "tour",
    slug: "sample-tour",
    serviceCode: "NGK-45",
    tourUpdatedAt: "2026-12-01T10:00:00Z",
    destinationId: "dest-1",
    destinationName: "Dubai",
    pricingConfigId: "cfg-1",
    pricingConfigVersion: 1,
    pricingRuleName: "Adult Indexed",
    currencyCode: "USD",
    useGlobalDefaults: true,
  };

  // Example A: New tour with 45 max pax and 0 saved prices
  const emptyTour: BulkEditableServiceRow = {
    ...baseTour,
    serviceId: "tour-empty-45",
    tourId: "tour-empty-45",
    title: "New 45-Pax Tour",
    pricingRuleId: "rule-empty-45",
    levelCount: 45,
    levels: [],
  };

  // Example B: Partially populated tour with 45 max pax and 5 saved prices
  const partialTour: BulkEditableServiceRow = {
    ...baseTour,
    serviceId: "tour-partial-45",
    tourId: "tour-partial-45",
    title: "Partial 45-Pax Tour",
    pricingRuleId: "rule-partial-45",
    levelCount: 45,
    levels: [
      { paxIndex: 1, adultPriceMinor: 20000, childPriceMinor: 12000, updatedAt: null },
      { paxIndex: 2, adultPriceMinor: 15000, childPriceMinor: 9000, updatedAt: null },
      { paxIndex: 5, adultPriceMinor: 10000, childPriceMinor: 6000, updatedAt: null },
      { paxIndex: 10, adultPriceMinor: 8000, childPriceMinor: 5000, updatedAt: null },
      { paxIndex: 45, adultPriceMinor: 5000, childPriceMinor: 3000, updatedAt: null },
    ],
  };

  // Example C: Fully populated tour with 45 max pax and 45 saved prices
  const fullTour: BulkEditableServiceRow = {
    ...baseTour,
    serviceId: "tour-full-45",
    tourId: "tour-full-45",
    title: "Full 45-Pax Tour",
    pricingRuleId: "rule-full-45",
    levelCount: 45,
    levels: Array.from({ length: 45 }, (_, i) => ({
      paxIndex: i + 1,
      adultPriceMinor: 25000 - i * 200,
      childPriceMinor: 15000 - i * 100,
      updatedAt: null,
    })),
  };

  // Different configured passenger limit (10 max pax)
  const smallTour: BulkEditableServiceRow = {
    ...baseTour,
    serviceId: "tour-small-10",
    tourId: "tour-small-10",
    title: "Small Group 10-Pax Tour",
    pricingRuleId: "rule-small-10",
    levelCount: 10,
    levels: [],
  };

  const model = buildBulkPriceMatrixModel([emptyTour, partialTour, fullTour, smallTour]);
  assert.equal(model.columns.length, 45);
  assert.equal(model.columns[0]?.paxIndex, 1);
  assert.equal(model.columns[44]?.paxIndex, 45);

  // Example A: all 45 slots configured, 0 saved prices invented
  assert.equal(model.sections[0]?.configuredPaxCount, 45);
  assert.equal(model.sections[0]?.levelsByPax.size, 0);
  assert.equal(model.sections[0]?.configuredPaxIndexes.has(45), true);

  // Example B: all 45 slots configured, exact 5 mapped, remaining 40 empty
  assert.equal(model.sections[1]?.configuredPaxCount, 45);
  assert.equal(model.sections[1]?.levelsByPax.size, 5);
  assert.equal(model.sections[1]?.levelsByPax.get(5)?.adultPriceMinor, 10000);
  assert.equal(model.sections[1]?.levelsByPax.get(45)?.childPriceMinor, 3000);
  assert.equal(model.sections[1]?.levelsByPax.get(3), undefined);

  // Example C: all 45 slots configured and populated
  assert.equal(model.sections[2]?.configuredPaxCount, 45);
  assert.equal(model.sections[2]?.levelsByPax.size, 45);

  // Different limit: only 1..10 configured, 11..45 unconfigured
  assert.equal(model.sections[3]?.configuredPaxCount, 10);
  assert.equal(model.sections[3]?.configuredPaxIndexes.has(10), true);
  assert.equal(model.sections[3]?.configuredPaxIndexes.has(11), false);
});

test("validateServiceCode trims whitespace, enforces format, and handles unset state", () => {
  const valid = validateServiceCode("  ABU-DHABI-GRAND-MOSQUE-DAY-TRIP  ");
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value, "ABU-DHABI-GRAND-MOSQUE-DAY-TRIP");
  }

  const unsetAllowed = validateServiceCode("   ");
  assert.equal(unsetAllowed.ok, true);
  if (unsetAllowed.ok) {
    assert.equal(unsetAllowed.value, null);
  }

  const unsetBlocked = validateServiceCode("  ", { allowUnset: false });
  assert.equal(unsetBlocked.ok, false);

  assert.equal(validateServiceCode("A").ok, false);
  assert.equal(validateServiceCode("BAD CODE WITH SPACES").ok, false);
  assert.equal(validateServiceCode("-starts-with-hyphen").ok, false);
  assert.equal(validateServiceCode("DXB_01/V2.0").ok, true);

  assert.equal(
    formatCompactRecordId("11111111-2222-4333-8444-555555555555"),
    "11111111",
  );
});

test("SQL schema & patch lock: unique case-insensitive service_code and audited inline update RPC", () => {
  for (const filename of ["database-ngk.sql", "database-ngk-patch.sql"]) {
    const sql = fs.readFileSync(path.join(ROOT, filename), "utf8");
    assert.ok(
      sql.includes("ADD COLUMN IF NOT EXISTS service_code text NULL"),
      `${filename} must add service_code column to public.tours`,
    );
    assert.ok(
      sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS tours_service_code_lower_uidx"),
      `${filename} must enforce case-insensitive unique service_code`,
    );
    assert.ok(
      sql.includes("CREATE OR REPLACE FUNCTION public.admin_update_tour_service_code"),
      `${filename} must define admin_update_tour_service_code RPC`,
    );
    assert.ok(
      sql.includes("REVOKE ALL ON FUNCTION public.admin_update_tour_service_code"),
      `${filename} must revoke PUBLIC execute on admin_update_tour_service_code`,
    );
    assert.ok(
      sql.includes("'cms.tour.service_code.update'"),
      `${filename} must write audit log on service_code update`,
    );
    assert.ok(
      sql.includes("'service_code_conflict'"),
      `${filename} must guard against concurrent overwrites`,
    );
  }
});
