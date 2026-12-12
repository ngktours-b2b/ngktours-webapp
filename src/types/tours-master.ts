import type { TranslationMap } from "@/types/translations";

export const DESTINATION_TYPES = ["country", "region", "city", "area"] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

export const DESTINATION_TYPE_LABELS: Record<DestinationType, string> = {
  country: "Country",
  region: "Region",
  city: "City",
  area: "Area",
};

export const SERVICE_FEATURE_KINDS = [
  "inclusion",
  "exclusion",
  "amenity",
] as const;
export type ServiceFeatureKind = (typeof SERVICE_FEATURE_KINDS)[number];

export const SERVICE_FEATURE_KIND_LABELS: Record<ServiceFeatureKind, string> = {
  inclusion: "Inclusion",
  exclusion: "Exclusion",
  amenity: "Amenity / Facility",
};

export const TOUR_TAXONOMY_ENTITIES = ["category", "type", "theme"] as const;
export type TourTaxonomyEntity = (typeof TOUR_TAXONOMY_ENTITIES)[number];

export const TOUR_MASTER_ENTITIES = [
  "category",
  "type",
  "theme",
  "feature",
  "cancellation_policy",
  "guide_language",
  "pickup_location",
] as const;
export type TourMasterEntity = (typeof TOUR_MASTER_ENTITIES)[number];

export type CmsTourTaxonomyItem = {
  id: string;
  slug: string;
  name: string;
  icon: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CmsTourCategory = CmsTourTaxonomyItem;
export type CmsTourType = CmsTourTaxonomyItem;
export type CmsTourTheme = CmsTourTaxonomyItem;

export type CmsServiceFeature = {
  id: string;
  kind: ServiceFeatureKind;
  slug: string;
  name: string;
  icon: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CmsCancellationPolicy = {
  id: string;
  slug: string;
  name: string;
  freeCancelHours: number | null;
  isRefundable: boolean;
  summary: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CmsGuideLanguage = {
  id: string;
  code: string;
  name: string;
  nativeName: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CmsPickupLocation = {
  id: string;
  slug: string;
  name: string;
  destinationId: string | null;
  address: string;
  instructions: string;
  translations: TranslationMap;
  isEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type TourMasterDataBundle = {
  categories: CmsTourCategory[];
  types: CmsTourType[];
  themes: CmsTourTheme[];
  features: CmsServiceFeature[];
  cancellationPolicies: CmsCancellationPolicy[];
  guideLanguages: CmsGuideLanguage[];
  pickupLocations: CmsPickupLocation[];
};

export function emptyTourMasterDataBundle(): TourMasterDataBundle {
  return {
    categories: [],
    types: [],
    themes: [],
    features: [],
    cancellationPolicies: [],
    guideLanguages: [],
    pickupLocations: [],
  };
}
