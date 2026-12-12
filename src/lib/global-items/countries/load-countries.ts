import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database.types";
import type {
  CmsGlobalCountry,
  GlobalCountriesLoadResult,
  PublicGlobalCountry,
} from "@/types/global-items";

export const CMS_GLOBAL_COUNTRIES_CACHE_TAG = "cms-global-countries";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isMigrationPendingError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    (message.includes("schema cache") && message.includes("could not find"))
  );
}

function parsePublicCountriesPayload(payload: Json | null): PublicGlobalCountry[] {
  if (!Array.isArray(payload)) return [];
  const list: PublicGlobalCountry[] = [];
  for (const item of payload) {
    const rec = asRecord(item);
    if (!rec) continue;
    const id = asString(rec.id);
    const codeAlpha2 = asString(rec.code_alpha2);
    const name = asString(rec.name);
    if (!id || !codeAlpha2 || !name) continue;
    list.push({
      id,
      codeAlpha2,
      codeAlpha3: asString(rec.code_alpha3),
      name,
      flagAsset: asString(rec.flag_asset),
      sortOrder: asNumber(rec.sort_order) ?? 1000,
    });
  }
  return list;
}

function parseAdminCountriesPayload(payload: Json | null): CmsGlobalCountry[] {
  if (!Array.isArray(payload)) return [];
  const list: CmsGlobalCountry[] = [];
  for (const item of payload) {
    const rec = asRecord(item);
    if (!rec) continue;
    const id = asString(rec.id);
    const codeAlpha2 = asString(rec.code_alpha2);
    const name = asString(rec.name);
    const isEnabled = asBoolean(rec.is_enabled);
    const createdAt = asString(rec.created_at);
    const updatedAt = asString(rec.updated_at);
    if (!id || !codeAlpha2 || !name || isEnabled === null || !createdAt || !updatedAt) {
      continue;
    }
    list.push({
      id,
      codeAlpha2,
      codeAlpha3: asString(rec.code_alpha3),
      name,
      flagAsset: asString(rec.flag_asset),
      isEnabled,
      sortOrder: asNumber(rec.sort_order) ?? 1000,
      createdAt,
      updatedAt,
      createdBy: asString(rec.created_by),
      updatedBy: asString(rec.updated_by),
    });
  }
  return list;
}

async function fetchPublicEnabledCountriesUncached(): Promise<
  GlobalCountriesLoadResult<PublicGlobalCountry>
> {
  const publicEnv = getOptionalSupabasePublicEnv();
  if (!publicEnv) {
    return { countries: [], migrationPending: true, error: null };
  }

  try {
    const client = createClient<Database>(
      publicEnv.supabaseUrl,
      publicEnv.supabaseAnonKey,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );

    const { data, error } = await client.rpc("public_list_enabled_global_countries");
    if (error) {
      if (isMigrationPendingError(error)) {
        return { countries: [], migrationPending: true, error: null };
      }
      return {
        countries: [],
        migrationPending: false,
        error: "Unable to load countries right now.",
      };
    }

    return {
      countries: parsePublicCountriesPayload(data),
      migrationPending: false,
      error: null,
    };
  } catch {
    return {
      countries: [],
      migrationPending: false,
      error: "Unable to load countries right now.",
    };
  }
}

const getCrossRequestEnabledCountries = unstable_cache(
  fetchPublicEnabledCountriesUncached,
  ["cms-global-countries-enabled-v1"],
  {
    revalidate: 300,
    tags: [CMS_GLOBAL_COUNTRIES_CACHE_TAG],
  },
);

/**
 * Load enabled countries for public storefront & CMS dropdowns.
 * Uses cross-request cache (`CMS_GLOBAL_COUNTRIES_CACHE_TAG`) + per-request memoization.
 */
export const loadEnabledGlobalCountries = cache(
  async (): Promise<GlobalCountriesLoadResult<PublicGlobalCountry>> => {
    return getCrossRequestEnabledCountries();
  },
);

/**
 * Load all countries (enabled + disabled) for the CMS Global Items admin page.
 * Always bypasses cross-request cache and runs under the caller's verified session.
 */
export async function loadCmsGlobalCountriesAdmin(
  supabase?: SupabaseClient<Database>,
): Promise<GlobalCountriesLoadResult<CmsGlobalCountry>> {
  if (!getOptionalSupabasePublicEnv()) {
    return { countries: [], migrationPending: true, error: null };
  }

  try {
    const client = supabase ?? (await createSupabaseServerClient());
    const { data, error } = await client.rpc("admin_list_cms_global_countries");
    if (error) {
      if (isMigrationPendingError(error)) {
        return { countries: [], migrationPending: true, error: null };
      }
      return {
        countries: [],
        migrationPending: false,
        error: "Unable to load countries for administration.",
      };
    }

    return {
      countries: parseAdminCountriesPayload(data),
      migrationPending: false,
      error: null,
    };
  } catch {
    return {
      countries: [],
      migrationPending: false,
      error: "Unable to load countries for administration.",
    };
  }
}

/**
 * Invalidate cached country lists after any CMS country mutation so storefront
 * and CMS dropdowns reflect updates immediately without redeployment.
 */
export function revalidateGlobalCountriesCache(): void {
  revalidateTag(CMS_GLOBAL_COUNTRIES_CACHE_TAG, { expire: 0 });
  revalidatePath("/cmsadmin/dashboard/global-items/countries");
  revalidatePath("/", "layout");
}
