import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { CMS_PAGES_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { defaultSectionsForSlug } from "@/lib/cms/pages/default-layouts";
import { validatePageSections } from "@/lib/cms/pages/validate-page-sections";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database.types";
import type {
  CmsPageKind,
  CmsPageContextType,
  CmsPageSection,
} from "@/types/cms-pages";

export type PublishedPageLayout = {
  slug: string;
  title: string;
  pageKind: CmsPageKind;
  contextType: CmsPageContextType | null;
  sections: CmsPageSection[];
  source: "database" | "fallback";
  migrationPending: boolean;
};

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export async function loadPublishedPageLayout(
  supabase: SupabaseClient<Database>,
  slug: string,
): Promise<PublishedPageLayout> {
  const fallbackSections = defaultSectionsForSlug(slug) ?? [];
  const fallback: PublishedPageLayout = {
    slug,
    title: slug,
    pageKind: slug === "destination-detail" ? "dynamic_template" : "standard",
    contextType: slug === "destination-detail" ? "destination" : null,
    sections: fallbackSections,
    source: "fallback",
    migrationPending: false,
  };

  const { data, error } = await supabase.rpc("public_get_published_page_layout", {
    p_slug: slug,
  });

  if (error) {
    const code = typeof error.code === "string" ? error.code : "";
    const message = error.message ?? "";
    const details = typeof error.details === "string" ? error.details : null;
    const missing =
      code === "PGRST202" ||
      code === "42883" ||
      /could not find the function|does not exist/i.test(message);
    if (missing) {
      return { ...fallback, migrationPending: true };
    }
    console.error("[loadPublishedPageLayout] Supabase RPC error", {
      operation: "public_get_published_page_layout",
      slug,
      code,
      message,
      details,
    });
    throw new Error("Unable to load published page layout.");
  }

  const payload = asObject(data);
  if (!payload || payload.ok === false) {
    return fallback;
  }

  const validated = validatePageSections(payload.published_sections);
  if (!validated.ok) {
    return fallback;
  }

  const pageKind =
    payload.page_kind === "dynamic_template" ? "dynamic_template" : "standard";
  const contextType =
    payload.context_type === "destination" ? "destination" : null;

  return {
    slug: typeof payload.slug === "string" ? payload.slug : slug,
    title: typeof payload.title === "string" ? payload.title : slug,
    pageKind,
    contextType,
    sections: validated.sections,
    source: "database",
    migrationPending: false,
  };
}

/**
 * Short-lived cross-request cache for genuinely public, cookie-independent
 * published page layouts. Invalidated immediately on CMS page publish/update
 * via `CMS_PAGES_CACHE_TAG`. Genuine DB errors throw and are never cached.
 */
const getCrossRequestPublishedPageLayout = unstable_cache(
  async (slug: string): Promise<PublishedPageLayout> => {
    const env = getOptionalSupabasePublicEnv();
    if (!env) {
      return {
        slug,
        title: slug,
        pageKind: slug === "destination-detail" ? "dynamic_template" : "standard",
        contextType: slug === "destination-detail" ? "destination" : null,
        sections: defaultSectionsForSlug(slug) ?? [],
        source: "fallback",
        migrationPending: false,
      };
    }
    const client = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return loadPublishedPageLayout(client, slug);
  },
  ["cms-published-page-layout-v1"],
  {
    revalidate: 60,
    tags: [CMS_PAGES_CACHE_TAG],
  },
);

export async function loadCachedPublishedPageLayout(
  slug: string,
): Promise<PublishedPageLayout> {
  return getCrossRequestPublishedPageLayout(slug);
}
