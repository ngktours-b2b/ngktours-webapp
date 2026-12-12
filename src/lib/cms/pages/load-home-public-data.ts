import "server-only";

import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { loadCmsDestinations } from "@/lib/cms/media";
import {
  CMS_DESTINATIONS_CACHE_TAG,
  CMS_TOUR_MASTER_CACHE_TAG,
} from "@/lib/cms/public-cache-tags";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database.types";
import type { CmsDestination } from "@/types/media";

export type PublicTourCategoryOption = {
  value: string;
  label: string;
};

/**
 * Cookie-independent public destinations list cached briefly across requests.
 * Invalidated immediately via `CMS_DESTINATIONS_CACHE_TAG`.
 */
const getCrossRequestPublicDestinations = unstable_cache(
  async (): Promise<CmsDestination[]> => {
    const env = getOptionalSupabasePublicEnv();
    if (!env) return [];
    const client = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const res = await loadCmsDestinations(client);
    return res.destinations;
  },
  ["cms-public-destinations-v1"],
  {
    revalidate: 60,
    tags: [CMS_DESTINATIONS_CACHE_TAG],
  },
);

export async function loadCachedPublicDestinations(): Promise<CmsDestination[]> {
  if (!getOptionalSupabasePublicEnv()) return [];
  try {
    return await getCrossRequestPublicDestinations();
  } catch {
    return [];
  }
}

/**
 * Cookie-independent enabled tour categories cached briefly across requests.
 * Invalidated immediately via `CMS_TOUR_MASTER_CACHE_TAG`.
 */
const getCrossRequestEnabledTourCategories = unstable_cache(
  async (): Promise<PublicTourCategoryOption[]> => {
    const env = getOptionalSupabasePublicEnv();
    if (!env) return [];
    const client = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client
      .from("cms_tour_categories")
      .select("slug, name")
      .eq("is_enabled", true)
      .order("sort_order", { ascending: true });
    if (error || !data) return [];
    return data.map((c) => ({
      value: c.slug,
      label: c.name,
    }));
  },
  ["cms-enabled-tour-categories-v1"],
  {
    revalidate: 60,
    tags: [CMS_TOUR_MASTER_CACHE_TAG],
  },
);

export async function loadCachedEnabledTourCategories(): Promise<
  PublicTourCategoryOption[]
> {
  if (!getOptionalSupabasePublicEnv()) return [];
  try {
    return await getCrossRequestEnabledTourCategories();
  } catch {
    return [];
  }
}
