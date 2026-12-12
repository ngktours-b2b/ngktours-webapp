import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { CMS_TYPOGRAPHY_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { resolveTypographySettingsWithFallback } from "@/lib/cms/typography-validation";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";
import {
  DEFAULT_TYPOGRAPHY_SETTINGS,
  type TypographySettingsResult,
} from "@/types/typography";

function isMissingRelationError(error: {
  code?: string | null;
  message?: string | null;
}): boolean {
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    (message.includes("schema cache") && message.includes("could not find"))
  );
}

async function readTypographyRow(
  client: SupabaseClient<Database>,
): Promise<TypographySettingsResult> {
  const { data, error } = await client
    .from("cms_typography_settings")
    .select("storefront_config, cms_config, updated_at, updated_by")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        settings: DEFAULT_TYPOGRAPHY_SETTINGS,
        migrationPending: true,
        error: null,
      };
    }
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: "Unable to load typography settings.",
    };
  }

  return {
    settings: resolveTypographySettingsWithFallback(data),
    migrationPending: false,
    error: null,
  };
}

/**
 * Public typography read that does not depend on request cookies, so it can be
 * cross-request cached safely (table is public-read via RLS).
 */
async function loadPublicTypographySettings(): Promise<TypographySettingsResult> {
  const publicEnv = getOptionalSupabasePublicEnv();
  if (!publicEnv) {
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: null,
    };
  }

  try {
    const client = createClient<Database>(
      publicEnv.supabaseUrl,
      publicEnv.supabaseAnonKey,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    return await readTypographyRow(client);
  } catch {
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: "Unable to load typography settings.",
    };
  }
}

const getCrossRequestTypographySettings = unstable_cache(
  loadPublicTypographySettings,
  ["cms-typography-settings-v1"],
  {
    revalidate: 60,
    tags: [CMS_TYPOGRAPHY_CACHE_TAG],
  },
);

export async function loadTypographySettings(
  supabase?: SupabaseClient<Database>,
): Promise<TypographySettingsResult> {
  if (!getOptionalSupabasePublicEnv()) {
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: null,
    };
  }

  try {
    if (supabase) {
      return await readTypographyRow(supabase);
    }
    return await getCrossRequestTypographySettings();
  } catch {
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: "Unable to load typography settings.",
    };
  }
}

/**
 * Request-memoized typography load for storefront and CMS layouts.
 * Shares the single cross-request cache entry across soft navigations.
 */
export const getCachedTypographySettings = cache(async () => {
  return loadTypographySettings();
});

/**
 * Fresh typography read for future CMS settings editor (bypasses cross-request cache).
 */
export async function loadFreshTypographySettings(): Promise<TypographySettingsResult> {
  if (!getOptionalSupabasePublicEnv()) {
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: null,
    };
  }

  try {
    const client = await createSupabaseServerClient();
    return await readTypographyRow(client);
  } catch {
    return {
      settings: DEFAULT_TYPOGRAPHY_SETTINGS,
      migrationPending: false,
      error: "Unable to load typography settings.",
    };
  }
}
