import { validateServiceCode } from "@/lib/cms/service-code";
import { isValidSlug, toKebabSlug } from "@/lib/media/object-keys";
import { parseUuid, type ValidationResult } from "@/lib/validation/cms";
import { parseTranslationMap } from "@/lib/validation/translations";
import {
  TOUR_DURATION_UNITS,
  TOUR_PUBLICATION_STATUSES,
  type TourDurationUnit,
  type TourPublicationStatus,
} from "@/types/cms-tours";
import type { PublicLanguage } from "@/types/locales";
import type {
  TranslatableFieldRegistry,
  TranslationMap,
} from "@/types/translations";

export const TOUR_CONTENT_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour",
  fields: [
    {
      key: "title",
      label: "Tour Title",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 200,
    },
    {
      key: "short_description",
      label: "Short Description",
      input: "textarea",
      requiredForCompleteness: true,
      maxLength: 500,
    },
    {
      key: "full_description",
      label: "Full Description",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 20000,
    },
    {
      key: "highlights",
      label: "Highlights (one per line)",
      input: "string_list",
      requiredForCompleteness: false,
    },
    {
      key: "important_info",
      label: "Important Information",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 8000,
    },
    {
      key: "additional_info",
      label: "Additional Information",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 8000,
    },
    {
      key: "seo_title",
      label: "SEO Title",
      input: "text",
      requiredForCompleteness: false,
      maxLength: 160,
    },
    {
      key: "seo_description",
      label: "Meta Description",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 320,
    },
  ],
};

export const TOUR_PRICE_CARD_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour_price_card",
  fields: [
    {
      key: "price_badge_text",
      label: "Tour Card Badge Text",
      input: "text",
      requiredForCompleteness: false,
      maxLength: 60,
    },
    {
      key: "price_tooltip",
      label: "Price Info Tooltip",
      input: "text",
      requiredForCompleteness: false,
      maxLength: 160,
    },
  ],
};

const TOUR_ALL_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour",
  fields: [
    ...TOUR_CONTENT_TRANSLATION_REGISTRY.fields,
    ...TOUR_PRICE_CARD_TRANSLATION_REGISTRY.fields,
  ],
};

export const TOUR_ITINERARY_DAY_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour_itinerary_day",
  fields: [
    {
      key: "title",
      label: "Day Title",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 200,
    },
    {
      key: "description",
      label: "Day Description",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 8000,
    },
    {
      key: "activities",
      label: "Activities (one per line)",
      input: "string_list",
      requiredForCompleteness: false,
    },
  ],
};

export const TOUR_MEDIA_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour_media",
  fields: [
    {
      key: "alt_text",
      label: "Image Alt Text",
      input: "text",
      requiredForCompleteness: false,
      maxLength: 240,
    },
  ],
};

export const TOUR_VARIATION_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "cms_tour_variation",
  fields: [
    {
      key: "name",
      label: "Variation Name",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 120,
    },
    {
      key: "description",
      label: "Variation Description",
      input: "textarea",
      requiredForCompleteness: false,
      maxLength: 2000,
    },
  ],
};

export function isTourPublicationStatus(value: string): value is TourPublicationStatus {
  return (TOUR_PUBLICATION_STATUSES as readonly string[]).includes(value);
}

export function isTourDurationUnit(value: string): value is TourDurationUnit {
  return (TOUR_DURATION_UNITS as readonly string[]).includes(value);
}

/**
 * Ensure English (en) is canonical first and Spanish (es) is the first additional
 * language for the Tour Content Editor, while supporting any additional enabled CMS languages.
 */
export function normalizeTourEditorLanguages(
  languages: readonly PublicLanguage[],
): PublicLanguage[] {
  const byCode = new Map<string, PublicLanguage>();
  for (const lang of languages) {
    const code = lang.code.trim().toLowerCase();
    if (!code) continue;
    byCode.set(code, { ...lang, code });
  }

  const en: PublicLanguage = byCode.get("en") ?? {
    code: "en",
    name: "English",
    nativeName: "English",
    direction: "ltr",
    isDefault: true,
    sortOrder: 1,
  };
  const es: PublicLanguage = byCode.get("es") ?? {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    direction: "ltr",
    isDefault: false,
    sortOrder: 2,
  };

  const others = [...byCode.values()]
    .filter((l) => l.code !== "en" && l.code !== "es")
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));

  return [
    { ...en, sortOrder: 1 },
    { ...es, sortOrder: 2 },
    ...others.map((lang, idx) => ({ ...lang, sortOrder: idx + 3 })),
  ];
}

function parseOptionalUuid(
  value: string | null | undefined,
  label: string,
): ValidationResult<string | null> {
  if (value === null || value === undefined || value.trim() === "") {
    return { ok: true, data: null };
  }
  return parseUuid(value, label);
}

function parseUuidArray(
  values: readonly string[] | undefined,
  label: string,
  exclude?: string | null,
): ValidationResult<string[]> {
  if (!values || values.length === 0) {
    return { ok: true, data: [] };
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const parsed = parseUuid(raw, label);
    if (!parsed.ok) return parsed;
    if (exclude && parsed.data === exclude) continue;
    if (!seen.has(parsed.data)) {
      seen.add(parsed.data);
      out.push(parsed.data);
    }
  }
  return { ok: true, data: out };
}

function parseStringList(
  values: readonly string[] | undefined,
  maxItems: number,
  maxItemLength: number,
  label: string,
): ValidationResult<string[]> {
  if (!values || values.length === 0) {
    return { ok: true, data: [] };
  }
  const cleaned = values
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (cleaned.length > maxItems) {
    return { ok: false, error: `${label} cannot exceed ${maxItems} items.` };
  }
  for (const item of cleaned) {
    if (item.length > maxItemLength) {
      return {
        ok: false,
        error: `Each item in ${label} must be ${maxItemLength} characters or fewer.`,
      };
    }
  }
  return { ok: true, data: cleaned };
}

export type ValidatedTourItineraryDay = {
  id: string | null;
  day_number: number;
  title: string;
  description: string;
  activities: string[];
  translations: TranslationMap;
};

export type ValidatedTourMediaItem = {
  media_asset_id: string;
  is_primary: boolean;
  alt_text: string;
  translations: TranslationMap;
};

export type ValidatedTourVariation = {
  id: string | null;
  slug: string;
  name: string;
  description: string;
  media_asset_id: string | null;
  sort_order: number;
  is_active: boolean;
  is_default: boolean;
  translations: TranslationMap;
};

export type ValidatedTourSavePayload = {
  id: string | null;
  slug: string;
  service_code: string | null;
  title: string;
  destination_id: string | null;
  additional_destination_ids: string[];
  category_id: string | null;
  tour_type_id: string | null;
  cancellation_policy_id: string | null;
  theme_ids: string[];
  feature_ids: string[];
  guide_language_ids: string[];
  pickup_location_ids: string[];
  short_description: string;
  full_description: string;
  highlights: string[];
  duration_value: number | null;
  duration_unit: TourDurationUnit;
  important_info: string;
  additional_info: string;
  seo_title: string;
  seo_description: string;
  show_price_badge: boolean;
  show_new_badge: boolean;
  price_badge_text: string;
  price_tooltip: string;
  translations: TranslationMap;
  itinerary_days: ValidatedTourItineraryDay[];
  media: ValidatedTourMediaItem[];
  variations: ValidatedTourVariation[];
};

export type RawTourSaveInput = {
  id?: string | null;
  slug?: string | null;
  serviceCode?: string | null;
  title?: string | null;
  destinationId?: string | null;
  additionalDestinationIds?: string[];
  categoryId?: string | null;
  tourTypeId?: string | null;
  cancellationPolicyId?: string | null;
  themeIds?: string[];
  featureIds?: string[];
  guideLanguageIds?: string[];
  pickupLocationIds?: string[];
  shortDescription?: string | null;
  fullDescription?: string | null;
  highlights?: string[];
  durationValue?: number | string | null;
  durationUnit?: string | null;
  importantInfo?: string | null;
  additionalInfo?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  showPriceBadge?: boolean;
  showNewBadge?: boolean;
  priceBadgeText?: string | null;
  priceTooltip?: string | null;
  translations?: unknown;
  itineraryDays?: Array<{
    id?: string | null;
    title?: string | null;
    description?: string | null;
    activities?: string[];
    translations?: unknown;
  }>;
  media?: Array<{
    mediaAssetId?: string | null;
    isPrimary?: boolean;
    altText?: string | null;
    translations?: unknown;
  }>;
  variations?: Array<{
    id?: string | null;
    slug?: string | null;
    name?: string | null;
    description?: string | null;
    mediaAssetId?: string | null;
    isActive?: boolean;
    isDefault?: boolean;
    translations?: unknown;
  }>;
};

export function validateTourSaveInput(
  input: RawTourSaveInput,
): ValidationResult<ValidatedTourSavePayload> {
  const id = parseOptionalUuid(input.id, "Tour id");
  if (!id.ok) return id;

  const title = (input.title ?? "").trim();
  if (title.length < 2 || title.length > 200) {
    return { ok: false, error: "English tour title must be between 2 and 200 characters." };
  }

  const slug = toKebabSlug((input.slug ?? "").trim() || title, 120);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Tour slug must be a valid kebab-case value." };
  }

  const serviceCode = validateServiceCode(input.serviceCode);
  if (!serviceCode.ok) {
    return { ok: false, error: serviceCode.error };
  }

  const shortDescription = (input.shortDescription ?? "").trim();
  if (shortDescription.length > 500) {
    return { ok: false, error: "Short description must be 500 characters or fewer." };
  }

  const fullDescription = (input.fullDescription ?? "").trim();
  if (fullDescription.length > 20000) {
    return { ok: false, error: "Full description must be 20,000 characters or fewer." };
  }

  const highlights = parseStringList(input.highlights, 30, 240, "Highlights");
  if (!highlights.ok) return highlights;

  let durationValue: number | null = null;
  if (
    input.durationValue !== null &&
    input.durationValue !== undefined &&
    String(input.durationValue).trim() !== ""
  ) {
    const parsed =
      typeof input.durationValue === "number"
        ? input.durationValue
        : Number.parseInt(String(input.durationValue), 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 3650) {
      return { ok: false, error: "Duration value must be between 1 and 3650." };
    }
    durationValue = Math.trunc(parsed);
  }

  const unitRaw = (input.durationUnit ?? "hours").trim().toLowerCase() || "hours";
  if (!isTourDurationUnit(unitRaw)) {
    return { ok: false, error: "Duration unit must be minutes, hours, days, or nights." };
  }

  const importantInfo = (input.importantInfo ?? "").trim();
  if (importantInfo.length > 8000) {
    return { ok: false, error: "Important information must be 8,000 characters or fewer." };
  }

  const additionalInfo = (input.additionalInfo ?? "").trim();
  if (additionalInfo.length > 8000) {
    return { ok: false, error: "Additional information must be 8,000 characters or fewer." };
  }

  const seoTitle = (input.seoTitle ?? "").trim();
  if (seoTitle.length > 160) {
    return { ok: false, error: "SEO title must be 160 characters or fewer." };
  }

  const seoDescription = (input.seoDescription ?? "").trim();
  if (seoDescription.length > 320) {
    return { ok: false, error: "Meta description must be 320 characters or fewer." };
  }

  const showPriceBadge = input.showPriceBadge === true;
  const showNewBadge = input.showNewBadge === true;
  const priceBadgeText = (input.priceBadgeText ?? "").trim();
  if (priceBadgeText.length > 60) {
    return {
      ok: false,
      error: "Tour card badge text must be 60 characters or fewer.",
    };
  }
  const priceTooltip = (input.priceTooltip ?? "").trim();
  if (priceTooltip.length > 160) {
    return { ok: false, error: "Price tooltip must be 160 characters or fewer." };
  }

  const destinationId = parseOptionalUuid(input.destinationId, "Primary destination");
  if (!destinationId.ok) return destinationId;

  // Enforce primary/additional destination consistency: exclude primary from additional list
  const additionalDestinationIds = parseUuidArray(
    input.additionalDestinationIds,
    "Additional destination",
    destinationId.data,
  );
  if (!additionalDestinationIds.ok) return additionalDestinationIds;

  const categoryId = parseOptionalUuid(input.categoryId, "Category");
  if (!categoryId.ok) return categoryId;

  const tourTypeId = parseOptionalUuid(input.tourTypeId, "Tour type");
  if (!tourTypeId.ok) return tourTypeId;

  const cancellationPolicyId = parseOptionalUuid(
    input.cancellationPolicyId,
    "Cancellation policy",
  );
  if (!cancellationPolicyId.ok) return cancellationPolicyId;

  const themeIds = parseUuidArray(input.themeIds, "Theme");
  if (!themeIds.ok) return themeIds;

  const featureIds = parseUuidArray(input.featureIds, "Feature");
  if (!featureIds.ok) return featureIds;

  const guideLanguageIds = parseUuidArray(input.guideLanguageIds, "Guide language");
  if (!guideLanguageIds.ok) return guideLanguageIds;

  const pickupLocationIds = parseUuidArray(input.pickupLocationIds, "Pickup location");
  if (!pickupLocationIds.ok) return pickupLocationIds;

  const translations = parseTranslationMap(input.translations, {
    registry: TOUR_ALL_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) return translations;

  // Validate itinerary days (sequential 1..N ordering, flat per-day translations)
  const itineraryDays: ValidatedTourItineraryDay[] = [];
  if (input.itineraryDays && input.itineraryDays.length > 0) {
    if (input.itineraryDays.length > 60) {
      return { ok: false, error: "Itinerary cannot exceed 60 days." };
    }
    for (let i = 0; i < input.itineraryDays.length; i += 1) {
      const rawDay = input.itineraryDays[i];
      const dayId = parseOptionalUuid(rawDay.id, `Day ${i + 1} id`);
      if (!dayId.ok) return dayId;

      const dayTitle = (rawDay.title ?? "").trim();
      if (dayTitle.length < 1 || dayTitle.length > 200) {
        return {
          ok: false,
          error: `Itinerary Day ${i + 1} title must be between 1 and 200 characters.`,
        };
      }

      const dayDescription = (rawDay.description ?? "").trim();
      if (dayDescription.length > 8000) {
        return {
          ok: false,
          error: `Itinerary Day ${i + 1} description must be 8,000 characters or fewer.`,
        };
      }

      const dayActivities = parseStringList(
        rawDay.activities,
        30,
        240,
        `Day ${i + 1} activities`,
      );
      if (!dayActivities.ok) return dayActivities;

      const dayTranslations = parseTranslationMap(rawDay.translations, {
        registry: TOUR_ITINERARY_DAY_TRANSLATION_REGISTRY,
      });
      if (!dayTranslations.ok) {
        return {
          ok: false,
          error: `Day ${i + 1}: ${dayTranslations.error}`,
        };
      }

      itineraryDays.push({
        id: dayId.data,
        day_number: i + 1,
        title: dayTitle,
        description: dayDescription,
        activities: dayActivities.data,
        translations: dayTranslations.data,
      });
    }
  }

  // Validate tour media (deduplicated by asset id, single primary image)
  const media: ValidatedTourMediaItem[] = [];
  if (input.media && input.media.length > 0) {
    if (input.media.length > 40) {
      return { ok: false, error: "Tour gallery cannot exceed 40 images." };
    }
    const seenAssets = new Set<string>();
    let hasPrimary = false;
    for (let i = 0; i < input.media.length; i += 1) {
      const rawMedia = input.media[i];
      const assetId = parseUuid(rawMedia.mediaAssetId ?? null, `Gallery image ${i + 1}`);
      if (!assetId.ok) return assetId;
      if (seenAssets.has(assetId.data)) continue;
      seenAssets.add(assetId.data);

      const altText = (rawMedia.altText ?? "").trim();
      if (altText.length > 240) {
        return {
          ok: false,
          error: `Gallery image ${i + 1} alt text must be 240 characters or fewer.`,
        };
      }

      const mediaTranslations = parseTranslationMap(rawMedia.translations, {
        registry: TOUR_MEDIA_TRANSLATION_REGISTRY,
      });
      if (!mediaTranslations.ok) {
        return {
          ok: false,
          error: `Gallery image ${i + 1}: ${mediaTranslations.error}`,
        };
      }

      const isPrimary = !hasPrimary && Boolean(rawMedia.isPrimary);
      if (isPrimary) hasPrimary = true;

      media.push({
        media_asset_id: assetId.data,
        is_primary: isPrimary,
        alt_text: altText,
        translations: mediaTranslations.data,
      });
    }
    if (media.length > 0 && !hasPrimary) {
      media[0].is_primary = true;
    }
  }

  // Validate dynamic tour variations (no fixed enum; unique slugs per tour; >=1 active if any; single active default)
  const variations: ValidatedTourVariation[] = [];
  if (input.variations && input.variations.length > 0) {
    if (input.variations.length > 30) {
      return { ok: false, error: "A tour cannot exceed 30 variations." };
    }
    const seenSlugs = new Set<string>();
    let defaultAssigned = false;

    for (let i = 0; i < input.variations.length; i += 1) {
      const rawVar = input.variations[i];
      const varId = parseOptionalUuid(rawVar.id, `Variation ${i + 1} id`);
      if (!varId.ok) return varId;

      const varName = (rawVar.name ?? "").trim();
      if (varName.length < 1 || varName.length > 120) {
        return {
          ok: false,
          error: `Variation ${i + 1} English name must be between 1 and 120 characters.`,
        };
      }

      const varSlug = toKebabSlug((rawVar.slug ?? "").trim() || varName, 100);
      if (!isValidSlug(varSlug) || varSlug.length < 1) {
        return {
          ok: false,
          error: `Variation ${i + 1} slug must be a valid kebab-case value.`,
        };
      }
      if (seenSlugs.has(varSlug)) {
        return {
          ok: false,
          error: `Duplicate variation slug "${varSlug}". Each variation must have a unique slug within this tour.`,
        };
      }
      seenSlugs.add(varSlug);

      const varDescription = (rawVar.description ?? "").trim();
      if (varDescription.length > 2000) {
        return {
          ok: false,
          error: `Variation ${i + 1} description must be 2,000 characters or fewer.`,
        };
      }

      const varMediaId = parseOptionalUuid(
        rawVar.mediaAssetId,
        `Variation ${i + 1} thumbnail`,
      );
      if (!varMediaId.ok) return varMediaId;

      const varTranslations = parseTranslationMap(rawVar.translations, {
        registry: TOUR_VARIATION_TRANSLATION_REGISTRY,
      });
      if (!varTranslations.ok) {
        return {
          ok: false,
          error: `Variation ${i + 1}: ${varTranslations.error}`,
        };
      }

      const isActive = rawVar.isActive !== false;
      const isDefault = isActive && !defaultAssigned && Boolean(rawVar.isDefault);
      if (isDefault) defaultAssigned = true;

      variations.push({
        id: varId.data,
        slug: varSlug,
        name: varName,
        description: varDescription,
        media_asset_id: varMediaId.data,
        sort_order: (i + 1) * 10,
        is_active: isActive,
        is_default: isDefault,
        translations: varTranslations.data,
      });
    }

    const firstActiveIndex = variations.findIndex((v) => v.is_active);
    if (firstActiveIndex === -1) {
      return {
        ok: false,
        error: "At least one variation must be active when variations are configured.",
      };
    }
    if (!defaultAssigned) {
      variations[firstActiveIndex].is_default = true;
    }
  }

  return {
    ok: true,
    data: {
      id: id.data,
      slug,
      service_code: serviceCode.value,
      title,
      destination_id: destinationId.data,
      additional_destination_ids: additionalDestinationIds.data,
      category_id: categoryId.data,
      tour_type_id: tourTypeId.data,
      cancellation_policy_id: cancellationPolicyId.data,
      theme_ids: themeIds.data,
      feature_ids: featureIds.data,
      guide_language_ids: guideLanguageIds.data,
      pickup_location_ids: pickupLocationIds.data,
      short_description: shortDescription,
      full_description: fullDescription,
      highlights: highlights.data,
      duration_value: durationValue,
      duration_unit: unitRaw,
      important_info: importantInfo,
      additional_info: additionalInfo,
      seo_title: seoTitle,
      seo_description: seoDescription,
      show_price_badge: showPriceBadge,
      show_new_badge: showNewBadge,
      price_badge_text: priceBadgeText,
      price_tooltip: priceTooltip,
      translations: translations.data,
      itinerary_days: itineraryDays,
      media,
      variations,
    },
  };
}

/**
 * Publishing requires essential English content only.
 * Spanish (and any other locale) is optional and falls back to English.
 */
export function validateTourCanPublish(input: {
  title: string;
  slug: string;
  shortDescription: string;
  destinationId: string | null;
  categoryId: string | null;
  tourTypeId: string | null;
}): ValidationResult<true> {
  if (input.title.trim().length < 2) {
    return { ok: false, error: "English tour title is required before publishing." };
  }
  if (!isValidSlug(input.slug.trim())) {
    return { ok: false, error: "A valid slug is required before publishing." };
  }
  if (input.shortDescription.trim().length < 10) {
    return {
      ok: false,
      error: "English short description (at least 10 characters) is required before publishing.",
    };
  }
  if (!input.destinationId) {
    return { ok: false, error: "Primary destination is required before publishing." };
  }
  if (!input.categoryId) {
    return { ok: false, error: "Tour category is required before publishing." };
  }
  if (!input.tourTypeId) {
    return { ok: false, error: "Tour type is required before publishing." };
  }
  return { ok: true, data: true };
}

export const TOUR_VARIANT_PILL_TRANSLATION_REGISTRY: TranslatableFieldRegistry = {
  module: "tour_variant_group_member",
  fields: [
    {
      key: "pill_label",
      label: "Variant Pill Label",
      input: "text",
      requiredForCompleteness: true,
      maxLength: 80,
    },
  ],
};

export type RawTourVariantGroupMemberInput = {
  tourId?: string | null;
  pillLabel?: string | null;
  translations?: unknown;
  sortOrder?: number | null;
  isPrimary?: boolean;
};

export type RawTourVariantGroupSaveInput = {
  groupId?: string | null;
  name?: string | null;
  members?: RawTourVariantGroupMemberInput[];
};

export type ValidatedTourVariantGroupMember = {
  tour_id: string;
  pill_label: string;
  translations: TranslationMap;
  sort_order: number;
  is_primary: boolean;
};

export type ValidatedTourVariantGroupSavePayload = {
  group_id: string | null;
  name: string;
  members: ValidatedTourVariantGroupMember[];
};

export function validateTourVariantGroupSaveInput(
  input: RawTourVariantGroupSaveInput,
): ValidationResult<ValidatedTourVariantGroupSavePayload> {
  const groupIdRaw =
    typeof input.groupId === "string" && input.groupId.trim().length > 0
      ? input.groupId.trim()
      : null;
  if (groupIdRaw) {
    const parsedGroup = parseUuid(groupIdRaw, "Variant group id");
    if (!parsedGroup.ok) return parsedGroup;
  }

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length > 140) {
    return { ok: false, error: "Variant group name cannot exceed 140 characters." };
  }

  if (!Array.isArray(input.members) || input.members.length < 2) {
    return {
      ok: false,
      error: "A variant group must connect at least two independent tours.",
    };
  }
  if (input.members.length > 30) {
    return { ok: false, error: "A variant group cannot exceed 30 tours." };
  }

  const seenTourIds = new Set<string>();
  const members: ValidatedTourVariantGroupMember[] = [];
  let primaryCount = 0;

  for (let i = 0; i < input.members.length; i += 1) {
    const raw = input.members[i];
    const parsedTour = parseUuid(raw?.tourId ?? null, `Member #${i + 1} tour`);
    if (!parsedTour.ok) return parsedTour;

    if (seenTourIds.has(parsedTour.data)) {
      return {
        ok: false,
        error: "Each tour can only appear once in a variant group.",
      };
    }
    seenTourIds.add(parsedTour.data);

    const pillLabel =
      typeof raw?.pillLabel === "string" ? raw.pillLabel.trim() : "";
    if (pillLabel.length < 1 || pillLabel.length > 80) {
      return {
        ok: false,
        error: `Variant pill label #${i + 1} must be between 1 and 80 characters.`,
      };
    }

    const tr = parseTranslationMap(raw?.translations, {
      registry: TOUR_VARIANT_PILL_TRANSLATION_REGISTRY,
    });
    if (!tr.ok) {
      return { ok: false, error: `Variant pill #${i + 1}: ${tr.error}` };
    }

    const isPrimary = raw?.isPrimary === true;
    if (isPrimary) primaryCount += 1;

    members.push({
      tour_id: parsedTour.data,
      pill_label: pillLabel,
      translations: tr.data,
      sort_order:
        typeof raw?.sortOrder === "number" && Number.isFinite(raw.sortOrder)
          ? Math.max(0, Math.min(10000, Math.round(raw.sortOrder)))
          : (i + 1) * 10,
      is_primary: isPrimary,
    });
  }

  if (primaryCount !== 1) {
    return {
      ok: false,
      error: "Select exactly one primary tour for the variant group.",
    };
  }

  return {
    ok: true,
    data: {
      group_id: groupIdRaw,
      name,
      members,
    },
  };
}
