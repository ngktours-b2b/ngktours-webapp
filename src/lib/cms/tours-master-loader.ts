import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import {
  emptyTourMasterDataBundle,
  type CmsCancellationPolicy,
  type CmsGuideLanguage,
  type CmsPickupLocation,
  type CmsServiceFeature,
  type CmsTourTaxonomyItem,
  type ServiceFeatureKind,
  type TourMasterDataBundle,
} from "@/types/tours-master";
import type { TranslationMap } from "@/types/translations";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown, fallback = true): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asNumber(value: unknown, fallback = 100): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asTranslations(value: unknown): TranslationMap {
  const rec = asRecord(value);
  if (!rec) return {};
  const result: TranslationMap = {};
  for (const [locale, payload] of Object.entries(rec)) {
    const inner = asRecord(payload);
    if (inner) {
      result[locale] = inner;
    }
  }
  return result;
}

function mapTaxonomyList(raw: unknown): CmsTourTaxonomyItem[] {
  if (!Array.isArray(raw)) return [];
  const list: CmsTourTaxonomyItem[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row || typeof row.id !== "string") continue;
    list.push({
      id: row.id,
      slug: asString(row.slug),
      name: asString(row.name),
      icon: asString(row.icon, "category"),
      translations: asTranslations(row.translations),
      isEnabled: asBoolean(row.is_enabled, true),
      sortOrder: asNumber(row.sort_order, 100),
      createdAt: asString(row.created_at),
      updatedAt: asString(row.updated_at),
    });
  }
  return list;
}

function mapFeatureList(raw: unknown): CmsServiceFeature[] {
  if (!Array.isArray(raw)) return [];
  const list: CmsServiceFeature[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row || typeof row.id !== "string") continue;
    const kindRaw = asString(row.kind, "inclusion");
    const kind: ServiceFeatureKind =
      kindRaw === "exclusion" || kindRaw === "amenity" ? kindRaw : "inclusion";
    list.push({
      id: row.id,
      kind,
      slug: asString(row.slug),
      name: asString(row.name),
      icon: asString(row.icon, "check_circle"),
      translations: asTranslations(row.translations),
      isEnabled: asBoolean(row.is_enabled, true),
      sortOrder: asNumber(row.sort_order, 100),
      createdAt: asString(row.created_at),
      updatedAt: asString(row.updated_at),
    });
  }
  return list;
}

function mapPolicyList(raw: unknown): CmsCancellationPolicy[] {
  if (!Array.isArray(raw)) return [];
  const list: CmsCancellationPolicy[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row || typeof row.id !== "string") continue;
    const hours =
      typeof row.free_cancel_hours === "number" && Number.isFinite(row.free_cancel_hours)
        ? row.free_cancel_hours
        : null;
    list.push({
      id: row.id,
      slug: asString(row.slug),
      name: asString(row.name),
      freeCancelHours: hours,
      isRefundable: asBoolean(row.is_refundable, true),
      summary: asString(row.summary),
      translations: asTranslations(row.translations),
      isEnabled: asBoolean(row.is_enabled, true),
      sortOrder: asNumber(row.sort_order, 100),
      createdAt: asString(row.created_at),
      updatedAt: asString(row.updated_at),
    });
  }
  return list;
}

function mapGuideLanguageList(raw: unknown): CmsGuideLanguage[] {
  if (!Array.isArray(raw)) return [];
  const list: CmsGuideLanguage[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row || typeof row.id !== "string") continue;
    list.push({
      id: row.id,
      code: asString(row.code),
      name: asString(row.name),
      nativeName: asString(row.native_name),
      translations: asTranslations(row.translations),
      isEnabled: asBoolean(row.is_enabled, true),
      sortOrder: asNumber(row.sort_order, 100),
      createdAt: asString(row.created_at),
      updatedAt: asString(row.updated_at),
    });
  }
  return list;
}

function mapPickupLocationList(raw: unknown): CmsPickupLocation[] {
  if (!Array.isArray(raw)) return [];
  const list: CmsPickupLocation[] = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row || typeof row.id !== "string") continue;
    list.push({
      id: row.id,
      slug: asString(row.slug),
      name: asString(row.name),
      destinationId: typeof row.destination_id === "string" ? row.destination_id : null,
      address: asString(row.address),
      instructions: asString(row.instructions),
      translations: asTranslations(row.translations),
      isEnabled: asBoolean(row.is_enabled, true),
      sortOrder: asNumber(row.sort_order, 100),
      createdAt: asString(row.created_at),
      updatedAt: asString(row.updated_at),
    });
  }
  return list;
}

export async function loadTourMasterDataAdmin(
  supabase: SupabaseClient<Database>,
): Promise<{ data: TourMasterDataBundle; migrationPending: boolean }> {
  const { data, error } = await supabase.rpc("admin_list_cms_tour_master_data");

  if (error || !data) {
    return { data: emptyTourMasterDataBundle(), migrationPending: true };
  }

  const root = asRecord(data);
  if (!root) {
    return { data: emptyTourMasterDataBundle(), migrationPending: true };
  }

  return {
    data: {
      categories: mapTaxonomyList(root.categories),
      types: mapTaxonomyList(root.types),
      themes: mapTaxonomyList(root.themes),
      features: mapFeatureList(root.features),
      cancellationPolicies: mapPolicyList(root.cancellationPolicies),
      guideLanguages: mapGuideLanguageList(root.guideLanguages),
      pickupLocations: mapPickupLocationList(root.pickupLocations),
    },
    migrationPending: false,
  };
}
