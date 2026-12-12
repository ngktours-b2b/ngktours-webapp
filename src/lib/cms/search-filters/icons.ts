import {
  SEARCH_FILTER_FALLBACK_ICON,
  SEARCH_FILTER_ICON_ALLOWLIST,
} from "@/lib/cms/search-filters/constants";

const ALLOWED = new Set<string>(SEARCH_FILTER_ICON_ALLOWLIST);

/**
 * Normalize a Material Symbol name against the CMS search-filter allowlist.
 * Unknown/empty values fall back to `search` (matches SQL helper).
 */
export function normalizeSearchFilterIcon(raw: unknown): string {
  const icon =
    typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (icon && ALLOWED.has(icon)) {
    return icon;
  }
  return SEARCH_FILTER_FALLBACK_ICON;
}

export function isAllowedSearchFilterIcon(raw: unknown): boolean {
  const icon =
    typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return Boolean(icon && ALLOWED.has(icon));
}
