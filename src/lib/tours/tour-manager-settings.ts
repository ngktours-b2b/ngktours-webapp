import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import {
  DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER,
  validateTourCardReferencePaxTier,
} from "@/lib/tours/card-reference-price";
import { mapSafeAdminError } from "@/lib/validation/cms";

export type TourManagerSettings = {
  tourCardReferencePaxTier: number;
  updatedAt: string | null;
  updatedBy: string | null;
  migrationPending: boolean;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST202" || error.code === "42883") {
    return true;
  }
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("cms_tour_manager_settings") ||
    msg.includes("admin_get_cms_tour_manager_settings") ||
    msg.includes("admin_upsert_cms_tour_manager_settings") ||
    msg.includes("could not find the function") ||
    msg.includes("does not exist")
  );
}

export async function loadTourManagerSettings(
  supabase: SupabaseClient<Database>,
): Promise<TourManagerSettings> {
  const { data, error } = await supabase.rpc("admin_get_cms_tour_manager_settings");
  if (error) {
    if (isMissingRelationError(error)) {
      return {
        tourCardReferencePaxTier: DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER,
        updatedAt: null,
        updatedBy: null,
        migrationPending: true,
      };
    }
    return {
      tourCardReferencePaxTier: DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER,
      updatedAt: null,
      updatedBy: null,
      migrationPending: true,
    };
  }

  const rec = asRecord(data);
  const tierRaw = rec?.tour_card_reference_pax_tier;
  const validated = validateTourCardReferencePaxTier(tierRaw);
  return {
    tourCardReferencePaxTier: validated.ok
      ? validated.value
      : DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER,
    updatedAt: typeof rec?.updated_at === "string" ? rec.updated_at : null,
    updatedBy: typeof rec?.updated_by === "string" ? rec.updated_by : null,
    migrationPending: false,
  };
}

export async function upsertTourManagerCardReferencePaxTier(
  supabase: SupabaseClient<Database>,
  paxTier: number,
): Promise<
  | { ok: true; settings: TourManagerSettings }
  | { ok: false; error: string; migrationPending?: boolean }
> {
  const validated = validateTourCardReferencePaxTier(paxTier);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const { data, error } = await supabase.rpc("admin_upsert_cms_tour_manager_settings", {
    p_tour_card_reference_pax_tier: validated.value,
  });

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        ok: false,
        error:
          "Tour Manager settings are not applied yet. Run the latest database-ngk-patch.sql in the Supabase SQL Editor.",
        migrationPending: true,
      };
    }
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to save Tour Card Reference Pax Tier."),
    };
  }

  const rec = asRecord(data);
  if (!rec || rec.ok !== true) {
    return { ok: false, error: "Unable to save Tour Card Reference Pax Tier." };
  }

  const tierValidated = validateTourCardReferencePaxTier(
    rec.tour_card_reference_pax_tier,
  );
  return {
    ok: true,
    settings: {
      tourCardReferencePaxTier: tierValidated.ok
        ? tierValidated.value
        : validated.value,
      updatedAt: typeof rec.updated_at === "string" ? rec.updated_at : null,
      updatedBy: typeof rec.updated_by === "string" ? rec.updated_by : null,
      migrationPending: false,
    },
  };
}
