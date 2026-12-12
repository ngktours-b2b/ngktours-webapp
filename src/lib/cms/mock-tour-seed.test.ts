import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildMockTourSeedPlan,
  buildMockTourVariations,
  MOCK_TOURS_TO_SEED,
  MOCK_VARIATIONS_TO_SEED_COUNT,
  resolveMockTourSlugOrSkip,
  type MockTourSeedLookups,
} from "@/lib/cms/mock-tour-seed";
import { validateTourSaveInput } from "@/lib/cms/tours-content-validation";

const EMPTY_LOOKUPS: MockTourSeedLookups = {
  destinations: [],
  categories: [],
  tourTypes: [],
  features: [],
  cancellationPolicies: [],
  mediaAssets: [],
};

const SAMPLE_LOOKUPS: MockTourSeedLookups = {
  destinations: [
    { id: "11111111-1111-4111-8111-111111111111", slug: "dubai", name: "Dubai" },
  ],
  categories: [
    { id: "22222222-2222-4222-8222-222222222222", slug: "cruise", name: "Cruise" },
  ],
  tourTypes: [
    { id: "33333333-3333-4333-8333-333333333333", slug: "day-trip", name: "Day Trip" },
  ],
  features: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      slug: "transportation",
      name: "Transportation",
      kind: "inclusion",
    },
    {
      id: "55555555-5555-4555-8555-555555555555",
      slug: "gratuities",
      name: "Gratuities",
      kind: "exclusion",
    },
  ],
  cancellationPolicies: [],
  mediaAssets: [
    {
      id: "66666666-6666-4666-8666-666666666666",
      objectKey: "cms/tours/dubai/tours-047-e157ff80a2.jpg",
      filename: "tours-047-e157ff80a2.jpg",
    },
  ],
};

test("MOCK_TOURS_TO_SEED includes only actual tours (13) and excludes all packages", () => {
  assert.equal(MOCK_TOURS_TO_SEED.length, 13);
  for (const tour of MOCK_TOURS_TO_SEED) {
    assert.equal(tour.kind, "tour");
  }
});

test("every mock tour maps into a valid CMS tour save payload with English canonical content and no fabricated translations", () => {
  for (const tour of MOCK_TOURS_TO_SEED) {
    const plan = buildMockTourSeedPlan(tour, tour.slug, false, EMPTY_LOOKUPS);
    const validated = validateTourSaveInput(plan.payload);
    assert.equal(
      validated.ok,
      true,
      `Expected valid payload for ${tour.slug}: ${validated.ok ? "" : validated.error}`,
    );
    if (validated.ok) {
      assert.equal(validated.data.id, null);
      assert.equal(validated.data.title, tour.title);
      assert.deepEqual(validated.data.translations, {});
      assert.deepEqual(validated.data.media, []);
      assert.equal(validated.data.itinerary_days.length, tour.itinerary.length);
    }
  }
});

test("buildMockTourSeedPlan maps valid master data and only links matching ready R2 assets", () => {
  const dubaiCruise = MOCK_TOURS_TO_SEED.find(
    (t) => t.slug === "luxury-dubai-marina-cruise",
  );
  assert.ok(dubaiCruise);

  const plan = buildMockTourSeedPlan(
    dubaiCruise,
    dubaiCruise.slug,
    false,
    SAMPLE_LOOKUPS,
  );
  assert.equal(plan.stats.destinationMapped, true);
  assert.equal(plan.stats.categoryMapped, true);
  assert.equal(plan.stats.tourTypeMapped, true);
  assert.equal(plan.stats.featuresMapped, 2);
  assert.equal(plan.stats.imagesLinked, 1);
  assert.equal(plan.payload.media?.[0]?.mediaAssetId, "66666666-6666-4666-8666-666666666666");
  assert.equal(plan.payload.media?.[0]?.isPrimary, true);
});

test("resolveMockTourSlugOrSkip is idempotent and resolves genuine slug conflicts safely", () => {
  const tour = MOCK_TOURS_TO_SEED[0];

  // Fresh import keeps original slug
  const fresh = resolveMockTourSlugOrSkip(tour, [], new Set());
  assert.deepEqual(fresh, { action: "import", slug: tour.slug, slugAdjusted: false });

  // Re-run with matching slug + title skips without duplicating
  const duplicate = resolveMockTourSlugOrSkip(
    tour,
    [{ id: "abc", slug: tour.slug, title: tour.title }],
    new Set(),
  );
  assert.equal(duplicate.action, "skip");

  // Genuine conflict (same slug, unrelated title) allocates suffixed slug
  const conflict = resolveMockTourSlugOrSkip(
    tour,
    [{ id: "abc", slug: tour.slug, title: "Different Existing Tour" }],
    new Set(),
  );
  assert.deepEqual(conflict, {
    action: "import",
    slug: `${tour.slug}-imported`,
    slugAdjusted: true,
  });

  // Re-run after conflict-suffixed import skips cleanly
  const afterConflict = resolveMockTourSlugOrSkip(
    tour,
    [
      { id: "abc", slug: tour.slug, title: "Different Existing Tour" },
      { id: "def", slug: `${tour.slug}-imported`, title: tour.title },
    ],
    new Set(),
  );
  assert.equal(afterConflict.action, "skip");
});

test("importMockToursAsDraftsAction stays gated, audited via admin_save_cms_tour, and never auto-publishes", () => {
  const actionsPath = path.join(
    process.cwd(),
    "src/app/cmsadmin/dashboard/content/tours/actions.ts",
  );
  const src = fs.readFileSync(actionsPath, "utf8");
  assert.match(src, /export async function importMockToursAsDraftsAction/);
  assert.match(src, /const gate = await requireTourContentManager\(\)/);
  assert.match(src, /rpc\("admin_save_cms_tour"/);
  assert.doesNotMatch(src, /createSupabaseAdminClient/);
  // Never overwrites existing CMS variations when count > 0
  assert.match(src, /if \(existingVarCount > 0\)/);
  assert.match(src, /variationsAlreadyExisting/);
});

test("buildMockTourVariations matches all 8 featured tours (tc-1..tc-8), preserves order & default, omits prices/discounts/translations", () => {
  const matchedTours = MOCK_TOURS_TO_SEED.filter(
    (tour) => buildMockTourVariations(tour, []).length > 0,
  );
  assert.equal(matchedTours.length, 8);
  assert.ok(MOCK_VARIATIONS_TO_SEED_COUNT >= 16);

  const tc1 = MOCK_TOURS_TO_SEED.find((t) => t.aliases?.includes("tc-1"));
  assert.ok(tc1);
  const tc1Vars = buildMockTourVariations(tc1, SAMPLE_LOOKUPS.mediaAssets);
  assert.equal(tc1Vars.length, 3);
  assert.deepEqual(
    tc1Vars.map((v) => v.name),
    ["Standard", "VIP Pass", "Private Yacht"],
  );
  assert.equal(tc1Vars[0]?.isDefault, true);
  assert.equal(tc1Vars[1]?.isDefault, false);
  assert.equal(tc1Vars[2]?.isDefault, false);
  assert.equal(tc1Vars[0]?.mediaAssetId, "66666666-6666-4666-8666-666666666666");
  assert.equal(tc1Vars[1]?.mediaAssetId, null);
  for (const v of tc1Vars) {
    assert.deepEqual(v.translations, {});
    assert.equal("price" in v, false);
    assert.equal("discount" in v, false);
    assert.equal("currency" in v, false);
  }
});
