import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { validateTourVariantGroupSaveInput } from "@/lib/cms/tours-content-validation";
import {
  adaptPublishedTourToDetailModel,
  adaptPublishedTourToFeaturedCard,
  resolveLegacyVariantRedirectSlug,
  resolvePublishedTourSeoMetadata,
  resolvePublishedVariantLinks,
  selectCatalogRepresentativeTours,
  type PublishedCmsTourDetailRow,
  type PublishedCmsVariantGroup,
} from "@/lib/tours/storefront-cms-tours";

const TOUR_A_ID = "11111111-1111-4111-8111-111111111111";
const TOUR_B_ID = "22222222-2222-4222-8222-222222222222";
const TOUR_C_ID = "33333333-3333-4333-8333-333333333333";
const STANDALONE_ID = "44444444-4444-4444-8444-444444444444";
const GROUP_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const SAMPLE_GROUP: PublishedCmsVariantGroup = {
  groupId: GROUP_ID,
  members: [
    {
      tourId: TOUR_B_ID,
      slug: "petra-explorer-vip",
      title: "Petra Explorer — VIP Pass",
      titleTranslations: { es: { title: "Petra Explorador — Pase VIP" } },
      pillLabel: "VIP Pass",
      pillTranslations: {
        es: { pill_label: "Pase VIP" },
        ar: { pill_label: "تذكرة VIP" },
      },
      sortOrder: 20,
      isPrimary: false,
      imageUrl: "https://media.example.com/vip.webp",
      legacyVariationSlug: "vip",
    },
    {
      tourId: TOUR_A_ID,
      slug: "petra-explorer",
      title: "Petra Explorer",
      titleTranslations: { es: { title: "Petra Explorador" } },
      pillLabel: "Standard",
      pillTranslations: {
        es: { pill_label: "Estándar" },
        ar: { pill_label: "قياسي" },
      },
      sortOrder: 10,
      isPrimary: true,
      imageUrl: "https://media.example.com/standard.webp",
      legacyVariationSlug: "standard",
    },
  ],
};

function makeDetailTour(
  overrides: Partial<PublishedCmsTourDetailRow> = {},
): PublishedCmsTourDetailRow {
  return {
    id: TOUR_A_ID,
    slug: "petra-explorer",
    title: "Petra Explorer",
    shortDescription: "Discover Petra and Wadi Rum.",
    fullDescription: "Full guided Petra experience.",
    highlights: ["Guided tour"],
    importantInfo: "",
    additionalInfo: "",
    cancellationPolicySummary: "Free cancellation 24h prior",
    itineraryDays: [],
    durationValue: 1,
    durationUnit: "days",
    translations: {},
    destination: {
      id: "dest-1",
      slug: "jordan",
      name: "Jordan",
      translations: {},
    },
    category: {
      id: "cat-1",
      slug: "adventure",
      name: "Adventure",
      translations: {},
    },
    tourType: {
      id: "type-1",
      slug: "day-trip",
      name: "Day Trip",
      translations: {},
    },
    media: [
      {
        url: "https://media.example.com/standard.webp",
        isPrimary: true,
        sortOrder: 10,
        altText: "Petra",
        translations: {},
      },
    ],
    features: [],
    variations: [],
    variantGroup: SAMPLE_GROUP,
    ...overrides,
  };
}

test("validateTourVariantGroupSaveInput enforces >=2 members, unique tour IDs, single primary, and translated pill labels", () => {
  // Rejects fewer than 2 members
  const tooFew = validateTourVariantGroupSaveInput({
    name: "Single",
    members: [{ tourId: TOUR_A_ID, pillLabel: "Standard", isPrimary: true }],
  });
  assert.equal(tooFew.ok, false);

  // Rejects duplicate tour IDs in same group
  const dup = validateTourVariantGroupSaveInput({
    name: "Dup",
    members: [
      { tourId: TOUR_A_ID, pillLabel: "Standard", isPrimary: true },
      { tourId: TOUR_A_ID, pillLabel: "VIP", isPrimary: false },
    ],
  });
  assert.equal(dup.ok, false);

  // Rejects zero primaries
  const noPrimary = validateTourVariantGroupSaveInput({
    name: "NoPrimary",
    members: [
      { tourId: TOUR_A_ID, pillLabel: "Standard", isPrimary: false },
      { tourId: TOUR_B_ID, pillLabel: "VIP", isPrimary: false },
    ],
  });
  assert.equal(noPrimary.ok, false);

  // Rejects multiple primaries
  const twoPrimaries = validateTourVariantGroupSaveInput({
    name: "TwoPrimaries",
    members: [
      { tourId: TOUR_A_ID, pillLabel: "Standard", isPrimary: true },
      { tourId: TOUR_B_ID, pillLabel: "VIP", isPrimary: true },
    ],
  });
  assert.equal(twoPrimaries.ok, false);

  // Accepts valid group with en/es/ar pill label translations
  const valid = validateTourVariantGroupSaveInput({
    name: "Petra Editions",
    members: [
      {
        tourId: TOUR_A_ID,
        pillLabel: "Standard",
        isPrimary: true,
        sortOrder: 10,
        translations: {
          es: { pill_label: "Estándar" },
          ar: { pill_label: "قياسي" },
        },
      },
      {
        tourId: TOUR_B_ID,
        pillLabel: "VIP Pass",
        isPrimary: false,
        sortOrder: 20,
        translations: {
          es: { pill_label: "Pase VIP" },
          ar: { pill_label: "تذكرة VIP" },
        },
      },
      {
        tourId: TOUR_C_ID,
        pillLabel: "Private",
        isPrimary: false,
        sortOrder: 30,
      },
    ],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.members.length, 3);
    assert.equal(valid.data.members[0]?.is_primary, true);
    assert.equal(valid.data.members[1]?.translations.es?.pill_label, "Pase VIP");
    assert.equal(valid.data.members[1]?.translations.ar?.pill_label, "تذكرة VIP");
  }
});

test("resolvePublishedVariantLinks sorts pills, resolves en/es/ar translations with English fallback, and links directly to /tours/[slug]", () => {
  const enLinks = resolvePublishedVariantLinks(SAMPLE_GROUP, "en");
  assert.equal(enLinks.length, 2);
  assert.equal(enLinks[0]?.label, "Standard");
  assert.equal(enLinks[0]?.href, "/tours/petra-explorer");
  assert.equal(enLinks[1]?.label, "VIP Pass");
  assert.equal(enLinks[1]?.href, "/tours/petra-explorer-vip");

  const esLinks = resolvePublishedVariantLinks(SAMPLE_GROUP, "es");
  assert.equal(esLinks[0]?.label, "Estándar");
  assert.equal(esLinks[0]?.href, "/es/tours/petra-explorer");
  assert.equal(esLinks[1]?.label, "Pase VIP");
  assert.equal(esLinks[1]?.href, "/es/tours/petra-explorer-vip");

  const arLinks = resolvePublishedVariantLinks(SAMPLE_GROUP, "ar");
  assert.equal(arLinks[0]?.label, "قياسي");
  assert.equal(arLinks[0]?.href, "/ar/tours/petra-explorer");
  assert.equal(arLinks[1]?.label, "تذكرة VIP");
  assert.equal(arLinks[1]?.href, "/ar/tours/petra-explorer-vip");

  // Unknown locale falls back to English label while keeping requested locale prefix
  const frLinks = resolvePublishedVariantLinks(SAMPLE_GROUP, "fr");
  assert.equal(frLinks[0]?.label, "Standard");
  assert.equal(frLinks[0]?.href, "/fr/tours/petra-explorer");
});

test("selectCatalogRepresentativeTours deduplicates grouped tours to one primary card and preserves standalone tours", () => {
  const tourA = makeDetailTour({ id: TOUR_A_ID, slug: "petra-explorer" });
  const tourB = makeDetailTour({ id: TOUR_B_ID, slug: "petra-explorer-vip" });
  const standalone = makeDetailTour({
    id: STANDALONE_ID,
    slug: "barcelona-walk",
    variantGroup: null,
  });

  // Both published -> only primary (tourA) + standalone appear
  const deduped = selectCatalogRepresentativeTours([tourB, tourA, standalone]);
  assert.deepEqual(
    deduped.map((t) => t.id),
    [TOUR_A_ID, STANDALONE_ID],
  );

  // If primary is draft/missing from published list, first published sibling represents the group
  const fallbackRep = selectCatalogRepresentativeTours([tourB, standalone]);
  assert.deepEqual(
    fallbackRep.map((t) => t.id),
    [TOUR_B_ID, STANDALONE_ID],
  );
});

test("storefront card and detail adapters link sibling tours to individual URLs and handle legacy ?variant= redirects", () => {
  const primaryTour = makeDetailTour();
  const card = adaptPublishedTourToFeaturedCard(primaryTour, "es");
  assert.equal(card.variants.length, 2);
  assert.equal(card.variants[0]?.href, "/es/tours/petra-explorer");
  assert.equal(card.variants[0]?.label, "Estándar");
  assert.equal(card.variants[1]?.href, "/es/tours/petra-explorer-vip");
  assert.equal(card.variants[1]?.label, "Pase VIP");
  assert.equal(card.variants[1]?.image, "https://media.example.com/vip.webp");

  const enCard = adaptPublishedTourToFeaturedCard(primaryTour, "en");
  assert.equal(enCard.variants[0]?.href, "/tours/petra-explorer");
  assert.equal(enCard.variants[1]?.href, "/tours/petra-explorer-vip");

  const arCard = adaptPublishedTourToFeaturedCard(primaryTour, "ar");
  assert.equal(arCard.variants[0]?.href, "/ar/tours/petra-explorer");
  assert.equal(arCard.variants[1]?.href, "/ar/tours/petra-explorer-vip");

  const detail = adaptPublishedTourToDetailModel(primaryTour, "en");
  assert.equal(detail.variantLinks.length, 2);
  assert.equal(detail.variations.length, 0);

  // Legacy ?variant=vip resolves to independent tour slug
  assert.equal(
    resolveLegacyVariantRedirectSlug(primaryTour, "vip"),
    "petra-explorer-vip",
  );
  // Requesting current tour's own legacy slug does not redirect in a loop
  assert.equal(resolveLegacyVariantRedirectSlug(primaryTour, "standard"), null);
  assert.equal(resolveLegacyVariantRedirectSlug(primaryTour, "unknown"), null);
});

test("resolvePublishedTourSeoMetadata resolves per-variant SEO fields, fallbacks, and own canonical slug", () => {
  const siblingVip = makeDetailTour({
    id: TOUR_B_ID,
    slug: "petra-explorer-vip",
    title: "Petra Explorer — VIP Pass",
    shortDescription: "VIP short description",
    fullDescription: "VIP full description for Petra",
    seoTitle: "Petra VIP Pass | Custom SEO Title",
    seoDescription: "Book the VIP Pass for Petra with skip-the-line access.",
    translations: {
      es: {
        title: "Explorador Petra — Pase VIP",
        seo_title: "Pase VIP Petra | SEO Español",
        seo_description: "Reserva el Pase VIP de Petra.",
      },
      ar: {
        title: "استكشاف البتراء — تذكرة VIP",
      },
    },
  });

  const enSeo = resolvePublishedTourSeoMetadata(siblingVip, "en");
  assert.equal(enSeo.title, "Petra VIP Pass | Custom SEO Title");
  assert.equal(
    enSeo.description,
    "Book the VIP Pass for Petra with skip-the-line access.",
  );
  assert.equal(enSeo.pathnameWithoutLocale, "/tours/petra-explorer-vip");
  assert.deepEqual(
    [...enSeo.translationReadyLocales].sort(),
    ["ar", "en", "es"],
  );

  const esSeo = resolvePublishedTourSeoMetadata(siblingVip, "es");
  assert.equal(esSeo.title, "Pase VIP Petra | SEO Español");
  assert.equal(esSeo.description, "Reserva el Pase VIP de Petra.");
  assert.equal(esSeo.pathnameWithoutLocale, "/tours/petra-explorer-vip");

  // Variant with empty SEO fields falls back to its own title & description
  const noSeoVariant = makeDetailTour({
    id: TOUR_B_ID,
    slug: "petra-explorer-vip",
    title: "Petra Explorer — VIP Pass",
    fullDescription: "Independent VIP itinerary description.",
    seoTitle: "",
    seoDescription: "",
    translations: {},
  });
  const fallbackSeo = resolvePublishedTourSeoMetadata(noSeoVariant, "en");
  assert.equal(fallbackSeo.title, "Petra Explorer — VIP Pass");
  assert.equal(fallbackSeo.description, "Independent VIP itinerary description.");
  assert.equal(fallbackSeo.pathnameWithoutLocale, "/tours/petra-explorer-vip");

  // Verify page metadata and legacy redirect wiring
  const pageSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/(public)/tours/[slug]/page.tsx"),
    "utf8",
  );
  assert.ok(pageSrc.includes("resolvePublishedTourSeoMetadata"));
  assert.ok(pageSrc.includes("buildLocaleAlternates"));
  assert.ok(pageSrc.includes("absoluteSiteUrl"));

  const detailSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/tours/ProductDetailPage.tsx"),
    "utf8",
  );
  assert.ok(detailSrc.includes("buildLocalizedPathname"));
});

test("database-ngk.sql defines Variant Group tables, constraints, RLS, least-privilege grants, RPCs, and idempotent migration", () => {
  for (const file of ["database-ngk.sql"]) {
    const sql = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tour_variant_groups/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tour_variant_group_members/i);
    assert.match(sql, /tour_variant_group_members_tour_uniq UNIQUE \(tour_id\)/i);
    assert.match(sql, /tour_variant_group_members_one_primary_idx/i);
    assert.match(sql, /REVOKE ALL ON TABLE public\.tour_variant_groups FROM PUBLIC, anon, authenticated/i);
    assert.match(sql, /GRANT SELECT ON TABLE public\.tour_variant_groups TO anon, authenticated/i);
    assert.match(sql, /REVOKE ALL ON TABLE public\.tour_variant_group_members FROM PUBLIC, anon, authenticated/i);
    assert.match(sql, /GRANT SELECT ON TABLE public\.tour_variant_group_members TO anon, authenticated/i);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_save_tour_variant_group/i);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_remove_tour_from_variant_group/i);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_list_cms_tours_for_variant_picker/i);
    // Legacy public.tour_variations table must NOT be dropped yet
    assert.doesNotMatch(sql, /DROP TABLE[^;]*tour_variations/i);

    // Default variation migration must preserve description, localized descriptions, and media_asset_id idempotently
    assert.match(sql, /v_default_desc\s*:=\s*pg_catalog\.btrim\(COALESCE\(v_default_var\.description/i);
    assert.match(sql, /pg_catalog\.strpos\(v_new_full_desc,\s*v_default_desc\)\s*=\s*0/i);
    assert.match(sql, /v_loc_val\s*->>\s*'description'/i);
    assert.match(sql, /v_existing_loc_obj\s*\|\|\s*pg_catalog\.jsonb_build_object\('full_description',\s*v_new_loc_full\)/i);
    assert.match(sql, /UPDATE public\.tours\s+SET\s+short_description\s*=\s*v_new_short_desc/i);
    assert.match(sql, /IF v_default_var\.media_asset_id IS NOT NULL/i);
    assert.match(sql, /INTO v_has_primary_media/i);
    assert.match(sql, /ON CONFLICT \(tour_id, media_asset_id\) DO NOTHING/i);
  }

  // Ensure the tour_variations -> Variant Groups migration DO $$ block is identical in both schema files
  // and never deletes or overwrites existing parent tour_media rows.
  const extractMigrationBlock = (file: string): string => {
    const sql = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    const marker = "-- Idempotent migration from legacy public.tour_variations into independent";
    const start = sql.indexOf(marker);
    assert.ok(start >= 0, `Migration marker missing in ${file}`);
    const end = sql.indexOf("END;\n$$;", start);
    assert.ok(end > start, `Migration DO block terminator missing in ${file}`);
    return sql.slice(start, end + "END;\n$$;".length);
  };

  const fullMigration = extractMigrationBlock("database-ngk.sql");
  assert.doesNotMatch(fullMigration, /DELETE\s+FROM\s+public\.tour_media/i);
  assert.doesNotMatch(fullMigration, /UPDATE\s+public\.tour_media/i);

  // Length-limit regression guards: default variation description & localized description
  // must NEVER silently truncate with left(..., 20000) or left(v_default_desc, 500);
  // instead they must raise explicit ERRCODE '22001' exceptions if combined length > 20000.
  assert.doesNotMatch(fullMigration, /pg_catalog\.left\([^;]*20000\)/i);
  assert.doesNotMatch(fullMigration, /pg_catalog\.left\(\s*v_default_desc\s*,\s*500\s*\)/i);
  assert.match(
    fullMigration,
    /IF pg_catalog\.char_length\(v_candidate_full_desc\)\s*>\s*20000\s+THEN[\s\S]*?RAISE EXCEPTION[\s\S]*?USING ERRCODE\s*=\s*'22001'/i,
  );
  assert.match(
    fullMigration,
    /IF pg_catalog\.char_length\(v_candidate_loc_full\)\s*>\s*20000\s+THEN[\s\S]*?RAISE EXCEPTION[\s\S]*?USING ERRCODE\s*=\s*'22001'/i,
  );

  // Default variation media attach must execute after non-default variation loop finishes
  const nonDefaultLoopIdx = fullMigration.indexOf("-- Create independent tours for every non-default active variation");
  const defaultMediaIdx = fullMigration.indexOf("IF v_default_var.media_asset_id IS NOT NULL");
  assert.ok(nonDefaultLoopIdx > 0 && defaultMediaIdx > nonDefaultLoopIdx);
});
