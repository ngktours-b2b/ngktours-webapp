import type { PublicFeaturedTourCard, PublicTour } from "@/lib/catalog/public-cards";
import { buildLocalizedPathname } from "@/lib/i18n/locale-path";
import { resolveTranslationString } from "@/lib/i18n/translations";
import type { TourDurationUnit } from "@/types/cms-tours";
import type { TourCategory, TourSearchParams } from "@/types/tours";
import type { TranslationMap } from "@/types/translations";

export const DEFAULT_TOUR_FALLBACK_IMAGE = "/featured/tours/tours-047-e157ff80a2.jpg";

export type PublishedCmsToursStatus =
  | "ok"
  | "unconfigured"
  | "migration_pending"
  | "error";

export type StorefrontTourCatalogStatus = "ready" | "empty" | "unavailable";

/**
 * Production-safe fallback rule for storefront tours:
 * - Never fall back to mock tours when the CMS DB is reachable (even with 0 published tours).
 * - Never fall back to mock tours when migrations are pending or a DB query fails.
 * - Allow mock tour fallback ONLY when Supabase is unconfigured in non-production environments.
 */
export function shouldUseMockTourFallback(
  status: PublishedCmsToursStatus,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return status === "unconfigured" && nodeEnv !== "production";
}

export function resolveStorefrontTourCatalogStatus(
  status: PublishedCmsToursStatus,
  publishedCount: number,
  usingMockFallback: boolean,
): StorefrontTourCatalogStatus {
  if (usingMockFallback) return "ready";
  if (status === "ok") {
    return publishedCount > 0 ? "ready" : "empty";
  }
  return "unavailable";
}

const VALID_STOREFRONT_CATEGORIES: ReadonlySet<TourCategory> = new Set([
  "adventure",
  "cultural",
  "beach",
  "city",
  "wildlife",
  "cruise",
]);

export type PublishedCmsTourMedia = {
  url: string;
  isPrimary: boolean;
  sortOrder: number;
  altText: string;
  translations: TranslationMap;
};

export type PublishedCmsTourFeature = {
  kind: "inclusion" | "exclusion" | "amenity";
  name: string;
  icon: string;
  translations: TranslationMap;
  sortOrder: number;
};

export type PublishedCmsTourVariation = {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  isDefault: boolean;
  translations: TranslationMap;
};

export type StorefrontTourVariation = {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  isDefault: boolean;
};

export type PublishedCmsVariantGroupMember = {
  tourId: string;
  slug: string;
  title: string;
  titleTranslations: TranslationMap;
  pillLabel: string;
  pillTranslations: TranslationMap;
  sortOrder: number;
  isPrimary: boolean;
  imageUrl: string | null;
  legacyVariationSlug: string | null;
};

export type PublishedCmsVariantGroup = {
  groupId: string;
  members: PublishedCmsVariantGroupMember[];
};

export type StorefrontVariantLink = {
  tourId: string;
  slug: string;
  label: string;
  href: string;
  isPrimary: boolean;
  legacyVariationSlug: string | null;
};

export type PublishedCmsTourItineraryDay = {
  dayNumber: number;
  title: string;
  description: string;
  activities: string[];
  translations: TranslationMap;
  sortOrder: number;
};

export type PublishedCmsTourRow = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  durationValue: number | null;
  durationUnit: TourDurationUnit;
  showPriceBadge?: boolean;
  showNewBadge?: boolean;
  priceBadgeText?: string;
  priceTooltip?: string;
  translations: TranslationMap;
  destination: {
    id: string;
    slug: string;
    name: string;
    translations: TranslationMap;
  } | null;
  category: {
    id: string;
    slug: string;
    name: string;
    translations: TranslationMap;
  } | null;
  tourType: {
    id: string;
    slug: string;
    name: string;
    translations: TranslationMap;
  } | null;
  media: PublishedCmsTourMedia[];
  features: PublishedCmsTourFeature[];
  variations?: PublishedCmsTourVariation[];
  variantGroup?: PublishedCmsVariantGroup | null;
};

export type PublishedCmsTourDetailRow = PublishedCmsTourRow & {
  fullDescription: string;
  highlights: string[];
  importantInfo: string;
  additionalInfo: string;
  seoTitle?: string;
  seoDescription?: string;
  cancellationPolicySummary: string;
  itineraryDays: PublishedCmsTourItineraryDay[];
};

function normalizeLocale(locale: string | null | undefined): string {
  const cleaned = (locale ?? "en").trim().toLowerCase();
  return cleaned || "en";
}

function toStorefrontCategory(slug: string | null | undefined): TourCategory {
  if (slug && VALID_STOREFRONT_CATEGORIES.has(slug as TourCategory)) {
    return slug as TourCategory;
  }
  return "adventure";
}

function deriveDurationDaysAndNights(
  value: number | null,
  unit: TourDurationUnit,
): { durationDays: number; durationNights: number } {
  if (!value || value < 1) {
    return { durationDays: 1, durationNights: 0 };
  }
  if (unit === "days") {
    return { durationDays: value, durationNights: Math.max(0, value - 1) };
  }
  if (unit === "nights") {
    return { durationDays: value + 1, durationNights: value };
  }
  // Minutes or hours represent a single-day experience
  return { durationDays: 1, durationNights: 0 };
}

function resolveOrderedImages(media: readonly PublishedCmsTourMedia[]): {
  primaryImage: string;
  gallery: string[];
} {
  const ordered = [...media]
    .filter((item) => item.url.trim().length > 0)
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder);

  if (ordered.length === 0) {
    return {
      primaryImage: DEFAULT_TOUR_FALLBACK_IMAGE,
      gallery: [DEFAULT_TOUR_FALLBACK_IMAGE],
    };
  }

  return {
    primaryImage: ordered[0].url,
    gallery: ordered.map((item) => item.url),
  };
}

/**
 * Resolve active variations sorted by `sortOrder` with translations (English fallback).
 * Inactive variations are always excluded.
 */
export function resolveActiveStorefrontVariations(
  variations: readonly PublishedCmsTourVariation[] | undefined,
  locale: string = "en",
): StorefrontTourVariation[] {
  if (!variations || variations.length === 0) return [];
  const loc = normalizeLocale(locale);
  const active = [...variations]
    .filter((v) => v.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  if (active.length === 0) return [];

  const hasExplicitDefault = active.some((v) => v.isDefault);

  return active.map((v, idx) => ({
    id: v.id,
    slug: v.slug,
    name: resolveTranslationString({
      english: { name: v.name },
      translations: v.translations,
      locale: loc,
      field: "name",
      fallback: v.name,
    }),
    description: resolveTranslationString({
      english: { description: v.description },
      translations: v.translations,
      locale: loc,
      field: "description",
      fallback: v.description,
    }),
    imageUrl: v.imageUrl && v.imageUrl.trim().length > 0 ? v.imageUrl : null,
    isDefault: hasExplicitDefault ? v.isDefault : idx === 0,
  }));
}

/**
 * Pick the requested active variation by slug (`?variant=`), falling back to the
 * designated default active variation, or the first active variation by sortOrder.
 */
export function resolveSelectedStorefrontVariation(
  variations: readonly StorefrontTourVariation[],
  requestedSlug?: string | null,
): StorefrontTourVariation | null {
  if (variations.length === 0) return null;
  const target = (requestedSlug ?? "").trim().toLowerCase();
  if (target) {
    const match = variations.find((v) => v.slug.toLowerCase() === target);
    if (match) return match;
  }
  return variations.find((v) => v.isDefault) ?? variations[0];
}

/**
 * Resolve published sibling tours in a Tour Variant Group into ordered,
 * locale-resolved navigation links (English fallback). Returns [] when fewer
 * than 2 published tours belong to the group.
 */
export function resolvePublishedVariantLinks(
  group: PublishedCmsVariantGroup | null | undefined,
  locale: string = "en",
): StorefrontVariantLink[] {
  if (!group || group.members.length < 2) return [];
  const loc = normalizeLocale(locale);
  const ordered = [...group.members].sort((a, b) => a.sortOrder - b.sortOrder);
  return ordered.map((member) => ({
    tourId: member.tourId,
    slug: member.slug,
    label: resolveTranslationString({
      english: { pill_label: member.pillLabel },
      translations: member.pillTranslations,
      locale: loc,
      field: "pill_label",
      fallback: member.pillLabel,
    }),
    href: buildLocalizedPathname({
      pathnameWithoutLocale: `/tours/${member.slug}`,
      locale: loc,
    }),
    isPrimary: member.isPrimary,
    legacyVariationSlug: member.legacyVariationSlug,
  }));
}

/**
 * Deduplicate storefront listing grids so each Variant Group is represented by
 * exactly one catalogue card (the primary tour if published and present, else
 * the first ordered published member present). Standalone tours always pass through.
 */
export function selectCatalogRepresentativeTours<
  T extends Pick<PublishedCmsTourRow, "id" | "variantGroup">,
>(tours: readonly T[]): T[] {
  const presentIds = new Set(tours.map((t) => t.id));
  const chosenForGroup = new Map<string, string>();

  for (const tour of tours) {
    const group = tour.variantGroup;
    if (!group || group.members.length < 2) continue;
    if (chosenForGroup.has(group.groupId)) continue;

    const orderedPresent = [...group.members]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter((m) => presentIds.has(m.tourId));

    const primaryPresent = orderedPresent.find((m) => m.isPrimary);
    const chosen = primaryPresent ?? orderedPresent[0];
    if (chosen) {
      chosenForGroup.set(group.groupId, chosen.tourId);
    }
  }

  return tours.filter((tour) => {
    const group = tour.variantGroup;
    if (!group || group.members.length < 2) return true;
    return chosenForGroup.get(group.groupId) === tour.id;
  });
}

/**
 * Resolve a legacy `?variant=<slug>` query parameter against a tour's Variant Group
 * so old links gracefully redirect to the migrated independent tour URL.
 */
export function resolveLegacyVariantRedirectSlug(
  row: Pick<PublishedCmsTourRow, "slug" | "variantGroup">,
  requestedVariantSlug: string | null | undefined,
): string | null {
  const target = (requestedVariantSlug ?? "").trim().toLowerCase();
  if (!target || !row.variantGroup || row.variantGroup.members.length < 2) {
    return null;
  }
  const match = row.variantGroup.members.find(
    (m) =>
      (m.legacyVariationSlug && m.legacyVariationSlug.toLowerCase() === target) ||
      m.slug.toLowerCase() === target,
  );
  if (!match || match.slug.toLowerCase() === row.slug.toLowerCase()) {
    return null;
  }
  return match.slug;
}

/**
 * Adapt a published CMS tour to the existing `PublicFeaturedTourCard` shape
 * consumed by `TourCard` (`FeaturedTourCards`, `ToursPopularCarousel`, `TourCardsSection`).
 * Maps active dynamic `tour_variations` when configured; never mislabels tour types as variations.
 * No prices are fabricated — `currency` and `price` are intentionally omitted.
 */
export function adaptPublishedTourToFeaturedCard(
  row: PublishedCmsTourRow,
  locale: string = "en",
): PublicFeaturedTourCard {
  const loc = normalizeLocale(locale);
  const title = resolveTranslationString({
    english: { title: row.title },
    translations: row.translations,
    locale: loc,
    field: "title",
    fallback: row.title,
  });

  const location = row.destination
    ? resolveTranslationString({
        english: { name: row.destination.name },
        translations: row.destination.translations,
        locale: loc,
        field: "name",
        fallback: row.destination.name,
      })
    : "Featured Destination";

  const { primaryImage } = resolveOrderedImages(row.media);

  const amenities = row.features
    .filter((f) => f.kind === "inclusion" || f.kind === "amenity")
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 4)
    .map((f) => ({
      icon: f.icon || "check_circle",
      label: resolveTranslationString({
        english: { name: f.name },
        translations: f.translations,
        locale: loc,
        field: "name",
        fallback: f.name,
      }),
    }));

  const showPriceBadge = row.showPriceBadge === true;
  const englishBadgeText = (row.priceBadgeText ?? "").trim();
  const priceBadgeText = resolveTranslationString({
    english: { price_badge_text: englishBadgeText },
    translations: row.translations,
    locale: loc,
    field: "price_badge_text",
    fallback: englishBadgeText,
  }).trim();

  const englishTooltip = (row.priceTooltip ?? "").trim();
  const priceTooltip = resolveTranslationString({
    english: { price_tooltip: englishTooltip },
    translations: row.translations,
    locale: loc,
    field: "price_tooltip",
    fallback: englishTooltip,
  }).trim();

  const activeVariations = resolveActiveStorefrontVariations(row.variations, loc);
  const groupMembers =
    row.variantGroup && row.variantGroup.members.length >= 2
      ? [...row.variantGroup.members].sort((a, b) => a.sortOrder - b.sortOrder)
      : [];

  const mockPresentation = {
    stars: 5,
    starRating: 4.9,
    score: 9.2,
    scoreLabel: "Excellent",
    instantBooking: true,
    showPriceBadge,
    showNewBadge: row.showNewBadge === true,
    priceBadgeText,
    priceTooltip,
    isMockMeta: true,
    isMockPricing: true,
  } as const;

  // Prefer independent Variant Group sibling tours when present (>= 2 published members)
  if (groupMembers.length >= 2) {
    const orderedForCard = [
      ...groupMembers.filter((m) => m.tourId === row.id),
      ...groupMembers.filter((m) => m.tourId !== row.id),
    ];

    return {
      id: row.slug,
      ...mockPresentation,
      variants: orderedForCard.map((m) => ({
        id: m.slug,
        label: resolveTranslationString({
          english: { pill_label: m.pillLabel },
          translations: m.pillTranslations,
          locale: loc,
          field: "pill_label",
          fallback: m.pillLabel,
        }),
        title: resolveTranslationString({
          english: { title: m.title },
          translations: m.titleTranslations,
          locale: loc,
          field: "title",
          fallback: m.title,
        }),
        location,
        image: m.imageUrl ?? primaryImage,
        amenities,
        cmsTourId: m.tourId,
        href: buildLocalizedPathname({
          pathnameWithoutLocale: `/tours/${m.slug}`,
          locale: loc,
        }),
      })),
    };
  }

  if (activeVariations.length > 0) {
    // Ensure the default active variation is first so TourCard selects it initially
    const orderedForCard = [
      ...activeVariations.filter((v) => v.isDefault),
      ...activeVariations.filter((v) => !v.isDefault),
    ];

    return {
      id: row.slug,
      ...mockPresentation,
      variants: orderedForCard.map((v) => ({
        id: v.slug,
        label: v.name,
        title,
        location,
        image: v.imageUrl ?? primaryImage,
        amenities,
        cmsTourId: row.id,
      })),
    };
  }

  return {
    id: row.slug,
    ...mockPresentation,
    variants: [
      {
        id: "default",
        label: "",
        title,
        location,
        image: primaryImage,
        amenities,
        cmsTourId: row.id,
      },
    ],
  };
}

/**
 * Adapt a published CMS tour to the existing `PublicTour` shape consumed by
 * `ToursSearchClient` and `TourResultCard`. Price fields are intentionally omitted.
 */
export function adaptPublishedTourToPublicTour(
  row: PublishedCmsTourRow,
  locale: string = "en",
): PublicTour {
  const loc = normalizeLocale(locale);
  const title = resolveTranslationString({
    english: { title: row.title },
    translations: row.translations,
    locale: loc,
    field: "title",
    fallback: row.title,
  });

  const description = resolveTranslationString({
    english: { short_description: row.shortDescription },
    translations: row.translations,
    locale: loc,
    field: "short_description",
    fallback: row.shortDescription,
  });

  const location = row.destination
    ? resolveTranslationString({
        english: { name: row.destination.name },
        translations: row.destination.translations,
        locale: loc,
        field: "name",
        fallback: row.destination.name,
      })
    : "Featured Destination";

  const { primaryImage, gallery } = resolveOrderedImages(row.media);
  const { durationDays, durationNights } = deriveDurationDaysAndNights(
    row.durationValue,
    row.durationUnit,
  );

  const inclusions = row.features
    .filter((f) => f.kind === "inclusion")
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((f) =>
      resolveTranslationString({
        english: { name: f.name },
        translations: f.translations,
        locale: loc,
        field: "name",
        fallback: f.name,
      }),
    );

  const exclusions = row.features
    .filter((f) => f.kind === "exclusion")
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((f) =>
      resolveTranslationString({
        english: { name: f.name },
        translations: f.translations,
        locale: loc,
        field: "name",
        fallback: f.name,
      }),
    );

  const showPriceBadge = row.showPriceBadge === true;
  const englishBadgeText = (row.priceBadgeText ?? "").trim();
  const priceBadgeText = resolveTranslationString({
    english: { price_badge_text: englishBadgeText },
    translations: row.translations,
    locale: loc,
    field: "price_badge_text",
    fallback: englishBadgeText,
  }).trim();

  const englishTooltip = (row.priceTooltip ?? "").trim();
  const priceTooltip = resolveTranslationString({
    english: { price_tooltip: englishTooltip },
    translations: row.translations,
    locale: loc,
    field: "price_tooltip",
    fallback: englishTooltip,
  }).trim();

  const variantLinks = resolvePublishedVariantLinks(row.variantGroup, loc);

  return {
    id: row.id,
    slug: row.slug,
    kind: "tour",
    title,
    destinationId: row.destination?.slug ?? "",
    location,
    category: toStorefrontCategory(row.category?.slug),
    categorySlug: row.category?.slug ?? undefined,
    image: primaryImage,
    gallery,
    description,
    durationDays,
    durationNights,
    inclusions,
    exclusions,
    itinerary: [],
    cancellationPolicy: "",
    maxAdults: 10,
    maxChildren: 6,
    featured: true,
    rating: 4.9,
    reviewCount: 120,
    showPriceBadge,
    showNewBadge: row.showNewBadge === true,
    priceBadgeText,
    priceTooltip,
    ...(variantLinks.length >= 2
      ? {
          variantLinks: variantLinks.map((v) => ({
            tourId: v.tourId,
            slug: v.slug,
            label: v.label,
            href: v.href,
            isPrimary: v.isPrimary,
          })),
        }
      : {}),
    isMockMeta: true,
    isMockPricing: true,
  };
}

/**
 * Adapt a full published CMS tour detail record into a price-free `PublicTour`,
 * sibling Variant Group links (preferred), and legacy variations fallback for `/tours/[slug]`.
 */
export function adaptPublishedTourToDetailModel(
  row: PublishedCmsTourDetailRow,
  locale: string = "en",
): {
  tour: PublicTour;
  variations: StorefrontTourVariation[];
  variantLinks: StorefrontVariantLink[];
} {
  const loc = normalizeLocale(locale);
  const base = adaptPublishedTourToPublicTour(row, loc);
  const fullDesc = resolveTranslationString({
    english: { full_description: row.fullDescription || row.shortDescription },
    translations: row.translations,
    locale: loc,
    field: "full_description",
    fallback: row.fullDescription || base.description,
  });

  const itinerary = [...row.itineraryDays]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.dayNumber - b.dayNumber)
    .map((day) => {
      const dayTitle = resolveTranslationString({
        english: { title: day.title },
        translations: day.translations,
        locale: loc,
        field: "title",
        fallback: day.title,
      });
      const dayDesc = resolveTranslationString({
        english: { description: day.description },
        translations: day.translations,
        locale: loc,
        field: "description",
        fallback: day.description,
      });
      const activities =
        day.activities.length > 0
          ? day.activities.map((act, idx) => ({
              title: act,
              description: idx === 0 ? dayDesc : "",
            }))
          : dayDesc
            ? [{ title: dayTitle, description: dayDesc }]
            : [];
      return {
        day: day.dayNumber,
        title: dayTitle,
        location: base.location,
        activities,
      };
    });

  const variantLinks = resolvePublishedVariantLinks(row.variantGroup, loc);
  const variations =
    variantLinks.length >= 2
      ? []
      : resolveActiveStorefrontVariations(row.variations, loc);

  return {
    tour: {
      ...base,
      description: fullDesc || base.description,
      itinerary,
      cancellationPolicy:
        row.cancellationPolicySummary || row.importantInfo || "",
    },
    variations,
    variantLinks,
  };
}

/**
 * Resolve per-tour SEO metadata (`seo_title` / `seo_description`) for a
 * published CMS tour (including independent sibling variants) in the requested
 * locale, falling back to the tour's own localized title and description.
 * Also reports which locales have a non-empty translated title for hreflang.
 */
export function resolvePublishedTourSeoMetadata(
  row: PublishedCmsTourDetailRow,
  locale: string = "en",
): {
  title: string;
  description: string;
  pathnameWithoutLocale: string;
  translationReadyLocales: string[];
} {
  const loc = normalizeLocale(locale);
  const adapted = adaptPublishedTourToDetailModel(row, loc);

  const rawSeoTitle = (row.seoTitle ?? "").trim();
  const resolvedSeoTitle = resolveTranslationString({
    english: { seo_title: rawSeoTitle },
    translations: row.translations,
    locale: loc,
    field: "seo_title",
    fallback: rawSeoTitle,
  }).trim();

  const rawSeoDescription = (row.seoDescription ?? "").trim();
  const resolvedSeoDescription = resolveTranslationString({
    english: { seo_description: rawSeoDescription },
    translations: row.translations,
    locale: loc,
    field: "seo_description",
    fallback: rawSeoDescription,
  }).trim();

  const readyLocales = new Set<string>(["en"]);
  for (const [code, fields] of Object.entries(row.translations ?? {})) {
    const normalizedCode = code.trim().toLowerCase();
    if (!normalizedCode || normalizedCode === "en") continue;
    const translatedTitle =
      typeof fields?.title === "string" ? fields.title.trim() : "";
    if (translatedTitle.length > 0) {
      readyLocales.add(normalizedCode);
    }
  }

  return {
    title: resolvedSeoTitle || adapted.tour.title,
    description:
      resolvedSeoDescription || adapted.tour.description.slice(0, 160),
    pathnameWithoutLocale: `/tours/${row.slug}`,
    translationReadyLocales: Array.from(readyLocales),
  };
}

function matchesDurationRange(days: number, duration?: string): boolean {
  if (!duration) return true;
  if (duration === "1") return days === 1;
  if (duration === "2-3") return days >= 2 && days <= 3;
  if (duration === "4-7") return days >= 4 && days <= 7;
  if (duration === "8-14") return days >= 8 && days <= 14;
  if (duration === "15+") return days >= 15;
  return true;
}

/**
 * Filter adapted published CMS tours by storefront search params (`destination`, `type`, `duration`, `name`, `durations`).
 * Empty/whitespace parameters are ignored; deferred date & guest parameters never exclude tours.
 */
export function filterPublishedCmsTours(
  tours: readonly PublicTour[],
  params: TourSearchParams,
): PublicTour[] {
  let list = [...tours];

  const dest = params.destination?.trim().toLowerCase() ?? "";
  if (dest) {
    list = list.filter(
      (t) =>
        t.destinationId.toLowerCase() === dest ||
        t.location.toLowerCase().includes(dest),
    );
  }

  const typeKey = params.type?.trim().toLowerCase() ?? "";
  if (typeKey && typeKey !== "all") {
    list = list.filter(
      (t) => (t.categorySlug ?? t.category).toLowerCase() === typeKey,
    );
  }

  const durationRange = params.duration?.trim() ?? "";
  if (durationRange) {
    list = list.filter((t) => matchesDurationRange(t.durationDays, durationRange));
  }

  const q = params.name?.trim().toLowerCase() ?? "";
  if (q) {
    list = list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.location.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }

  if (params.durations?.length) {
    const allowed = new Set(params.durations);
    list = list.filter((t) => allowed.has(t.durationDays));
  }

  return list;
}
