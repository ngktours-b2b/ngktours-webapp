import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isPricedFeaturedTourCard, isPricedTour } from "@/lib/catalog/public-cards";
import { validateTourSaveInput } from "@/lib/cms/tours-content-validation";
import { defaultPricedFilters, filterLoadedTours } from "@/lib/tours/filter-results";
import {
  adaptPublishedTourToFeaturedCard,
  adaptPublishedTourToPublicTour,
  DEFAULT_TOUR_FALLBACK_IMAGE,
  filterPublishedCmsTours,
  resolveStorefrontTourCatalogStatus,
  shouldUseMockTourFallback,
  type PublishedCmsTourRow,
} from "@/lib/tours/storefront-cms-tours";

const SAMPLE_TOUR: PublishedCmsTourRow = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "dubai-desert-safari",
  title: "Dubai Desert Safari",
  shortDescription: "Evening dune bashing with BBQ dinner.",
  durationValue: 6,
  durationUnit: "hours",
  translations: {
    es: {
      title: "Safari por el Desierto de Dubái",
      short_description: "Aventura en las dunas con cena BBQ.",
    },
    ar: {
      title: "سفاري صحراء دبي",
      short_description: "مغامرة الكثبان الرملية مع عشاء شواء.",
    },
  },
  destination: {
    id: "22222222-2222-4222-8222-222222222222",
    slug: "dubai",
    name: "Dubai",
    translations: {
      es: { name: "Dubái" },
      ar: { name: "دبي" },
    },
  },
  category: {
    id: "33333333-3333-4333-8333-333333333333",
    slug: "adventure",
    name: "Adventure",
    translations: {
      es: { name: "Aventura" },
      ar: { name: "مغامرة" },
    },
  },
  tourType: {
    id: "44444444-4444-4444-8444-444444444444",
    slug: "private",
    name: "Private Tour",
    translations: {
      es: { name: "Tour Privado" },
      ar: { name: "جولة خاصة" },
    },
  },
  media: [
    {
      url: "https://media.ngktours.com/cms/tours/dubai/gallery-2.webp",
      isPrimary: false,
      sortOrder: 1,
      altText: "Camp view",
      translations: {},
    },
    {
      url: "https://media.ngktours.com/cms/tours/dubai/cover.webp",
      isPrimary: true,
      sortOrder: 2,
      altText: "Desert sunset",
      translations: {},
    },
  ],
  features: [
    {
      kind: "inclusion",
      name: "Hotel Pickup",
      icon: "directions_car",
      translations: {
        es: { name: "Recogida en hotel" },
        ar: { name: "التوصيل من الفندق" },
      },
      sortOrder: 0,
    },
    {
      kind: "exclusion",
      name: "Personal Expenses",
      icon: "block",
      translations: {
        es: { name: "Gastos personales" },
      },
      sortOrder: 1,
    },
  ],
};

test("adaptPublishedTourToFeaturedCard resolves en, es, ar translations and falls back to English", () => {
  const enCard = adaptPublishedTourToFeaturedCard(SAMPLE_TOUR, "en");
  assert.equal(enCard.id, "dubai-desert-safari");
  assert.equal(isPricedFeaturedTourCard(enCard), false);
  assert.equal(enCard.variants[0]?.title, "Dubai Desert Safari");
  assert.equal(enCard.variants[0]?.location, "Dubai");
  // Tour without explicit variations uses clean empty label (never mislabels tourType as a variation)
  assert.equal(enCard.variants[0]?.label, "");
  assert.equal(
    enCard.variants[0]?.image,
    "https://media.ngktours.com/cms/tours/dubai/cover.webp",
  );
  assert.deepEqual(enCard.variants[0]?.amenities, [
    { icon: "directions_car", label: "Hotel Pickup" },
  ]);

  const esCard = adaptPublishedTourToFeaturedCard(SAMPLE_TOUR, "es");
  assert.equal(esCard.variants[0]?.title, "Safari por el Desierto de Dubái");
  assert.equal(esCard.variants[0]?.location, "Dubái");
  assert.equal(esCard.variants[0]?.amenities[0]?.label, "Recogida en hotel");

  const arCard = adaptPublishedTourToFeaturedCard(SAMPLE_TOUR, "ar");
  assert.equal(arCard.variants[0]?.title, "سفاري صحراء دبي");
  assert.equal(arCard.variants[0]?.location, "دبي");
  assert.equal(arCard.variants[0]?.amenities[0]?.label, "التوصيل من الفندق");

  // Missing locale falls back to canonical English
  const frCard = adaptPublishedTourToFeaturedCard(SAMPLE_TOUR, "fr");
  assert.equal(frCard.variants[0]?.title, "Dubai Desert Safari");
  assert.equal(frCard.variants[0]?.location, "Dubai");
});

test("adaptPublishedTourToPublicTour produces price-free PublicTour with gallery ordering and fallback image", () => {
  const arTour = adaptPublishedTourToPublicTour(SAMPLE_TOUR, "ar");
  assert.equal(isPricedTour(arTour), false);
  assert.equal(arTour.slug, "dubai-desert-safari");
  assert.equal(arTour.kind, "tour");
  assert.equal(arTour.title, "سفاري صحراء دبي");
  assert.equal(arTour.description, "مغامرة الكثبان الرملية مع عشاء شواء.");
  assert.equal(arTour.location, "دبي");
  assert.equal(arTour.destinationId, "dubai");
  assert.equal(arTour.category, "adventure");
  assert.equal(arTour.durationDays, 1);
  assert.equal(arTour.durationNights, 0);
  // Primary image comes first
  assert.equal(arTour.image, "https://media.ngktours.com/cms/tours/dubai/cover.webp");
  assert.deepEqual(arTour.gallery, [
    "https://media.ngktours.com/cms/tours/dubai/cover.webp",
    "https://media.ngktours.com/cms/tours/dubai/gallery-2.webp",
  ]);
  assert.deepEqual(arTour.inclusions, ["التوصيل من الفندق"]);
  // Missing Arabic translation on exclusion falls back to English
  assert.deepEqual(arTour.exclusions, ["Personal Expenses"]);

  // Tour with no media falls back to static tour placeholder image
  const noMediaTour = adaptPublishedTourToPublicTour(
    { ...SAMPLE_TOUR, media: [], durationValue: 3, durationUnit: "days" },
    "en",
  );
  assert.equal(noMediaTour.image, DEFAULT_TOUR_FALLBACK_IMAGE);
  assert.deepEqual(noMediaTour.gallery, [DEFAULT_TOUR_FALLBACK_IMAGE]);
  assert.equal(noMediaTour.durationDays, 3);
  assert.equal(noMediaTour.durationNights, 2);
});

test("filterPublishedCmsTours filters by destination, type, and name query", () => {
  const dubaiTour = adaptPublishedTourToPublicTour(SAMPLE_TOUR, "en");
  const cairoTour = adaptPublishedTourToPublicTour(
    {
      ...SAMPLE_TOUR,
      id: "55555555-5555-4555-8555-555555555555",
      slug: "cairo-pyramids-tour",
      title: "Cairo Pyramids Tour",
      destination: { id: "666", slug: "cairo", name: "Cairo", translations: {} },
      category: { id: "777", slug: "cultural", name: "Cultural", translations: {} },
    },
    "en",
  );
  const all = [dubaiTour, cairoTour];

  assert.equal(filterPublishedCmsTours(all, { destination: "dubai" }).length, 1);
  assert.equal(filterPublishedCmsTours(all, { type: "cultural" }).length, 1);
  assert.equal(filterPublishedCmsTours(all, { name: "pyramids" }).length, 1);
  assert.equal(filterPublishedCmsTours(all, { type: "all" }).length, 2);
});

test("public tour loader enforces published-only query and never uses service_role", () => {
  const loaderPath = path.join(
    process.cwd(),
    "src/lib/tours/load-published-tours.ts",
  );
  const loaderSrc = fs.readFileSync(loaderPath, "utf8");
  assert.match(loaderSrc, /\.eq\("status",\s*"published"\)/);
  assert.doesNotMatch(loaderSrc, /createSupabaseAdminClient/);
  assert.doesNotMatch(loaderSrc, /SUPABASE_SERVICE_ROLE_KEY/);

  const catalogPath = path.join(
    process.cwd(),
    "src/lib/catalog/load-storefront-featured-catalog.ts",
  );
  const catalogSrc = fs.readFileSync(catalogPath, "utf8");
  assert.match(catalogSrc, /packageCards:\s*featuredPackages/);
});

test("production fallback rules never silently replace CMS DB states or errors with mock tours", () => {
  // CMS DB available (0 or >0 published tours) => never fall back to mock
  assert.equal(shouldUseMockTourFallback("ok", "development"), false);
  assert.equal(shouldUseMockTourFallback("ok", "production"), false);
  assert.equal(resolveStorefrontTourCatalogStatus("ok", 0, false), "empty");
  assert.equal(resolveStorefrontTourCatalogStatus("ok", 3, false), "ready");

  // Supabase unconfigured => dev-only fallback, disabled in production
  assert.equal(shouldUseMockTourFallback("unconfigured", "development"), true);
  assert.equal(shouldUseMockTourFallback("unconfigured", "test"), true);
  assert.equal(shouldUseMockTourFallback("unconfigured", "production"), false);
  assert.equal(
    resolveStorefrontTourCatalogStatus("unconfigured", 0, false),
    "unavailable",
  );
  assert.equal(
    resolveStorefrontTourCatalogStatus("unconfigured", 0, true),
    "ready",
  );

  // Missing migration or DB error => never silently fall back to mock
  assert.equal(shouldUseMockTourFallback("migration_pending", "production"), false);
  assert.equal(shouldUseMockTourFallback("migration_pending", "development"), false);
  assert.equal(shouldUseMockTourFallback("error", "production"), false);
  assert.equal(shouldUseMockTourFallback("error", "development"), false);
  assert.equal(
    resolveStorefrontTourCatalogStatus("migration_pending", 0, false),
    "unavailable",
  );
  assert.equal(
    resolveStorefrontTourCatalogStatus("error", 0, false),
    "unavailable",
  );
});

test("Dynamic tour card badge & tour-managed price tooltip support en/es/ar, English fallback, and empty states without fabricated defaults", () => {
  const withDisplayControls: PublishedCmsTourRow = {
    ...SAMPLE_TOUR,
    showPriceBadge: true,
    priceBadgeText: "Popular Choice",
    priceTooltip: "Includes hotel transfers & local taxes",
    translations: {
      ...SAMPLE_TOUR.translations,
      es: {
        ...SAMPLE_TOUR.translations.es,
        price_badge_text: "Elección Popular",
        price_tooltip: "Incluye traslados e impuestos locales",
      },
      ar: {
        ...SAMPLE_TOUR.translations.ar,
        price_badge_text: "الخيار الأكثر طلباً",
        price_tooltip: "يشمل التوصيل من الفندق والضرائب المحلية",
      },
    },
  };

  const enCard = adaptPublishedTourToFeaturedCard(withDisplayControls, "en");
  assert.equal(enCard.showPriceBadge, true);
  assert.equal(enCard.priceBadgeText, "Popular Choice");
  assert.equal(enCard.priceTooltip, "Includes hotel transfers & local taxes");
  assert.equal(enCard.isMockMeta, true);
  assert.equal(enCard.isMockPricing, true);
  assert.equal(enCard.instantBooking, true);
  assert.equal(enCard.stars, 5);
  assert.equal(enCard.score, 9.2);
  assert.equal(isPricedFeaturedTourCard(enCard), false);

  const esCard = adaptPublishedTourToFeaturedCard(withDisplayControls, "es");
  assert.equal(esCard.priceBadgeText, "Elección Popular");
  assert.equal(esCard.priceTooltip, "Incluye traslados e impuestos locales");

  const arCard = adaptPublishedTourToFeaturedCard(withDisplayControls, "ar");
  assert.equal(arCard.priceBadgeText, "الخيار الأكثر طلباً");
  assert.equal(arCard.priceTooltip, "يشمل التوصيل من الفندق والضرائب المحلية");

  // Unknown locale falls back to English
  const frTour = adaptPublishedTourToPublicTour(withDisplayControls, "fr");
  assert.equal(frTour.showPriceBadge, true);
  assert.equal(frTour.priceBadgeText, "Popular Choice");
  assert.equal(frTour.priceTooltip, "Includes hotel transfers & local taxes");
  assert.equal(frTour.isMockMeta, true);
  assert.equal(frTour.isMockPricing, true);
  assert.equal(frTour.rating, 4.9);
  assert.equal(isPricedTour(frTour), false);

  // Empty/unset badge & tooltip never fabricate generic text
  const emptyCard = adaptPublishedTourToFeaturedCard(SAMPLE_TOUR, "en");
  assert.equal(emptyCard.showPriceBadge, false);
  assert.equal(emptyCard.priceBadgeText, "");
  assert.equal(emptyCard.priceTooltip, "");

  // Validation allows arbitrary badge text and empty clearing
  const validCleared = validateTourSaveInput({
    title: "Dubai Desert Safari",
    slug: "dubai-desert-safari",
    showPriceBadge: false,
    priceBadgeText: "",
    priceTooltip: "",
  });
  assert.equal(validCleared.ok, true);
  if (validCleared.ok) {
    assert.equal(validCleared.data.show_price_badge, false);
    assert.equal(validCleared.data.price_badge_text, "");
    assert.equal(validCleared.data.price_tooltip, "");
  }

  const validArbitrary = validateTourSaveInput({
    title: "Dubai Desert Safari",
    slug: "dubai-desert-safari",
    showPriceBadge: true,
    priceBadgeText: "Top Rated",
    priceTooltip: "Private guide included",
  });
  assert.equal(validArbitrary.ok, true);
  if (validArbitrary.ok) {
    assert.equal(validArbitrary.data.show_price_badge, true);
    assert.equal(validArbitrary.data.price_badge_text, "Top Rated");
    assert.equal(validArbitrary.data.price_tooltip, "Private guide included");
  }

  // Full SQL schema includes show_price_badge, price_badge_text & price_tooltip (and no legacy show_best_price_badge)
  for (const file of ["database-ngk.sql"]) {
    const sql = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(sql, /show_price_badge/);
    assert.match(sql, /price_badge_text/);
    assert.match(sql, /price_tooltip/);
    assert.doesNotMatch(sql, /show_best_price_badge/);
  }

  // Hover slider stays hidden by default
  const css = fs.readFileSync(
    path.join(process.cwd(), "src/styles/categories/tours/tour-card.css"),
    "utf8",
  );
  assert.match(css, /\.tour-card-variants[\s\S]*?visibility:\s*hidden;/);
  assert.match(css, /\.tour-card:hover \.tour-card-variants[\s\S]*?visibility:\s*visible;/);
});

test("filterLoadedTours keeps unpriced CMS tours when canViewPrices is true, and filterPublishedCmsTours supports duration ranges and CMS category slugs", () => {
  const desertTour = adaptPublishedTourToPublicTour({
    ...SAMPLE_TOUR,
    durationValue: 3,
    durationUnit: "days",
    category: {
      id: "cat-desert",
      slug: "desert",
      name: "Desert & Safari",
      translations: {},
    },
  });

  // Critical regression: signed-in users (canViewPrices = true) must NOT lose unpriced CMS tours
  const filters = defaultPricedFilters([desertTour]);
  const clientResults = filterLoadedTours([desertTour], {
    filters,
    sort: "rating_desc",
    canViewPrices: true,
  });
  assert.equal(clientResults.length, 1);
  assert.equal(clientResults[0].id, desertTour.id);

  // Non-mock CMS category slug matches `?type=desert`
  assert.equal(filterPublishedCmsTours([desertTour], { type: "desert" }).length, 1);
  assert.equal(filterPublishedCmsTours([desertTour], { type: "cultural" }).length, 0);

  // Duration range query param matches
  assert.equal(filterPublishedCmsTours([desertTour], { duration: "2-3" }).length, 1);
  assert.equal(filterPublishedCmsTours([desertTour], { duration: "1" }).length, 0);

  // Empty params & deferred date/guest params never exclude tours
  assert.equal(
    filterPublishedCmsTours([desertTour], {
      destination: "   ",
      date: "2026-12-20",
      adults: 4,
      children: 2,
    }).length,
    1,
  );
});
