import defaultConfigJson from "../../../../scripts/search-filter-default-config.json";
import { validateSearchFilterConfig } from "@/lib/cms/search-filters/validate-search-filter-config";
import type { SearchFilterConfig } from "@/types/search-filters";

/**
 * Seed / fallback published+draft config (matches Phase 1 SQL seed).
 * Always go through the validator so icon normalization and shape stay locked.
 */
export function getDefaultSearchFilterConfig(): SearchFilterConfig {
  const validated = validateSearchFilterConfig(defaultConfigJson);
  if (!validated.ok) {
    throw new Error(
      `Default search filter config failed validation: ${validated.error}`,
    );
  }
  return validated.data;
}
