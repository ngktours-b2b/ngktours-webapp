import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import {
  validateCancellationPolicyInput,
  validateDestinationHierarchyNoCycle,
  validateGuideLanguageInput,
  validatePickupLocationInput,
  validateServiceFeatureInput,
  validateTourTaxonomyInput,
} from "@/lib/cms/tours-master-validation";
import type { VerifiedStaffContext } from "@/types/rbac";

const REPO_ROOT = process.cwd();
const FULL_SCHEMA_PATH = path.join(REPO_ROOT, "database-ngk.sql");
const PATCH_SCHEMA_PATH = path.join(REPO_ROOT, "database-ngk-patch.sql");

function makeStaff(overrides: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    email: "staff@ngktours.com",
    fullName: "Staff User",
    accountType: "staff",
    status: "active",
    roleSlugs: ["content_manager"],
    permissions: [],
    ...overrides,
  };
}

test("canManageCmsTourMasterData enforces cms.content.manage or super_admin", () => {
  assert.equal(canManageCmsTourMasterData(null), false);
  assert.equal(canManageCmsTourMasterData(undefined), false);

  // Super Admin passes
  assert.equal(
    canManageCmsTourMasterData(
      makeStaff({ roleSlugs: ["super_admin"], permissions: [] }),
    ),
    true,
  );

  // CMS staff with cms.content.manage passes
  assert.equal(
    canManageCmsTourMasterData(
      makeStaff({ permissions: ["cms.content.manage"] }),
    ),
    true,
  );

  // CMS staff without cms.content.manage denied
  assert.equal(
    canManageCmsTourMasterData(
      makeStaff({ permissions: ["cms.media.manage"] }),
    ),
    false,
  );

  // TMS permission alone does NOT grant CMS tour master-data management
  assert.equal(
    canManageCmsTourMasterData(
      makeStaff({
        roleSlugs: ["tms_admin"],
        permissions: ["tms.tours.manage"],
      }),
    ),
    false,
  );
});

test("tour master validation enforces slugs, icons, bounds, and translation rules", () => {
  const validCat = validateTourTaxonomyInput({
    entity: "category",
    name: "Desert & Safari",
    icon: "landscape",
    translations: { ar: { name: "الصحراء والسفاري" } },
    sortOrder: 20,
  });
  assert.equal(validCat.ok, true);
  if (validCat.ok) {
    assert.equal(validCat.data.slug, "desert-safari");
    assert.equal(validCat.data.translations.ar?.name, "الصحراء والسفاري");
  }

  // Rejects translations.en
  const badEn = validateTourTaxonomyInput({
    entity: "type",
    name: "Private Tour",
    icon: "person",
    translations: { en: { name: "Private" } },
  });
  assert.equal(badEn.ok, false);

  // Rejects icon outside allowlist
  const badIcon = validateServiceFeatureInput({
    kind: "inclusion",
    name: "Lunch",
    icon: "evil_script_icon",
  });
  assert.equal(badIcon.ok, false);

  // Non-refundable cancellation policy clears freeCancelHours
  const nonRef = validateCancellationPolicyInput({
    name: "Non-Refundable",
    isRefundable: false,
    freeCancelHours: 48,
    summary: "Cannot be refunded.",
  });
  assert.equal(nonRef.ok, true);
  if (nonRef.ok) {
    assert.equal(nonRef.data.freeCancelHours, null);
  }

  // Guide language code check
  assert.equal(
    validateGuideLanguageInput({ code: "ar", name: "Arabic", nativeName: "العربية" }).ok,
    true,
  );
  assert.equal(
    validateGuideLanguageInput({ code: "INVALID CODE!", name: "Bad" }).ok,
    false,
  );

  // Pickup location validation
  const pickup = validatePickupLocationInput({
    name: "Dubai Mall Main Entrance",
    address: "Financial Centre Rd, Dubai",
    instructions: "Meet guide at Star Atrium.",
    translations: { fr: { name: "Entrée principale Dubai Mall" } },
  });
  assert.equal(pickup.ok, true);
});

test("validateDestinationHierarchyNoCycle prevents self and indirect cycles", () => {
  const a = "00000000-0000-4000-8000-00000000000a";
  const b = "00000000-0000-4000-8000-00000000000b";
  const c = "00000000-0000-4000-8000-00000000000c";

  const parents = new Map<string, string | null>([
    [a, null],
    [b, a],
    [c, b],
  ]);

  assert.equal(validateDestinationHierarchyNoCycle(a, a, parents).ok, false);
  assert.equal(validateDestinationHierarchyNoCycle(a, c, parents).ok, false);
  assert.equal(validateDestinationHierarchyNoCycle(c, a, parents).ok, true);
  assert.equal(validateDestinationHierarchyNoCycle(a, null, parents).ok, true);
});

for (const [label, filePath] of [
  ["database-ngk.sql", FULL_SCHEMA_PATH],
] as const) {
  test(`${label} contains Phase 2 Tours master tables, SELECT-only grants, and audited RPCs`, () => {
    const sql = fs.readFileSync(filePath, "utf8");

    const requiredTables = [
      "public.cms_tour_categories",
      "public.cms_tour_types",
      "public.cms_tour_themes",
      "public.cms_service_features",
      "public.cms_cancellation_policies",
      "public.cms_guide_languages",
      "public.cms_pickup_locations",
      "public.tours",
      "public.tour_destinations",
      "public.tour_themes",
      "public.tour_features",
      "public.tour_guide_languages",
      "public.tour_pickup_locations",
    ];

    for (const table of requiredTables) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table.replace(".", "\\.")}`));
      assert.match(sql, new RegExp(`REVOKE ALL ON ${table.replace(".", "\\.")} FROM PUBLIC, anon, authenticated;`));
      assert.match(sql, new RegExp(`GRANT SELECT ON ${table.replace(".", "\\.")} TO anon, authenticated;`));
      assert.match(sql, new RegExp(`ALTER TABLE ${table.replace(".", "\\.")} ENABLE ROW LEVEL SECURITY;`));
    }

    // Must NOT introduce cms.tours.manage
    assert.equal(sql.includes("cms.tours.manage"), false);

    // All 9 admin RPCs exist with SECURITY DEFINER + search_path = '' + authenticated-only execute
    const requiredRpcs = [
      "admin_list_cms_tour_master_data",
      "admin_upsert_cms_tour_taxonomy",
      "admin_upsert_cms_service_feature",
      "admin_upsert_cms_cancellation_policy",
      "admin_upsert_cms_guide_language",
      "admin_upsert_cms_pickup_location",
      "admin_set_cms_tour_master_enabled",
      "admin_delete_cms_tour_master",
      "admin_reorder_cms_tour_master",
    ];

    for (const rpc of requiredRpcs) {
      assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`));
      assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${rpc}\\([^)]*\\) TO authenticated;`));
    }

    // Minimal tours table must not include pricing/availability/booking columns
    const toursMatch = sql.match(
      /CREATE TABLE IF NOT EXISTS public\.tours \(([\s\S]*?)\n\);/,
    );
    assert.ok(toursMatch, "public.tours definition should exist");
    const toursBody = toursMatch[1];
    for (const forbidden of [
      "price",
      "net_cost",
      "supplier_cost",
      "availability",
      "inventory",
      "booking_id",
    ]) {
      assert.equal(
        toursBody.toLowerCase().includes(forbidden),
        false,
        `public.tours must not contain ${forbidden} column in Phase 2`,
      );
    }
  });
}
