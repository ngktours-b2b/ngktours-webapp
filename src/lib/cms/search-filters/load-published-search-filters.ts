import "server-only";

import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { CMS_SEARCH_FILTERS_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getDefaultSearchFilterConfig } from "@/lib/cms/search-filters/default-config";
import { validateSearchFilterConfig } from "@/lib/cms/search-filters/validate-search-filter-config";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";
import type { SearchFilterConfig } from "@/types/search-filters";

export type PublishedSearchFilterSettings = {
  config: SearchFilterConfig;
  source: "database" | "fallback";
  migrationPending: boolean;
};

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

/**
 * Storefront loader — published config only (never draft).
 */
export async function loadPublishedSearchFilterSettings(
  supabase: SupabaseClient,
): Promise<PublishedSearchFilterSettings> {
  const fallback: PublishedSearchFilterSettings = {
    config: getDefaultSearchFilterConfig(),
    source: "fallback",
    migrationPending: false,
  };

  const { data, error } = await supabase.rpc(
    "public_get_published_search_filter_settings",
  );

  if (error) {
    if (isMissingRpcError(error)) {
      return { ...fallback, migrationPending: true };
    }
    return fallback;
  }

  if (!isPlainObject(data) || data.ok !== true) {
    return fallback;
  }

  const validated = validateSearchFilterConfig(data.published_config);
  if (!validated.ok) {
    return fallback;
  }

  return {
    config: validated.data,
    source: "database",
    migrationPending: false,
  };
}

export async function loadPublishedSearchFilterSettingsOptional(
  supabase: SupabaseClient | null,
): Promise<PublishedSearchFilterSettings> {
  if (!supabase) {
    return {
      config: getDefaultSearchFilterConfig(),
      source: "fallback",
      migrationPending: false,
    };
  }
  return loadPublishedSearchFilterSettings(supabase);
}

/**
 * Short-lived cross-request cache for genuinely public, cookie-independent
 * published search-filter settings. Invalidated immediately on CMS publish
 * via `CMS_SEARCH_FILTERS_CACHE_TAG`.
 */
const getCrossRequestPublishedSearchFilterSettings = unstable_cache(
  async (): Promise<PublishedSearchFilterSettings> => {
    const env = getOptionalSupabasePublicEnv();
    if (!env) {
      return {
        config: getDefaultSearchFilterConfig(),
        source: "fallback",
        migrationPending: false,
      };
    }
    const client = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return loadPublishedSearchFilterSettings(client);
  },
  ["cms-published-search-filters-v1"],
  {
    revalidate: 60,
    tags: [CMS_SEARCH_FILTERS_CACHE_TAG],
  },
);

export async function loadCachedPublishedSearchFilterSettings(): Promise<PublishedSearchFilterSettings> {
  return getCrossRequestPublishedSearchFilterSettings();
}
