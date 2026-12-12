import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { isTourDurationUnit, isTourPublicationStatus } from "@/lib/cms/tours-content-validation";
import { buildPublicMediaUrl } from "@/lib/media/media-url";
import { getR2RuntimeConfig } from "@/lib/media/r2-config";
import type {
  CmsTourEditorRecord,
  CmsTourItineraryDay,
  CmsTourListItem,
  CmsTourMediaItem,
  CmsTourVariantGroup,
  CmsTourVariantGroupMember,
  CmsTourVariantPickerOption,
  CmsTourVariation,
  TourDurationUnit,
  TourPublicationStatus,
} from "@/types/cms-tours";
import type { Database } from "@/types/database.types";
import type { TranslationMap } from "@/types/translations";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asTranslations(value: unknown): TranslationMap {
  const rec = asRecord(value);
  if (!rec) return {};
  const out: TranslationMap = {};
  for (const [locale, payload] of Object.entries(rec)) {
    const inner = asRecord(payload);
    if (inner) {
      out[locale] = inner;
    }
  }
  return out;
}

function getPublicMediaBase(): string {
  const cfg = getR2RuntimeConfig();
  return cfg.ok ? cfg.config.publicUrl : "";
}

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = error.message ?? "";
  return (
    code === "PGRST202" ||
    code === "42883" ||
    /could not find the function|does not exist/i.test(message)
  );
}

export function mapAdminVariantGroup(raw: unknown): CmsTourVariantGroup | null {
  const rec = asRecord(raw);
  if (!rec || typeof rec.id !== "string") return null;
  const members: CmsTourVariantGroupMember[] = Array.isArray(rec.members)
    ? rec.members
        .map((entry, idx): CmsTourVariantGroupMember | null => {
          const row = asRecord(entry);
          if (!row || typeof row.tourId !== "string") return null;
          const memberStatusRaw = asString(row.status, "draft");
          const memberStatus: TourPublicationStatus = isTourPublicationStatus(
            memberStatusRaw,
          )
            ? memberStatusRaw
            : "draft";
          return {
            id: asNullableString(row.id),
            tourId: row.tourId,
            slug: asString(row.slug),
            title: asString(row.title),
            status: memberStatus,
            pillLabel: asString(row.pillLabel),
            translations: asTranslations(row.translations),
            sortOrder:
              typeof row.sortOrder === "number" ? row.sortOrder : (idx + 1) * 10,
            isPrimary: Boolean(row.isPrimary),
            legacyVariationSlug: asNullableString(row.legacyVariationSlug),
          };
        })
        .filter((m): m is CmsTourVariantGroupMember => m !== null)
    : [];

  return {
    id: rec.id,
    name: asString(rec.name),
    members,
  };
}

export function mapAdminTourRecord(raw: unknown): CmsTourEditorRecord | null {
  const root = asRecord(raw);
  if (!root) return null;
  const tour = asRecord(root.tour);
  if (!tour || typeof tour.id !== "string") return null;

  const publicBase = getPublicMediaBase();
  const statusRaw = asString(tour.status, "draft");
  const status: TourPublicationStatus = isTourPublicationStatus(statusRaw)
    ? statusRaw
    : "draft";
  const unitRaw = asString(tour.duration_unit, "hours");
  const durationUnit: TourDurationUnit = isTourDurationUnit(unitRaw) ? unitRaw : "hours";

  const itineraryDays: CmsTourItineraryDay[] = Array.isArray(root.itineraryDays)
    ? root.itineraryDays
        .map((entry, idx): CmsTourItineraryDay | null => {
          const row = asRecord(entry);
          if (!row) return null;
          return {
            id: asNullableString(row.id),
            dayNumber:
              typeof row.day_number === "number" ? row.day_number : idx + 1,
            title: asString(row.title),
            description: asString(row.description),
            activities: asStringArray(row.activities),
            translations: asTranslations(row.translations),
            sortOrder:
              typeof row.sort_order === "number" ? row.sort_order : (idx + 1) * 10,
          };
        })
        .filter((d): d is CmsTourItineraryDay => d !== null)
    : [];

  const media: CmsTourMediaItem[] = Array.isArray(root.media)
    ? root.media
        .map((entry, idx): CmsTourMediaItem | null => {
          const row = asRecord(entry);
          if (!row || typeof row.media_asset_id !== "string") return null;
          const objectKey = asString(row.object_key);
          return {
            id: asNullableString(row.id),
            mediaAssetId: row.media_asset_id,
            isPrimary: Boolean(row.is_primary),
            altText: asString(row.alt_text),
            translations: asTranslations(row.translations),
            sortOrder:
              typeof row.sort_order === "number" ? row.sort_order : (idx + 1) * 10,
            objectKey,
            originalFilename: asString(row.original_filename),
            publicUrl: objectKey ? buildPublicMediaUrl(objectKey, publicBase) : "",
          };
        })
        .filter((m): m is CmsTourMediaItem => m !== null)
    : [];

  const variations: CmsTourVariation[] = Array.isArray(root.variations)
    ? root.variations
        .map((entry, idx): CmsTourVariation | null => {
          const row = asRecord(entry);
          if (!row) return null;
          const objectKey = asString(row.object_key);
          return {
            id: asNullableString(row.id),
            slug: asString(row.slug),
            name: asString(row.name),
            description: asString(row.description),
            mediaAssetId: asNullableString(row.media_asset_id),
            sortOrder:
              typeof row.sort_order === "number" ? row.sort_order : (idx + 1) * 10,
            isActive: row.is_active !== false,
            isDefault: Boolean(row.is_default),
            translations: asTranslations(row.translations),
            objectKey,
            originalFilename: asString(row.original_filename),
            publicUrl: objectKey ? buildPublicMediaUrl(objectKey, publicBase) : "",
          };
        })
        .filter((v): v is CmsTourVariation => v !== null)
    : [];

  return {
    id: tour.id,
    slug: asString(tour.slug),
    serviceCode: asNullableString(tour.service_code),
    title: asString(tour.title),
    status,
    destinationId: asNullableString(tour.destination_id),
    additionalDestinationIds: asStringArray(root.additionalDestinationIds),
    categoryId: asNullableString(tour.category_id),
    tourTypeId: asNullableString(tour.tour_type_id),
    cancellationPolicyId: asNullableString(tour.cancellation_policy_id),
    themeIds: asStringArray(root.themeIds),
    featureIds: asStringArray(root.featureIds),
    guideLanguageIds: asStringArray(root.guideLanguageIds),
    pickupLocationIds: asStringArray(root.pickupLocationIds),
    shortDescription: asString(tour.short_description),
    fullDescription: asString(tour.full_description),
    highlights: asStringArray(tour.highlights),
    durationValue: asNullableNumber(tour.duration_value),
    durationUnit,
    importantInfo: asString(tour.important_info),
    additionalInfo: asString(tour.additional_info),
    seoTitle: asString(tour.seo_title),
    seoDescription: asString(tour.seo_description),
    showPriceBadge: tour.show_price_badge === true,
    showNewBadge: tour.show_new_badge === true,
    priceBadgeText: asString(tour.price_badge_text),
    priceTooltip: asString(tour.price_tooltip),
    translations: asTranslations(tour.translations),
    itineraryDays,
    media,
    variations,
    variantGroup: mapAdminVariantGroup(root.variantGroup),
    publishedAt: asNullableString(tour.published_at),
    createdAt: asNullableString(tour.created_at),
    updatedAt: asNullableString(tour.updated_at),
  };
}

export async function loadCmsToursList(
  supabase: SupabaseClient<Database>,
  filters: { search?: string; status?: string } = {},
): Promise<{ tours: CmsTourListItem[]; migrationPending: boolean }> {
  const { data, error } = await supabase.rpc("admin_list_cms_tours", {
    p_search: filters.search?.trim() || null,
    p_status:
      filters.status && filters.status !== "all" ? filters.status : null,
  });

  if (error) {
    return { tours: [], migrationPending: isMissingRpcError(error) || true };
  }

  const publicBase = getPublicMediaBase();
  const list: CmsTourListItem[] = Array.isArray(data)
    ? data
        .map((entry): CmsTourListItem | null => {
          const row = asRecord(entry);
          if (!row || typeof row.id !== "string") return null;
          const statusRaw = asString(row.status, "draft");
          const status: TourPublicationStatus = isTourPublicationStatus(statusRaw)
            ? statusRaw
            : "draft";
          const unitRaw = asString(row.duration_unit, "hours");
          const durationUnit: TourDurationUnit = isTourDurationUnit(unitRaw)
            ? unitRaw
            : "hours";
          const objectKey = asNullableString(row.primary_media_object_key);
          return {
            id: row.id,
            slug: asString(row.slug),
            title: asString(row.title),
            status,
            destinationId: asNullableString(row.destination_id),
            destinationName: asNullableString(row.destination_name),
            categoryId: asNullableString(row.category_id),
            categoryName: asNullableString(row.category_name),
            tourTypeId: asNullableString(row.tour_type_id),
            tourTypeName: asNullableString(row.tour_type_name),
            durationValue: asNullableNumber(row.duration_value),
            durationUnit,
            primaryImageUrl: objectKey
              ? buildPublicMediaUrl(objectKey, publicBase)
              : null,
            translations: asTranslations(row.translations),
            publishedAt: asNullableString(row.published_at),
            createdAt: asString(row.created_at),
            updatedAt: asString(row.updated_at),
          };
        })
        .filter((item): item is CmsTourListItem => item !== null)
    : [];

  return { tours: list, migrationPending: false };
}

export async function loadCmsTourById(
  supabase: SupabaseClient<Database>,
  id: string,
): Promise<{ tour: CmsTourEditorRecord | null; migrationPending: boolean }> {
  const { data, error } = await supabase.rpc("admin_get_cms_tour", {
    p_id: id,
  });

  if (error) {
    return { tour: null, migrationPending: isMissingRpcError(error) };
  }

  return { tour: mapAdminTourRecord(data), migrationPending: false };
}

export async function loadCmsToursForVariantPicker(
  supabase: SupabaseClient<Database>,
): Promise<{
  tours: CmsTourVariantPickerOption[];
  variantGroupMigrationPending: boolean;
}> {
  const { data, error } = await supabase.rpc(
    "admin_list_cms_tours_for_variant_picker",
  );

  if (error) {
    return {
      tours: [],
      variantGroupMigrationPending: isMissingRpcError(error),
    };
  }

  const tours: CmsTourVariantPickerOption[] = Array.isArray(data)
    ? data
        .map((entry): CmsTourVariantPickerOption | null => {
          const row = asRecord(entry);
          if (!row || typeof row.id !== "string") return null;
          const statusRaw = asString(row.status, "draft");
          const status: TourPublicationStatus = isTourPublicationStatus(statusRaw)
            ? statusRaw
            : "draft";
          return {
            id: row.id,
            slug: asString(row.slug),
            title: asString(row.title),
            status,
            variantGroupId: asNullableString(row.variantGroupId),
            variantGroupName: asString(row.variantGroupName),
            isPrimary: Boolean(row.isPrimary),
          };
        })
        .filter((item): item is CmsTourVariantPickerOption => item !== null)
    : [];

  return { tours, variantGroupMigrationPending: false };
}
