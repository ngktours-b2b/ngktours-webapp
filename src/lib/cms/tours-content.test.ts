import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  normalizeTourEditorLanguages,
  validateTourCanPublish,
  validateTourSaveInput,
} from "@/lib/cms/tours-content-validation";
import {
  resolveTranslationString,
  setTranslationField,
} from "@/lib/i18n/translations";

const REPO_ROOT = process.cwd();
const FULL_SCHEMA_PATH = path.join(REPO_ROOT, "database-ngk.sql");
const PATCH_SCHEMA_PATH = path.join(REPO_ROOT, "database-ngk-patch.sql");

const DEST_PRIMARY = "00000000-0000-4000-8000-000000000010";
const DEST_EXTRA_1 = "00000000-0000-4000-8000-000000000011";
const DEST_EXTRA_2 = "00000000-0000-4000-8000-000000000012";
const CAT_ID = "00000000-0000-4000-8000-000000000020";
const TYPE_ID = "00000000-0000-4000-8000-000000000030";
const ASSET_1 = "00000000-0000-4000-8000-000000000041";
const ASSET_2 = "00000000-0000-4000-8000-000000000042";

test("normalizeTourEditorLanguages keeps English canonical first and Spanish first additional", () => {
  const normalized = normalizeTourEditorLanguages([
    {
      code: "fr",
      name: "French",
      nativeName: "Français",
      direction: "ltr",
      isDefault: false,
      sortOrder: 30,
    },
    {
      code: "en",
      name: "English",
      nativeName: "English",
      direction: "ltr",
      isDefault: true,
      sortOrder: 10,
    },
  ]);

  assert.equal(normalized[0]?.code, "en");
  assert.equal(normalized[1]?.code, "es");
  assert.equal(normalized[2]?.code, "fr");
});

test("translation merge preserves sibling locales and falls back to English when Spanish is missing", () => {
  const existing = {
    fr: { title: "Safari dans le désert" },
  };
  const merged = setTranslationField(existing, "es", "title", "Safari por el desierto");

  // Sibling locale untouched
  assert.equal(merged.fr?.title, "Safari dans le désert");
  assert.equal(merged.es?.title, "Safari por el desierto");

  const english = {
    title: "Dubai Desert Safari",
    short_description: "Evening dune bashing and BBQ dinner.",
  };

  // Spanish title resolves to Spanish; missing Spanish short_description falls back to English
  assert.equal(
    resolveTranslationString({
      english,
      translations: merged,
      locale: "es",
      field: "title",
    }),
    "Safari por el desierto",
  );
  assert.equal(
    resolveTranslationString({
      english,
      translations: merged,
      locale: "es",
      field: "short_description",
    }),
    "Evening dune bashing and BBQ dinner.",
  );
});

test("validateTourSaveInput enforces primary destination consistency, itinerary ordering, media primary, and translation rules", () => {
  const result = validateTourSaveInput({
    title: "Dubai Desert Safari",
    shortDescription: "Thrilling 4x4 dune bashing with sunset dinner.",
    destinationId: DEST_PRIMARY,
    // Deliberately include primary + duplicate in additionalDestinationIds
    additionalDestinationIds: [DEST_PRIMARY, DEST_EXTRA_1, DEST_EXTRA_1, DEST_EXTRA_2],
    categoryId: CAT_ID,
    tourTypeId: TYPE_ID,
    durationValue: "6",
    durationUnit: "hours",
    highlights: ["Dune bashing", "  ", "Camel ride"],
    translations: {
      es: {
        title: "Safari por el desierto de Dubái",
        highlights: ["Dunas en 4x4", "Paseo en camello"],
      },
    },
    itineraryDays: [
      {
        title: "Pickup & Dune Bashing",
        description: "Afternoon pickup from hotel.",
        activities: ["4x4 transfer", "Sunset stop"],
        translations: { es: { title: "Recogida y dunas" } },
      },
      {
        title: "Camp & BBQ Dinner",
        description: "Traditional dinner under the stars.",
        activities: ["BBQ dinner"],
        translations: {},
      },
    ],
    media: [
      { mediaAssetId: ASSET_1, isPrimary: false, altText: "Sunset dunes" },
      { mediaAssetId: ASSET_2, isPrimary: true, altText: "Desert camp", translations: { es: { alt_text: "Campamento" } } },
      { mediaAssetId: ASSET_1, isPrimary: true, altText: "Duplicate ignored" },
    ],
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.slug, "dubai-desert-safari");
    // Primary destination excluded from additional_destination_ids & deduplicated
    assert.deepEqual(result.data.additional_destination_ids, [DEST_EXTRA_1, DEST_EXTRA_2]);
    // Highlights trimmed and blank entries stripped
    assert.deepEqual(result.data.highlights, ["Dune bashing", "Camel ride"]);
    // Sequential day numbers 1..N
    assert.deepEqual(
      result.data.itinerary_days.map((d) => d.day_number),
      [1, 2],
    );
    // Deduplicated media with exactly one primary
    assert.equal(result.data.media.length, 2);
    assert.equal(result.data.media.filter((m) => m.is_primary).length, 1);
    assert.equal(result.data.media[1].is_primary, true);
  }

  // Rejects translations.en
  const badEn = validateTourSaveInput({
    title: "Valid Title",
    translations: { en: { title: "Should fail" } },
  });
  assert.equal(badEn.ok, false);
});

test("validateTourCanPublish allows English-only tour and blocks missing essential English fields", () => {
  // English-only (no Spanish) is sufficient to publish
  const ready = validateTourCanPublish({
    title: "Dubai City Tour",
    slug: "dubai-city-tour",
    shortDescription: "Half-day guided tour across historic and modern Dubai.",
    destinationId: DEST_PRIMARY,
    categoryId: CAT_ID,
    tourTypeId: TYPE_ID,
  });
  assert.equal(ready.ok, true);

  // Missing primary destination blocks publishing
  const missingDest = validateTourCanPublish({
    title: "Dubai City Tour",
    slug: "dubai-city-tour",
    shortDescription: "Half-day guided tour across historic and modern Dubai.",
    destinationId: null,
    categoryId: CAT_ID,
    tourTypeId: TYPE_ID,
  });
  assert.equal(missingDest.ok, false);

  // Too-short description blocks publishing
  const shortDesc = validateTourCanPublish({
    title: "Dubai City Tour",
    slug: "dubai-city-tour",
    shortDescription: "Short",
    destinationId: DEST_PRIMARY,
    categoryId: CAT_ID,
    tourTypeId: TYPE_ID,
  });
  assert.equal(shortDesc.ok, false);
});

test("Phase 3 Tour Content Editor SQL section in database-ngk.sql enforces security", () => {
  const fullSql = fs.readFileSync(FULL_SCHEMA_PATH, "utf8");

  const marker = "-- Phase 3 — Tour Content Editor";
  const fullIdx = fullSql.indexOf(marker);
  assert.ok(fullIdx >= 0, "database-ngk.sql should contain Phase 3 section");

  const patchSlice = fullSql.slice(fullIdx).replace(/\r\n/g, "\n").trim();

  // Required new tables + SELECT-only client grants + RLS
  for (const table of ["public.tour_itinerary_days", "public.tour_media"]) {
    assert.match(patchSlice, new RegExp(`CREATE TABLE IF NOT EXISTS ${table.replace(".", "\\.")}`));
    assert.match(patchSlice, new RegExp(`REVOKE ALL ON ${table.replace(".", "\\.")} FROM PUBLIC, anon, authenticated;`));
    assert.match(patchSlice, new RegExp(`GRANT SELECT ON ${table.replace(".", "\\.")} TO anon, authenticated;`));
    assert.match(patchSlice, new RegExp(`ALTER TABLE ${table.replace(".", "\\.")} ENABLE ROW LEVEL SECURITY;`));
  }

  // Single-primary constraints
  assert.ok(patchSlice.includes("tour_destinations_one_primary_idx"));
  assert.ok(patchSlice.includes("tour_media_one_primary_idx"));

  // Required RPCs with authenticated-only EXECUTE
  for (const rpc of [
    "admin_list_cms_tours",
    "admin_get_cms_tour",
    "admin_save_cms_tour",
    "admin_set_cms_tour_status",
  ]) {
    assert.match(patchSlice, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`));
    assert.match(patchSlice, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${rpc}\\([^)]*\\) TO authenticated;`));
  }

  // Must not introduce cms.tours.manage or pricing/booking columns
  assert.equal(patchSlice.includes("cms.tours.manage"), false);
  const alterToursMatch = patchSlice.match(/ALTER TABLE public\.tours([\s\S]*?);/);
  assert.ok(alterToursMatch, "ALTER TABLE public.tours should exist in Phase 3");
  for (const forbidden of ["price", "net_cost", "supplier_cost", "availability", "inventory", "booking"]) {
    assert.equal(alterToursMatch[1].toLowerCase().includes(forbidden), false);
  }
});
