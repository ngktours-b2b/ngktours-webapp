import "server-only";

import { getDefaultSearchFilterConfig } from "@/lib/cms/search-filters/default-config";
import { validateSearchFilterConfig } from "@/lib/cms/search-filters/validate-search-filter-config";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SearchFilterConfig } from "@/types/search-filters";

export type CmsSearchFilterAdminSettings = {
  draftConfig: SearchFilterConfig;
  publishedConfig: SearchFilterConfig;
  draftVersion: number;
  draftUpdatedAt: string | null;
  publishedAt: string | null;
  migrationPending: boolean;
};

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseConfigOrDefault(raw: unknown): SearchFilterConfig {
  const validated = validateSearchFilterConfig(raw);
  if (validated.ok) return validated.data;
  return getDefaultSearchFilterConfig();
}

function parseDraftVersion(raw: unknown): number {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1) {
    return raw;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    const parsed = Number.parseInt(raw, 10);
    if (parsed >= 1) return parsed;
  }
  return 1;
}

export async function loadCmsSearchFilterAdminSettings(
  supabase: SupabaseClient,
): Promise<CmsSearchFilterAdminSettings> {
  const fallback: CmsSearchFilterAdminSettings = {
    draftConfig: getDefaultSearchFilterConfig(),
    publishedConfig: getDefaultSearchFilterConfig(),
    draftVersion: 1,
    draftUpdatedAt: null,
    publishedAt: null,
    migrationPending: true,
  };

  const { data, error } = await supabase.rpc(
    "admin_get_cms_search_filter_settings",
  );

  if (error) {
    if (isMissingRpcError(error)) {
      return fallback;
    }
    return fallback;
  }

  if (!isPlainObject(data) || data.ok !== true) {
    return fallback;
  }

  return {
    draftConfig: parseConfigOrDefault(data.draft_config),
    publishedConfig: parseConfigOrDefault(data.published_config),
    draftVersion: parseDraftVersion(data.draft_version),
    draftUpdatedAt:
      typeof data.draft_updated_at === "string" ? data.draft_updated_at : null,
    publishedAt:
      typeof data.published_at === "string" ? data.published_at : null,
    migrationPending: false,
  };
}
