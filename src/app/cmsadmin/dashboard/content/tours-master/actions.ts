"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import {
  CMS_TOUR_MANAGER_SETTINGS_CACHE_TAG,
  CMS_TOUR_MASTER_CACHE_TAG,
  CMS_TOURS_CACHE_TAG,
} from "@/lib/cms/public-cache-tags";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadTourMasterDataAdmin } from "@/lib/cms/tours-master-loader";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import {
  isTourMasterEntity,
  validateCancellationPolicyInput,
  validateGuideLanguageInput,
  validatePickupLocationInput,
  validateServiceFeatureInput,
  validateTourTaxonomyInput,
} from "@/lib/cms/tours-master-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateTourCardReferencePaxTier } from "@/lib/tours/card-reference-price";
import { upsertTourManagerCardReferencePaxTier } from "@/lib/tours/tour-manager-settings";
import { mapSafeAdminError, parseUuid } from "@/lib/validation/cms";
import type { Json } from "@/types/database.types";
import type {
  ServiceFeatureKind,
  TourMasterDataBundle,
  TourMasterEntity,
  TourTaxonomyEntity,
} from "@/types/tours-master";
import type { TranslationMap } from "@/types/translations";

export type TourMasterActionResult = {
  ok: boolean;
  message: string | null;
  error: string | null;
  bundle?: TourMasterDataBundle;
};

export type TourCardReferencePaxTierActionResult = {
  ok: boolean;
  message: string | null;
  error: string | null;
  tourCardReferencePaxTier?: number;
  migrationPending?: boolean;
};

function revalidateTourManagerSettingsPaths() {
  revalidateTag(CMS_TOUR_MANAGER_SETTINGS_CACHE_TAG, { expire: 0 });
  revalidateTag(CMS_TOURS_CACHE_TAG, { expire: 0 });
  revalidatePath("/cmsadmin/dashboard/content/tours-master");
  revalidatePath("/");
  revalidatePath("/tours");
  revalidatePath("/tours/search");
}

function revalidateTourMasterPaths() {
  revalidateTag(CMS_TOUR_MASTER_CACHE_TAG, { expire: 0 });
  revalidatePath("/cmsadmin/dashboard/content/tours-master");
  revalidatePath("/");
  revalidatePath("/tours");
}

async function requireTourMasterManager(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; result: TourMasterActionResult }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff || !canManageCmsTourMasterData(staff)) {
    return {
      ok: false,
      result: {
        ok: false,
        message: null,
        error: "You do not have permission to manage tour master data.",
      },
    };
  }

  const limit = await enforceRateLimit({
    key: `cms:tours-master:${staff.userId}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return {
      ok: false,
      result: {
        ok: false,
        message: null,
        error: "Too many master-data updates. Please try again in a moment.",
      },
    };
  }

  return { ok: true, supabase };
}

export async function saveTourCardReferencePaxTierAction(input: {
  tourCardReferencePaxTier: number | string;
}): Promise<TourCardReferencePaxTierActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) {
    return { ok: false, message: null, error: gate.result.error };
  }

  const validated = validateTourCardReferencePaxTier(input.tourCardReferencePaxTier);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const saved = await upsertTourManagerCardReferencePaxTier(
    gate.supabase,
    validated.value,
  );
  if (!saved.ok) {
    return {
      ok: false,
      message: null,
      error: saved.error,
      migrationPending: saved.migrationPending,
    };
  }

  revalidateTourManagerSettingsPaths();
  return {
    ok: true,
    message: "Tour card reference pax tier saved.",
    error: null,
    tourCardReferencePaxTier: saved.settings.tourCardReferencePaxTier,
    migrationPending: saved.settings.migrationPending,
  };
}

export async function upsertTourTaxonomyAction(input: {
  entity: TourTaxonomyEntity;
  id?: string | null;
  slug?: string;
  name: string;
  icon?: string;
  translations?: TranslationMap;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  const validated = validateTourTaxonomyInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const v = validated.data;
  const { error } = await gate.supabase.rpc("admin_upsert_cms_tour_taxonomy", {
    p_entity: v.entity,
    p_id: v.id,
    p_slug: v.slug,
    p_name: v.name,
    p_icon: v.icon,
    p_translations: v.translations as Json,
    p_is_enabled: v.isEnabled,
    p_sort_order: v.sortOrder,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save record."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: v.id ? "Record updated." : "Record created.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function upsertServiceFeatureAction(input: {
  id?: string | null;
  kind: ServiceFeatureKind;
  slug?: string;
  name: string;
  icon?: string;
  translations?: TranslationMap;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  const validated = validateServiceFeatureInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const v = validated.data;
  const { error } = await gate.supabase.rpc("admin_upsert_cms_service_feature", {
    p_id: v.id,
    p_kind: v.kind,
    p_slug: v.slug,
    p_name: v.name,
    p_icon: v.icon,
    p_translations: v.translations as Json,
    p_is_enabled: v.isEnabled,
    p_sort_order: v.sortOrder,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save feature."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: v.id ? "Feature updated." : "Feature created.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function upsertCancellationPolicyAction(input: {
  id?: string | null;
  slug?: string;
  name: string;
  freeCancelHours?: number | string | null;
  isRefundable?: boolean;
  summary?: string;
  translations?: TranslationMap;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  const validated = validateCancellationPolicyInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const v = validated.data;
  const { error } = await gate.supabase.rpc("admin_upsert_cms_cancellation_policy", {
    p_id: v.id,
    p_slug: v.slug,
    p_name: v.name,
    p_free_cancel_hours: v.freeCancelHours,
    p_is_refundable: v.isRefundable,
    p_summary: v.summary,
    p_translations: v.translations as Json,
    p_is_enabled: v.isEnabled,
    p_sort_order: v.sortOrder,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save cancellation policy."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: v.id ? "Cancellation policy updated." : "Cancellation policy created.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function upsertGuideLanguageAction(input: {
  id?: string | null;
  code: string;
  name: string;
  nativeName?: string;
  translations?: TranslationMap;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  const validated = validateGuideLanguageInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const v = validated.data;
  const { error } = await gate.supabase.rpc("admin_upsert_cms_guide_language", {
    p_id: v.id,
    p_code: v.code,
    p_name: v.name,
    p_native_name: v.nativeName,
    p_translations: v.translations as Json,
    p_is_enabled: v.isEnabled,
    p_sort_order: v.sortOrder,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save guide language."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: v.id ? "Guide language updated." : "Guide language created.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function upsertPickupLocationAction(input: {
  id?: string | null;
  slug?: string;
  name: string;
  destinationId?: string | null;
  address?: string;
  instructions?: string;
  translations?: TranslationMap;
  isEnabled?: boolean;
  sortOrder?: number | string;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  const validated = validatePickupLocationInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const v = validated.data;
  const { error } = await gate.supabase.rpc("admin_upsert_cms_pickup_location", {
    p_id: v.id,
    p_slug: v.slug,
    p_name: v.name,
    p_destination_id: v.destinationId,
    p_address: v.address,
    p_instructions: v.instructions,
    p_translations: v.translations as Json,
    p_is_enabled: v.isEnabled,
    p_sort_order: v.sortOrder,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save pickup location."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: v.id ? "Pickup location updated." : "Pickup location created.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function setTourMasterEnabledAction(input: {
  entity: TourMasterEntity;
  id: string;
  isEnabled: boolean;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  if (!isTourMasterEntity(input.entity)) {
    return { ok: false, message: null, error: "Invalid master-data entity." };
  }
  const id = parseUuid(input.id, "Record id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  const { error } = await gate.supabase.rpc("admin_set_cms_tour_master_enabled", {
    p_entity: input.entity,
    p_id: id.data,
    p_is_enabled: Boolean(input.isEnabled),
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to update status."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: input.isEnabled ? "Record enabled." : "Record disabled.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function deleteTourMasterAction(input: {
  entity: TourMasterEntity;
  id: string;
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  if (!isTourMasterEntity(input.entity)) {
    return { ok: false, message: null, error: "Invalid master-data entity." };
  }
  const id = parseUuid(input.id, "Record id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  const { error } = await gate.supabase.rpc("admin_delete_cms_tour_master", {
    p_entity: input.entity,
    p_id: id.data,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(
        error,
        "Unable to delete record. It may be referenced by existing tours.",
      ),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: "Record deleted.",
    error: null,
    bundle: refreshed.data,
  };
}

export async function reorderTourMasterAction(input: {
  entity: TourMasterEntity;
  orderedIds: string[];
}): Promise<TourMasterActionResult> {
  const gate = await requireTourMasterManager();
  if (!gate.ok) return gate.result;

  if (!isTourMasterEntity(input.entity)) {
    return { ok: false, message: null, error: "Invalid master-data entity." };
  }
  if (!Array.isArray(input.orderedIds) || input.orderedIds.length === 0) {
    return { ok: false, message: null, error: "No records to reorder." };
  }

  const validatedIds: string[] = [];
  for (const rawId of input.orderedIds) {
    const parsed = parseUuid(rawId, "Record id");
    if (!parsed.ok) {
      return { ok: false, message: null, error: parsed.error };
    }
    validatedIds.push(parsed.data);
  }

  const { error } = await gate.supabase.rpc("admin_reorder_cms_tour_master", {
    p_entity: input.entity,
    p_ordered_ids: validatedIds,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to reorder records."),
    };
  }

  revalidateTourMasterPaths();
  const refreshed = await loadTourMasterDataAdmin(gate.supabase);
  return {
    ok: true,
    message: "Display order updated.",
    error: null,
    bundle: refreshed.data,
  };
}
