import type { TranslationMap } from "@/types/translations";

export const TOUR_PUBLICATION_STATUSES = [
  "draft",
  "published",
  "archived",
] as const;
export type TourPublicationStatus = (typeof TOUR_PUBLICATION_STATUSES)[number];

export const TOUR_DURATION_UNITS = [
  "minutes",
  "hours",
  "days",
  "nights",
] as const;
export type TourDurationUnit = (typeof TOUR_DURATION_UNITS)[number];

export const TOUR_DURATION_UNIT_LABELS: Record<TourDurationUnit, string> = {
  minutes: "Minutes",
  hours: "Hours",
  days: "Days",
  nights: "Nights",
};

export type CmsTourListItem = {
  id: string;
  slug: string;
  title: string;
  status: TourPublicationStatus;
  destinationId: string | null;
  destinationName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  tourTypeId: string | null;
  tourTypeName: string | null;
  durationValue: number | null;
  durationUnit: TourDurationUnit;
  primaryImageUrl: string | null;
  translations: TranslationMap;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CmsTourItineraryDay = {
  id: string | null;
  dayNumber: number;
  title: string;
  description: string;
  activities: string[];
  translations: TranslationMap;
  sortOrder: number;
};

export type CmsTourMediaItem = {
  id: string | null;
  mediaAssetId: string;
  isPrimary: boolean;
  altText: string;
  translations: TranslationMap;
  sortOrder: number;
  objectKey: string;
  originalFilename: string;
  publicUrl: string;
};

export type CmsTourVariation = {
  id: string | null;
  slug: string;
  name: string;
  description: string;
  mediaAssetId: string | null;
  sortOrder: number;
  isActive: boolean;
  isDefault: boolean;
  translations: TranslationMap;
  objectKey: string;
  originalFilename: string;
  publicUrl: string;
};

export type CmsTourEditorRecord = {
  id: string | null;
  slug: string;
  serviceCode: string | null;
  title: string;
  status: TourPublicationStatus;
  destinationId: string | null;
  additionalDestinationIds: string[];
  categoryId: string | null;
  tourTypeId: string | null;
  cancellationPolicyId: string | null;
  themeIds: string[];
  featureIds: string[];
  guideLanguageIds: string[];
  pickupLocationIds: string[];
  shortDescription: string;
  fullDescription: string;
  highlights: string[];
  durationValue: number | null;
  durationUnit: TourDurationUnit;
  importantInfo: string;
  additionalInfo: string;
  seoTitle: string;
  seoDescription: string;
  showPriceBadge: boolean;
  showNewBadge: boolean;
  priceBadgeText: string;
  priceTooltip: string;
  translations: TranslationMap;
  itineraryDays: CmsTourItineraryDay[];
  media: CmsTourMediaItem[];
  variations: CmsTourVariation[];
  variantGroup: CmsTourVariantGroup | null;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type CmsTourVariantGroupMember = {
  id: string | null;
  tourId: string;
  slug: string;
  title: string;
  status: TourPublicationStatus;
  pillLabel: string;
  translations: TranslationMap;
  sortOrder: number;
  isPrimary: boolean;
  legacyVariationSlug?: string | null;
};

export type CmsTourVariantGroup = {
  id: string | null;
  name: string;
  members: CmsTourVariantGroupMember[];
};

export type CmsTourVariantPickerOption = {
  id: string;
  slug: string;
  title: string;
  status: TourPublicationStatus;
  variantGroupId: string | null;
  variantGroupName: string;
  isPrimary: boolean;
};

export function emptyCmsTourEditorRecord(): CmsTourEditorRecord {
  return {
    id: null,
    slug: "",
    serviceCode: null,
    title: "",
    status: "draft",
    destinationId: null,
    additionalDestinationIds: [],
    categoryId: null,
    tourTypeId: null,
    cancellationPolicyId: null,
    themeIds: [],
    featureIds: [],
    guideLanguageIds: [],
    pickupLocationIds: [],
    shortDescription: "",
    fullDescription: "",
    highlights: [],
    durationValue: null,
    durationUnit: "hours",
    importantInfo: "",
    additionalInfo: "",
    seoTitle: "",
    seoDescription: "",
    showPriceBadge: false,
    showNewBadge: false,
    priceBadgeText: "",
    priceTooltip: "",
    translations: {},
    itineraryDays: [],
    media: [],
    variations: [],
    variantGroup: null,
    publishedAt: null,
    createdAt: null,
    updatedAt: null,
  };
}
