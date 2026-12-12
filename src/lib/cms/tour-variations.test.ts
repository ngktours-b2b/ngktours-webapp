import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { validateTourSaveInput } from "@/lib/cms/tours-content-validation";
import {
  adaptPublishedTourToFeaturedCard,
  adaptPublishedTourToPublicTour,
  resolveActiveStorefrontVariations,
  resolveSelectedStorefrontVariation,
  type PublishedCmsTourRow,
  type PublishedCmsTourVariation,
} from "@/lib/tours/storefront-cms-tours";

const SAMPLE_VARIATIONS: PublishedCmsTourVariation[] = [
  {
    id: "v1",
    slug: "sunset-deck",
    name: "Sunset Deck Access",
    description: "Open-air upper deck seating.",
    imageUrl: "https://media.ngktours.com/cms/tours/dubai/deck.webp",
    sortOrder: 10,
    isActive: true,
    isDefault: false,
    translations: {
      es: { name: "Acceso Cubierta Atardecer" },
      ar: { name: "دخول السطح عند الغروب" },
    },
  },
  {
    id: "v2",
    slug: "private-cabana",
    name: "Private Cabana Experience",
    description: "Dedicated host and shaded lounge.",
    imageUrl: null,
    sortOrder: 20,
    isActive: true,
    isDefault: true,
    translations: {
      es: { name: "Experiencia Cabaña Privada" },
    },
  },
  {
    id: "v3",
    slug: "retired-option",
    name: "Retired Seasonal Option",
    description: "No longer offered.",
    imageUrl: null,
    sortOrder: 30,
    isActive: false,
    isDefault: false,
    translations: {},
  },
];

const SAMPLE_TOUR_WITH_VARIATIONS: PublishedCmsTourRow = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "dubai-marina-voyage",
  title: "Dubai Marina Voyage",
  shortDescription: "Evening cruise through Dubai Marina.",
  durationValue: 3,
  durationUnit: "hours",
  translations: {},
  destination: {
    id: "22222222-2222-4222-8222-222222222222",
    slug: "dubai",
    name: "Dubai",
    translations: {},
  },
  category: {
    id: "33333333-3333-4333-8333-333333333333",
    slug: "cruise",
    name: "Cruise",
    translations: {},
  },
  tourType: {
    id: "44444444-4444-4444-8444-444444444444",
    slug: "day-trip",
    name: "Day Trip",
    translations: {},
  },
  media: [
    {
      url: "https://media.ngktours.com/cms/tours/dubai/parent.webp",
      isPrimary: true,
      sortOrder: 10,
      altText: "Marina",
      translations: {},
    },
  ],
  features: [],
  variations: SAMPLE_VARIATIONS,
};

test("validateTourSaveInput accepts arbitrary user-defined variation names, enforces uniqueness & active default", () => {
  const valid = validateTourSaveInput({
    title: "Custom Tour",
    slug: "custom-tour",
    variations: [
      {
        name: "Twilight Rooftop Balcony",
        slug: "",
        description: "Any custom user-defined option.",
        isActive: true,
        isDefault: false,
        translations: { es: { name: "Balcón al Atardecer" } },
      },
      {
        name: "Behind-the-Scenes Curator Walk",
        slug: "curator-walk",
        isActive: true,
        isDefault: false,
      },
    ],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.variations.length, 2);
    assert.equal(valid.data.variations[0]?.slug, "twilight-rooftop-balcony");
    // Auto-promotes first active variation when none marked default
    assert.equal(valid.data.variations[0]?.is_default, true);
    assert.equal(valid.data.variations[1]?.is_default, false);
  }

  // Rejects duplicate slug within the same tour
  const dup = validateTourSaveInput({
    title: "Custom Tour",
    slug: "custom-tour",
    variations: [
      { name: "Option A", slug: "same-slug", isActive: true },
      { name: "Option B", slug: "same-slug", isActive: true },
    ],
  });
  assert.equal(dup.ok, false);

  // Rejects all-inactive variations when variations are configured
  const allInactive = validateTourSaveInput({
    title: "Custom Tour",
    slug: "custom-tour",
    variations: [{ name: "Disabled Option", slug: "disabled", isActive: false }],
  });
  assert.equal(allInactive.ok, false);
});

test("storefront variation helpers exclude inactive variations, resolve translations with English fallback, and honor ?variant= or default", () => {
  const arVars = resolveActiveStorefrontVariations(SAMPLE_VARIATIONS, "ar");
  assert.equal(arVars.length, 2); // inactive v3 excluded
  assert.equal(arVars[0]?.name, "دخول السطح عند الغروب");
  // v2 has no Arabic translation -> falls back to English
  assert.equal(arVars[1]?.name, "Private Cabana Experience");
  assert.equal(arVars[1]?.isDefault, true);

  // Selected by ?variant= slug
  const picked = resolveSelectedStorefrontVariation(arVars, "sunset-deck");
  assert.equal(picked?.slug, "sunset-deck");

  // Unknown or inactive slug falls back to designated default active variation
  const fallback = resolveSelectedStorefrontVariation(arVars, "retired-option");
  assert.equal(fallback?.slug, "private-cabana");

  // Featured card puts default active variation first and falls back to parent image when variation has no thumbnail
  const card = adaptPublishedTourToFeaturedCard(SAMPLE_TOUR_WITH_VARIATIONS, "es");
  assert.equal(card.variants.length, 2);
  assert.equal(card.variants[0]?.id, "private-cabana");
  assert.equal(card.variants[0]?.label, "Experiencia Cabaña Privada");
  assert.equal(
    card.variants[0]?.image,
    "https://media.ngktours.com/cms/tours/dubai/parent.webp",
  );
  assert.equal(card.variants[1]?.id, "sunset-deck");
  assert.equal(
    card.variants[1]?.image,
    "https://media.ngktours.com/cms/tours/dubai/deck.webp",
  );

  // CMS-backed tours restore mock rating & Instant Booking presentation tagged with isMockMeta: true
  assert.equal(card.isMockMeta, true);
  assert.equal(card.isMockPricing, true);
  assert.equal(card.stars, 5);
  assert.equal(card.starRating, 4.9);
  assert.equal(card.instantBooking, true);
  assert.equal(card.score, 9.2);
  assert.equal(card.scoreLabel, "Excellent");
  assert.equal(card.currency, undefined);

  const publicTour = adaptPublishedTourToPublicTour(SAMPLE_TOUR_WITH_VARIATIONS, "en");
  assert.equal(publicTour.isMockMeta, true);
  assert.equal(publicTour.isMockPricing, true);
  assert.equal(publicTour.rating, 4.9);
  assert.equal(publicTour.reviewCount, 120);
  assert.equal(publicTour.currency, undefined);
});

test("database-ngk.sql defines tour_variations table, constraints, RLS, least-privilege grants, and RPC wiring", () => {
  for (const filename of ["database-ngk.sql"]) {
    const sql = fs.readFileSync(path.join(process.cwd(), filename), "utf8");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tour_variations/i);
    assert.match(sql, /tour_variations_tour_slug_uniq/i);
    assert.match(sql, /tour_variations_default_requires_active/i);
    assert.match(sql, /tour_variations_one_default_idx/i);
    assert.match(sql, /tour_variations_select_public/i);
    assert.match(sql, /GRANT SELECT ON TABLE public\.tour_variations TO anon, authenticated/i);
    assert.match(sql, /internal_sync_tour_variations/i);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.internal_sync_tour_variations\(uuid, jsonb\)\s+FROM PUBLIC, anon, authenticated, service_role/i);
  }
});
