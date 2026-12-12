import { featuredTourCards } from "@/data/mock/featuredTourCards";
import { destinations as mockDestinations } from "@/data/mock/tours/destinations";
import { toursCatalog } from "@/data/mock/tours/catalog";
import type { RawTourSaveInput } from "@/lib/cms/tours-content-validation";
import { toKebabSlug } from "@/lib/media/object-keys";
import type { Tour } from "@/types/tours";

export type SeedLookupItem = {
  id: string;
  slug: string;
  name: string;
};

export type SeedFeatureLookupItem = SeedLookupItem & {
  kind: "inclusion" | "exclusion" | "amenity";
};

export type SeedMediaAssetLookupItem = {
  id: string;
  objectKey: string;
  filename: string;
};

export type ExistingCmsTourRef = {
  id: string;
  slug: string;
  title: string;
};

export type MockTourSeedLookups = {
  destinations: SeedLookupItem[];
  categories: SeedLookupItem[];
  tourTypes: SeedLookupItem[];
  features: SeedFeatureLookupItem[];
  cancellationPolicies: Array<SeedLookupItem & { description?: string }>;
  mediaAssets: SeedMediaAssetLookupItem[];
};

export type MappedMockTourPlan = {
  mockId: string;
  originalSlug: string;
  resolvedSlug: string;
  slugAdjusted: boolean;
  payload: RawTourSaveInput;
  stats: {
    destinationMapped: boolean;
    categoryMapped: boolean;
    tourTypeMapped: boolean;
    featuresMapped: number;
    itineraryDays: number;
    imagesLinked: number;
    variationsCount: number;
  };
};

export type MockTourImportReport = {
  ok: boolean;
  message: string | null;
  error: string | null;
  mockToursFound: number;
  importedCount: number;
  skippedCount: number;
  skippedItems: Array<{ mockId: string; title: string; reason: string }>;
  mockVariationsFound: number;
  variationsImported: number;
  variationsSkipped: number;
  variationsAlreadyExisting: number;
  mappedDestinations: number;
  mappedCategories: number;
  mappedTourTypes: number;
  mappedFeatures: number;
  itineraryDaysImported: number;
  imagesLinked: number;
  errors: string[];
};

/**
 * Only actual mock tours (`kind === "tour"`). Packages (`kind === "package"`) are excluded.
 */
export const MOCK_TOURS_TO_SEED: readonly Tour[] = toursCatalog.filter(
  (item) => item.kind === "tour",
);

/**
 * Find the matching `featuredTourCards` entry for a mock tour via its aliases (`tc-1`..`tc-8`).
 */
export function findMockFeaturedCardForTour(mockTour: Tour) {
  if (!mockTour.aliases?.length) return undefined;
  return featuredTourCards.find((card) => mockTour.aliases?.includes(card.id));
}

/**
 * Count total content-level variations across all mock tours (`tc-1`..`tc-8`).
 */
export const MOCK_VARIATIONS_TO_SEED_COUNT: number = MOCK_TOURS_TO_SEED.reduce(
  (sum, tour) => sum + (findMockFeaturedCardForTour(tour)?.variants.length ?? 0),
  0,
);

/**
 * Extract content-level variations for a mock tour from its matched `featuredTourCards` entry.
 * Preserves original ordering, sets first variation as default, omits prices/discounts/currency,
 * leaves translations empty (English canonical only), and links R2 thumbnails only when ready assets match.
 */
export function buildMockTourVariations(
  mockTour: Tour,
  mediaAssets: readonly SeedMediaAssetLookupItem[],
): NonNullable<RawTourSaveInput["variations"]> {
  const card = findMockFeaturedCardForTour(mockTour);
  if (!card || card.variants.length === 0) return [];

  const byBasename = new Map<string, SeedMediaAssetLookupItem>();
  for (const asset of mediaAssets) {
    const byFilename = asset.filename.trim().toLowerCase();
    const byKey = getFileBasename(asset.objectKey);
    if (byFilename && !byBasename.has(byFilename)) byBasename.set(byFilename, asset);
    if (byKey && !byBasename.has(byKey)) byBasename.set(byKey, asset);
  }

  const seenSlugs = new Set<string>();
  const result: NonNullable<RawTourSaveInput["variations"]> = [];

  for (let idx = 0; idx < card.variants.length; idx += 1) {
    const variant = card.variants[idx];
    const name = variant.label.trim();
    if (!name) continue;

    let slug = toKebabSlug(variant.id || name, 100);
    if (!slug) slug = `option-${idx + 1}`;
    if (seenSlugs.has(slug)) {
      slug = `${slug}-${idx + 1}`;
    }
    seenSlugs.add(slug);

    const base = getFileBasename(variant.image);
    const matchedAsset = base ? byBasename.get(base) : undefined;

    const descParts: string[] = [];
    if (variant.title.trim() && normalizeKey(variant.title) !== normalizeKey(mockTour.title)) {
      descParts.push(variant.title.trim());
    }
    if (variant.amenities.length > 0) {
      descParts.push(
        `Highlights: ${variant.amenities.map((a) => a.label.trim()).filter(Boolean).join(", ")}`,
      );
    }

    result.push({
      id: null,
      slug,
      name,
      description: descParts.join("\n").slice(0, 2000),
      mediaAssetId: matchedAsset?.id ?? null,
      isActive: true,
      isDefault: result.length === 0,
      translations: {},
    });
  }

  return result;
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function getFileBasename(pathOrKey: string): string {
  const parts = pathOrKey.split("/");
  return (parts[parts.length - 1] ?? "").trim().toLowerCase();
}

function matchDestinationId(
  mockTour: Tour,
  destinations: readonly SeedLookupItem[],
): string | null {
  const mockDest = mockDestinations.find((d) => d.id === mockTour.destinationId);
  const candidateSlugs = new Set<string>();
  const candidateNames = new Set<string>();

  if (mockDest) {
    candidateSlugs.add(mockDest.slug.toLowerCase());
    candidateNames.add(normalizeKey(mockDest.name));
  }
  const derivedSlug = mockTour.destinationId.replace(/^dest-/, "").toLowerCase();
  if (derivedSlug) candidateSlugs.add(derivedSlug);

  const cityPart = mockTour.location.split(",")[0]?.trim();
  if (cityPart) candidateNames.add(normalizeKey(cityPart));

  const bySlug = destinations.find((d) => candidateSlugs.has(d.slug.toLowerCase()));
  if (bySlug) return bySlug.id;

  const byName = destinations.find((d) => candidateNames.has(normalizeKey(d.name)));
  return byName?.id ?? null;
}

function matchCategoryId(
  mockTour: Tour,
  categories: readonly SeedLookupItem[],
): string | null {
  const slug = mockTour.category.toLowerCase();
  const bySlug = categories.find((c) => c.slug.toLowerCase() === slug);
  if (bySlug) return bySlug.id;

  const byName = categories.find(
    (c) =>
      normalizeKey(c.name) === slug ||
      normalizeKey(c.name).includes(slug),
  );
  return byName?.id ?? null;
}

function matchTourTypeId(
  mockTour: Tour,
  tourTypes: readonly SeedLookupItem[],
): string | null {
  if (tourTypes.length === 0) return null;

  const preferredSlugs =
    mockTour.durationDays > 1
      ? ["multi-day", "multi-day-tour", "guided", "standard", "group"]
      : ["day-trip", "day-tour", "full-day", "half-day", "guided", "standard", "group"];

  for (const slug of preferredSlugs) {
    const found = tourTypes.find((t) => t.slug.toLowerCase() === slug);
    if (found) return found.id;
  }

  return null;
}

function matchFeatureIds(
  mockTour: Tour,
  features: readonly SeedFeatureLookupItem[],
): string[] {
  const matched = new Set<string>();

  const findMatch = (label: string, kind: "inclusion" | "exclusion") => {
    const norm = normalizeKey(label);
    const slug = toKebabSlug(label, 80);
    return features.find(
      (f) =>
        f.kind === kind &&
        (normalizeKey(f.name) === norm || f.slug.toLowerCase() === slug),
    );
  };

  for (const inc of mockTour.inclusions) {
    const hit = findMatch(inc, "inclusion");
    if (hit) matched.add(hit.id);
  }
  for (const exc of mockTour.exclusions) {
    const hit = findMatch(exc, "exclusion");
    if (hit) matched.add(hit.id);
  }

  return Array.from(matched);
}

function matchCancellationPolicyId(
  mockTour: Tour,
  policies: readonly (SeedLookupItem & { description?: string })[],
): string | null {
  const text = normalizeKey(mockTour.cancellationPolicy);
  if (!text) return null;
  const hit = policies.find(
    (p) =>
      normalizeKey(p.name) === text ||
      (p.description && normalizeKey(p.description) === text),
  );
  return hit?.id ?? null;
}

function matchExistingR2Media(
  mockTour: Tour,
  mediaAssets: readonly SeedMediaAssetLookupItem[],
): NonNullable<RawTourSaveInput["media"]> {
  if (mediaAssets.length === 0) return [];

  const byBasename = new Map<string, SeedMediaAssetLookupItem>();
  for (const asset of mediaAssets) {
    const byFilename = asset.filename.trim().toLowerCase();
    const byKey = getFileBasename(asset.objectKey);
    if (byFilename && !byBasename.has(byFilename)) byBasename.set(byFilename, asset);
    if (byKey && !byBasename.has(byKey)) byBasename.set(byKey, asset);
  }

  const candidatePaths = [
    mockTour.image,
    ...mockTour.gallery.filter((img) => img !== mockTour.image),
  ];

  const linked: NonNullable<RawTourSaveInput["media"]> = [];
  const seenIds = new Set<string>();

  for (const imgPath of candidatePaths) {
    const base = getFileBasename(imgPath);
    if (!base) continue;
    const asset = byBasename.get(base);
    if (!asset || seenIds.has(asset.id)) continue;
    seenIds.add(asset.id);
    linked.push({
      mediaAssetId: asset.id,
      isPrimary: linked.length === 0,
      altText: mockTour.title.slice(0, 240),
      translations: {},
    });
  }

  return linked;
}

function buildHighlights(mockTour: Tour): string[] {
  const highlights: string[] = [];
  const seen = new Set<string>();

  const aliasCard = mockTour.aliases?.length
    ? featuredTourCards.find((card) => mockTour.aliases?.includes(card.id))
    : undefined;

  if (aliasCard?.variants[0]?.amenities.length) {
    for (const amenity of aliasCard.variants[0].amenities) {
      const label = amenity.label.trim();
      if (label && !seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        highlights.push(label);
      }
    }
  }

  for (const inc of mockTour.inclusions) {
    const label = inc.trim();
    if (label && !seen.has(label.toLowerCase()) && highlights.length < 6) {
      seen.add(label.toLowerCase());
      highlights.push(label);
    }
  }

  return highlights;
}

/**
 * Determine whether a mock tour has already been imported into CMS, or resolve a
 * conflict-safe unique slug if another unrelated tour already owns the same slug.
 */
export function resolveMockTourSlugOrSkip(
  mockTour: Tour,
  existingTours: readonly ExistingCmsTourRef[],
  reservedSlugs: ReadonlySet<string>,
):
  | { action: "skip"; reason: string; existingTourId?: string }
  | { action: "import"; slug: string; slugAdjusted: boolean } {
  const baseSlug = toKebabSlug(mockTour.slug || mockTour.title, 110);
  const normTitle = normalizeKey(mockTour.title);

  const exactSlugMatch = existingTours.find(
    (t) => t.slug.toLowerCase() === baseSlug,
  );
  if (exactSlugMatch && normalizeKey(exactSlugMatch.title) === normTitle) {
    return {
      action: "skip",
      reason: `Already exists in CMS (slug "${exactSlugMatch.slug}").`,
      existingTourId: exactSlugMatch.id,
    };
  }

  const importedSlugMatch = existingTours.find(
    (t) =>
      normalizeKey(t.title) === normTitle &&
      (t.slug.toLowerCase() === `${baseSlug}-imported` ||
        t.slug.toLowerCase().startsWith(`${baseSlug}-imported-`)),
  );
  if (importedSlugMatch) {
    return {
      action: "skip",
      reason: `Already imported in CMS (slug "${importedSlugMatch.slug}").`,
      existingTourId: importedSlugMatch.id,
    };
  }

  const takenSlugs = new Set<string>([
    ...existingTours.map((t) => t.slug.toLowerCase()),
    ...reservedSlugs,
  ]);

  if (!takenSlugs.has(baseSlug)) {
    return { action: "import", slug: baseSlug, slugAdjusted: false };
  }

  // Genuine slug collision with a different tour: append a deterministic suffix
  const firstCandidate = `${baseSlug}-imported`.slice(0, 120);
  if (!takenSlugs.has(firstCandidate)) {
    return { action: "import", slug: firstCandidate, slugAdjusted: true };
  }

  for (let i = 2; i <= 50; i += 1) {
    const candidate = `${baseSlug}-imported-${i}`.slice(0, 120);
    if (!takenSlugs.has(candidate)) {
      return { action: "import", slug: candidate, slugAdjusted: true };
    }
  }

  return {
    action: "skip",
    reason: `Could not allocate a unique slug for "${baseSlug}".`,
  };
}

/**
 * Build a validated `RawTourSaveInput` payload from a mock tour record.
 * - Imports into English canonical fields only (no fabricated es/ar translations).
 * - Maps master data and existing R2 assets only when valid matches exist.
 * - Omits pricing, availability, capacity, reviews, and supplier fields.
 */
export function buildMockTourSeedPlan(
  mockTour: Tour,
  resolvedSlug: string,
  slugAdjusted: boolean,
  lookups: MockTourSeedLookups,
): MappedMockTourPlan {
  const destinationId = matchDestinationId(mockTour, lookups.destinations);
  const categoryId = matchCategoryId(mockTour, lookups.categories);
  const tourTypeId = matchTourTypeId(mockTour, lookups.tourTypes);
  const featureIds = matchFeatureIds(mockTour, lookups.features);
  const cancellationPolicyId = matchCancellationPolicyId(
    mockTour,
    lookups.cancellationPolicies,
  );
  const media = matchExistingR2Media(mockTour, lookups.mediaAssets);
  const variations = buildMockTourVariations(mockTour, lookups.mediaAssets);
  const highlights = buildHighlights(mockTour);

  const itineraryDays: NonNullable<RawTourSaveInput["itineraryDays"]> =
    mockTour.itinerary.map((day) => {
      const activityTitles = day.activities
        .map((a) => a.title.trim())
        .filter((t) => t.length > 0);
      const description = day.activities
        .map((a) =>
          a.description.trim()
            ? `${a.title.trim()}: ${a.description.trim()}`
            : a.title.trim(),
        )
        .filter((line) => line.length > 0)
        .join("\n");

      return {
        id: null,
        title: day.title.trim(),
        description,
        activities: activityTitles,
        translations: {},
      };
    });

  const importantLines: string[] = [];
  if (mockTour.cancellationPolicy.trim()) {
    importantLines.push(`Cancellation Policy: ${mockTour.cancellationPolicy.trim()}`);
  }

  const additionalLines: string[] = [];
  if (!destinationId && mockTour.location.trim()) {
    additionalLines.push(`Mock Location: ${mockTour.location.trim()}`);
  }

  const payload: RawTourSaveInput = {
    id: null,
    slug: resolvedSlug,
    title: mockTour.title.trim(),
    destinationId,
    additionalDestinationIds: [],
    categoryId,
    tourTypeId,
    cancellationPolicyId,
    themeIds: [],
    featureIds,
    guideLanguageIds: [],
    pickupLocationIds: [],
    shortDescription: mockTour.description.trim().slice(0, 500),
    fullDescription: mockTour.description.trim(),
    highlights,
    durationValue: Math.max(1, Math.trunc(mockTour.durationDays || 1)),
    durationUnit: "days",
    importantInfo: importantLines.join("\n"),
    additionalInfo: additionalLines.join("\n"),
    seoTitle: mockTour.title.trim().slice(0, 160),
    seoDescription: mockTour.description.trim().slice(0, 320),
    translations: {},
    itineraryDays,
    media,
    variations,
  };

  return {
    mockId: mockTour.id,
    originalSlug: mockTour.slug,
    resolvedSlug,
    slugAdjusted,
    payload,
    stats: {
      destinationMapped: destinationId !== null,
      categoryMapped: categoryId !== null,
      tourTypeMapped: tourTypeId !== null,
      featuresMapped: featureIds.length,
      itineraryDays: itineraryDays.length,
      imagesLinked: media.length,
      variationsCount: variations.length,
    },
  };
}
