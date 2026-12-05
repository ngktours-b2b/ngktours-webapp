import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { buildBrandSiteUrl, DEFAULT_BRANDING } from "@/lib/brand";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BrandingSettings } from "@/types/branding";
import type { Database } from "@/types/database.types";

export const CMS_BRANDING_CACHE_TAG = "cms-branding";

type BrandingRow = Database["public"]["Tables"]["cms_branding_settings"]["Row"];

function mapBrandingRow(row: BrandingRow): BrandingSettings {
  return {
    brandName: row.brand_name,
    brandTagline: row.brand_tagline,
    brandDomain: row.brand_domain,
    siteUrl: buildBrandSiteUrl(row.brand_domain),
    logoHeaderPath: row.logo_header_path,
    logoFooterPath: row.logo_footer_path,
    logoCmsPath: row.logo_cms_path,
    logoMarkPath: row.logo_mark_path,
    faviconPath: row.favicon_path,
    supportEmail: row.support_email,
    supportPhone: row.support_phone,
    supportAddress: row.support_address,
    socialFacebookUrl: row.social_facebook_url,
    socialInstagramUrl: row.social_instagram_url,
    socialTwitterUrl: row.social_twitter_url,
    socialYoutubeUrl: row.social_youtube_url,
    socialLinkedinUrl: row.social_linkedin_url,
    copyrightText: row.copyright_text,
    updatedAt: row.updated_at,
  };
}

async function readBrandingRow(
  client: SupabaseClient<Database>,
): Promise<{ branding: BrandingSettings; migrationPending: boolean }> {
  const { data, error } = await client
    .from("cms_branding_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    const code = error.code ?? "";
    const message = (error.message ?? "").toLowerCase();
    const migrationPending =
      code === "42P01" ||
      code === "PGRST205" ||
      code === "PGRST116" ||
      message.includes("cms_branding_settings") ||
      message.includes("schema cache") ||
      message.includes("does not exist");

    return { branding: DEFAULT_BRANDING, migrationPending };
  }

  if (!data) {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }

  return { branding: mapBrandingRow(data), migrationPending: false };
}

/**
 * Public branding read that does not depend on request cookies, so it can be
 * cross-request cached safely (table is public-read via RLS).
 */
async function loadPublicBrandingSettings(): Promise<{
  branding: BrandingSettings;
  migrationPending: boolean;
}> {
  const publicEnv = getOptionalSupabasePublicEnv();
  if (!publicEnv) {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }

  try {
    const client = createClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return await readBrandingRow(client);
  } catch {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }
}

const getCrossRequestBrandingSettings = unstable_cache(
  loadPublicBrandingSettings,
  ["cms-branding-settings-v1"],
  {
    revalidate: 120,
    tags: [CMS_BRANDING_CACHE_TAG],
  },
);

export async function loadBrandingSettings(
  supabase?: SupabaseClient<Database>,
): Promise<{ branding: BrandingSettings; migrationPending: boolean }> {
  if (!getOptionalSupabasePublicEnv()) {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }

  try {
    if (supabase) {
      return await readBrandingRow(supabase);
    }
    return await getCrossRequestBrandingSettings();
  } catch {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }
}

/**
 * Request-memoized branding load for CMS layouts/pages.
 * Uses a short cross-request cache so CMS soft-nav does not re-hit Supabase
 * for the same public branding singleton on every click.
 */
export const getCachedBrandingSettings = cache(async () => {
  return loadBrandingSettings();
});

/**
 * Fresh branding read for the branding editor (bypass cross-request cache).
 */
export async function loadFreshBrandingSettings(): Promise<{
  branding: BrandingSettings;
  migrationPending: boolean;
}> {
  if (!getOptionalSupabasePublicEnv()) {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }
  try {
    const client = await createSupabaseServerClient();
    return await readBrandingRow(client);
  } catch {
    return { branding: DEFAULT_BRANDING, migrationPending: false };
  }
}
