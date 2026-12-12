"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { CMS_SEARCH_FILTERS_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadCmsSearchFilterAdminSettings } from "@/lib/cms/search-filters/load-admin-settings";
import { canManageSearchFiltersSettings } from "@/lib/cms/search-filters-permissions";
import { validateSearchFilterConfig } from "@/lib/cms/search-filters/validate-search-filter-config";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError } from "@/lib/validation/cms";
import type { Json } from "@/types/database.types";
import type { SearchFilterConfig } from "@/types/search-filters";

export type SearchFiltersActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  draftConfig?: SearchFilterConfig;
  publishedConfig?: SearchFilterConfig;
  draftVersion?: number;
  draftUpdatedAt?: string | null;
  publishedAt?: string | null;
  migrationPending?: boolean;
};

const SETTINGS_PATH = "/cmsadmin/dashboard/settings/search-filters";

function fail(error: string): SearchFiltersActionState {
  return { ok: false, message: null, error };
}

function isMissingRpcError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = error.message ?? "";
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42883" ||
    code === "42P01" ||
    /could not find the function|does not exist/i.test(message)
  );
}

async function gateMutation(): Promise<
  | {
      ok: true;
      userId: string;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; state: SearchFiltersActionState }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!canManageSearchFiltersSettings(staff)) {
    return {
      ok: false,
      state: fail("You do not have permission to manage search filters."),
    };
  }

  const rate = await enforceRateLimit({
    key: `cms:search-filters:${staff!.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: "memory",
  });
  if (!rate.allowed) {
    return {
      ok: false,
      state: fail("Too many requests. Please wait a moment and try again."),
    };
  }

  return { ok: true, userId: staff!.userId, supabase };
}

async function reloadSuccess(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  message: string,
): Promise<SearchFiltersActionState> {
  const loaded = await loadCmsSearchFilterAdminSettings(supabase);
  revalidateTag(CMS_SEARCH_FILTERS_CACHE_TAG, { expire: 0 });
  revalidatePath(SETTINGS_PATH);
  revalidatePath("/");
  return {
    ok: true,
    message,
    error: null,
    draftConfig: loaded.draftConfig,
    publishedConfig: loaded.publishedConfig,
    draftVersion: loaded.draftVersion,
    draftUpdatedAt: loaded.draftUpdatedAt,
    publishedAt: loaded.publishedAt,
    migrationPending: loaded.migrationPending,
  };
}

function parseExpectedVersion(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1) {
    return raw;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    const parsed = Number.parseInt(raw, 10);
    if (parsed >= 1) return parsed;
  }
  return null;
}

export async function saveSearchFilterDraftAction(
  config: SearchFilterConfig,
  expectedDraftVersion: number,
): Promise<SearchFiltersActionState> {
  const gate = await gateMutation();
  if (!gate.ok) return gate.state;

  const version = parseExpectedVersion(expectedDraftVersion);
  if (version == null) {
    return fail("Draft version is required. Reload and try again.");
  }

  const validated = validateSearchFilterConfig(config);
  if (!validated.ok) {
    return fail(validated.error);
  }

  const { data, error } = await gate.supabase.rpc(
    "admin_save_cms_search_filter_draft",
    {
      p_config: validated.data as unknown as Json,
      p_expected_draft_version: version,
    },
  );

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "Search Filters settings are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(mapSafeAdminError(error, "Unable to save search filter draft."));
  }

  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    (data as { ok?: unknown }).ok === true
  ) {
    return reloadSuccess(gate.supabase, "Draft saved.");
  }

  return reloadSuccess(gate.supabase, "Draft saved.");
}

export async function publishSearchFilterSettingsAction(
  expectedDraftVersion: number,
): Promise<SearchFiltersActionState> {
  const gate = await gateMutation();
  if (!gate.ok) return gate.state;

  const version = parseExpectedVersion(expectedDraftVersion);
  if (version == null) {
    return fail("Draft version is required. Reload and try again.");
  }

  const { error } = await gate.supabase.rpc(
    "admin_publish_cms_search_filter_settings",
    {
      p_expected_draft_version: version,
    },
  );

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "Search Filters settings are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(
      mapSafeAdminError(error, "Unable to publish search filter settings."),
    );
  }

  return reloadSuccess(gate.supabase, "Search filters published.");
}

export async function saveAndPublishSearchFilterSettingsAction(
  config: SearchFilterConfig,
  expectedDraftVersion: number,
): Promise<SearchFiltersActionState> {
  const saved = await saveSearchFilterDraftAction(config, expectedDraftVersion);
  if (!saved.ok) return saved;

  const nextVersion = saved.draftVersion;
  if (nextVersion == null) {
    return fail("Draft saved, but version was missing. Reload and publish again.");
  }

  return publishSearchFilterSettingsAction(nextVersion);
}
