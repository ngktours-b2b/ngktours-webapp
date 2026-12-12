"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { CMS_DESTINATIONS_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageCmsDestinations } from "@/lib/cms/destinations-permissions";
import {
  DESTINATION_TRANSLATION_REGISTRY,
  isDestinationType,
  validateDestinationHierarchyNoCycle,
} from "@/lib/cms/tours-master-validation";
import { isValidSlug, toKebabSlug } from "@/lib/media/object-keys";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError, parseUuid } from "@/lib/validation/cms";
import { parseTranslationMap } from "@/lib/validation/translations";
import type { Json } from "@/types/database.types";
import type { CmsDestination } from "@/types/media";
import type { DestinationType } from "@/types/tours-master";
import type { TranslationMap } from "@/types/translations";

export type DestinationActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  destination?: CmsDestination | null;
};

function revalidateDestinationPaths() {
  revalidateTag(CMS_DESTINATIONS_CACHE_TAG, { expire: 0 });
  revalidatePath("/cmsadmin/dashboard/content/destinations");
  revalidatePath("/cmsadmin/dashboard/content/tours-master");
  revalidatePath("/cmsadmin/dashboard/settings/media-gallery");
  revalidatePath("/");
  revalidatePath("/destinations");
}

function parseTranslationsJson(raw: Json | null | undefined): TranslationMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: TranslationMap = {};
  for (const [locale, payload] of Object.entries(raw)) {
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      out[locale] = payload as Record<string, unknown>;
    }
  }
  return out;
}

function mergeTranslations(existing: TranslationMap, patch: TranslationMap): TranslationMap {
  const merged: TranslationMap = { ...existing };
  for (const [locale, payload] of Object.entries(patch)) {
    merged[locale] = {
      ...(merged[locale] ?? {}),
      ...payload,
    };
  }
  return merged;
}

function mapDestinationRow(row: {
  id: string;
  slug: string;
  name: string;
  country_code: string;
  is_active: boolean;
  sort_order: number;
  parent_id?: string | null;
  destination_type?: string | null;
  translations?: Json | null;
  cover_media_asset_id?: string | null;
}): CmsDestination {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    countryCode: row.country_code,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    parentId: row.parent_id ?? null,
    destinationType:
      row.destination_type && isDestinationType(row.destination_type)
        ? row.destination_type
        : "city",
    translations: parseTranslationsJson(row.translations),
    coverMediaAssetId: row.cover_media_asset_id ?? null,
  };
}

function parseDestinationFields(input: {
  name?: string | null;
  slug?: string | null;
  countryCode?: string | null;
  parentId?: string | null;
  destinationType?: string | null;
  translations?: unknown;
  coverMediaAssetId?: string | null;
  isActive?: boolean;
  sortOrder?: number;
}):
  | {
      ok: true;
      name: string;
      slug: string;
      countryCode: string;
      parentId: string | null;
      destinationType: DestinationType;
      translations: TranslationMap;
      coverMediaAssetId: string | null;
      isActive: boolean;
      sortOrder: number;
    }
  | { ok: false; error: string } {
  const name = input.name?.trim() ?? "";
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: "Destination name must be between 2 and 120 characters." };
  }

  const slugRaw = input.slug?.trim() || name;
  const slug = toKebabSlug(slugRaw, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Destination slug must be a valid kebab-case value." };
  }

  const countryCode = (input.countryCode ?? "").trim().toUpperCase();
  if (countryCode.length > 8) {
    return { ok: false, error: "Country code must be 8 characters or fewer." };
  }

  let parentId: string | null = null;
  if (input.parentId && input.parentId.trim() !== "") {
    const parsedParent = parseUuid(input.parentId, "Parent destination");
    if (!parsedParent.ok) return { ok: false, error: parsedParent.error };
    parentId = parsedParent.data;
  }

  const rawType = (input.destinationType ?? "city").trim().toLowerCase();
  if (!isDestinationType(rawType)) {
    return {
      ok: false,
      error: "Destination type must be country, region, city, or area.",
    };
  }

  let coverMediaAssetId: string | null = null;
  if (input.coverMediaAssetId && input.coverMediaAssetId.trim() !== "") {
    const parsedCover = parseUuid(input.coverMediaAssetId, "Cover media asset");
    if (!parsedCover.ok) return { ok: false, error: parsedCover.error };
    coverMediaAssetId = parsedCover.data;
  }

  const translations = parseTranslationMap(input.translations, {
    registry: DESTINATION_TRANSLATION_REGISTRY,
  });
  if (!translations.ok) {
    return { ok: false, error: translations.error };
  }

  const sortOrder =
    typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder)
      ? Math.trunc(input.sortOrder)
      : 100;

  return {
    ok: true,
    name,
    slug,
    countryCode,
    parentId,
    destinationType: rawType,
    translations: translations.data,
    coverMediaAssetId,
    isActive: input.isActive !== false,
    sortOrder,
  };
}

async function requireDestinationManager(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
      userId: string;
    }
  | { ok: false; state: DestinationActionState }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff || !canManageCmsDestinations(staff)) {
    return {
      ok: false,
      state: {
        ok: false,
        message: null,
        error: "You do not have permission to manage destinations.",
      },
    };
  }

  const limit = await enforceRateLimit({
    key: `cms:destinations:${staff.userId}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return {
      ok: false,
      state: {
        ok: false,
        message: null,
        error: "Too many destination changes. Please try again in a moment.",
      },
    };
  }

  return { ok: true, supabase, userId: staff.userId };
}

const DESTINATION_SELECT_COLUMNS =
  "id, slug, name, country_code, is_active, sort_order, parent_id, destination_type, translations, cover_media_asset_id";

export async function createCmsDestinationAction(input: {
  name: string;
  slug?: string;
  countryCode?: string;
  parentId?: string | null;
  destinationType?: DestinationType;
  translations?: TranslationMap;
  coverMediaAssetId?: string | null;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<DestinationActionState> {
  const gate = await requireDestinationManager();
  if (!gate.ok) return gate.state;

  const fields = parseDestinationFields(input);
  if (!fields.ok) {
    return { ok: false, message: null, error: fields.error };
  }

  const { data, error } = await gate.supabase
    .from("cms_destinations")
    .insert({
      name: fields.name,
      slug: fields.slug,
      country_code: fields.countryCode,
      parent_id: fields.parentId,
      destination_type: fields.destinationType,
      translations: fields.translations as Json,
      cover_media_asset_id: fields.coverMediaAssetId,
      is_active: fields.isActive,
      sort_order: fields.sortOrder,
    })
    .select(DESTINATION_SELECT_COLUMNS)
    .single();

  if (error || !data) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to create destination."),
    };
  }

  revalidateDestinationPaths();
  return {
    ok: true,
    message: "Destination created.",
    error: null,
    destination: mapDestinationRow(data),
  };
}

export async function updateCmsDestinationAction(input: {
  id: string;
  name: string;
  slug?: string;
  countryCode?: string;
  parentId?: string | null;
  destinationType?: DestinationType;
  translations?: TranslationMap;
  coverMediaAssetId?: string | null;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<DestinationActionState> {
  const gate = await requireDestinationManager();
  if (!gate.ok) return gate.state;

  const id = parseUuid(input.id, "Destination id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  const fields = parseDestinationFields(input);
  if (!fields.ok) {
    return { ok: false, message: null, error: fields.error };
  }

  // Load existing rows to validate parent-child cycle safety and preserve sibling locale translations.
  const { data: existingRows, error: loadErr } = await gate.supabase
    .from("cms_destinations")
    .select("id, parent_id, translations");

  if (loadErr) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(loadErr, "Unable to verify destination hierarchy."),
    };
  }

  const parentById = new Map<string, string | null>();
  let existingTranslations: TranslationMap = {};
  for (const row of existingRows ?? []) {
    parentById.set(row.id, row.parent_id ?? null);
    if (row.id === id.data) {
      existingTranslations = parseTranslationsJson(row.translations);
    }
  }

  const hierarchyCheck = validateDestinationHierarchyNoCycle(
    id.data,
    fields.parentId,
    parentById,
  );
  if (!hierarchyCheck.ok) {
    return { ok: false, message: null, error: hierarchyCheck.error };
  }

  const mergedTranslations = mergeTranslations(existingTranslations, fields.translations);

  const { data, error } = await gate.supabase
    .from("cms_destinations")
    .update({
      name: fields.name,
      slug: fields.slug,
      country_code: fields.countryCode,
      parent_id: fields.parentId,
      destination_type: fields.destinationType,
      translations: mergedTranslations as Json,
      cover_media_asset_id: fields.coverMediaAssetId,
      is_active: fields.isActive,
      sort_order: fields.sortOrder,
    })
    .eq("id", id.data)
    .select(DESTINATION_SELECT_COLUMNS)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to update destination."),
    };
  }

  if (!data) {
    return {
      ok: false,
      message: null,
      error: "Destination not found or you do not have permission to update it.",
    };
  }

  revalidateDestinationPaths();
  return {
    ok: true,
    message: "Destination updated.",
    error: null,
    destination: mapDestinationRow(data),
  };
}

export async function deleteCmsDestinationAction(input: {
  id: string;
}): Promise<DestinationActionState> {
  const gate = await requireDestinationManager();
  if (!gate.ok) return gate.state;

  const id = parseUuid(input.id, "Destination id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  const { data, error } = await gate.supabase
    .from("cms_destinations")
    .delete()
    .eq("id", id.data)
    .select("id, slug, name, country_code, is_active, sort_order")
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to delete destination."),
    };
  }

  if (!data) {
    return {
      ok: false,
      message: null,
      error: "Destination not found or you do not have permission to delete it.",
    };
  }

  revalidateDestinationPaths();
  return {
    ok: true,
    message: "Destination deleted.",
    error: null,
    destination: mapDestinationRow(data),
  };
}
