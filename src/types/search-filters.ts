/**
 * CMS Search Filters — typed config + registry capability types.
 * Labels are locale → display string (required `en`), not the CMS content TranslationMap shape.
 */

export const SEARCH_FILTER_CONFIG_VERSION = 1 as const;

export type SearchFilterServiceKey =
  | "flights"
  | "stays"
  | "tours"
  | "packages"
  | "cars"
  | "cruises"
  | "bus"
  | "ferries"
  | "rail";

export type SearchFilterArea = "hero" | "results";

/**
 * Explicit field visibility capabilities (code registry owned).
 * - always_visible: must stay enabled; CMS cannot hide; panel always shows
 * - required_hideable: CMS may hide, but panel submit/validation still enforces when shown/required by app
 * - optional: operator may freely enable/disable without breaking submit rules
 */
export type SearchFilterVisibilityCapability =
  | "always_visible"
  | "required_hideable"
  | "optional";

/** locale code → label string; `en` is required at validation time */
export type SearchFilterLabelMap = Record<string, string>;

export type SearchFilterOption = {
  value: string;
  label: SearchFilterLabelMap;
};

export type SearchFilterFieldConfig = {
  key: string;
  enabled: boolean;
  sortOrder: number;
  label: SearchFilterLabelMap;
  options?: SearchFilterOption[];
};

export type SearchFilterHeroTabConfig = {
  id: SearchFilterServiceKey;
  enabled: boolean;
  label: SearchFilterLabelMap;
  icon: string;
  sortOrder: number;
};

export type SearchFilterServiceConfig = {
  heroFields: SearchFilterFieldConfig[];
  resultsFilters: SearchFilterFieldConfig[];
};

export type SearchFilterHeroConfig = {
  defaultTab: SearchFilterServiceKey;
  showAiTripPlanner: boolean;
  tabs: SearchFilterHeroTabConfig[];
};

export type SearchFilterConfig = {
  version: typeof SEARCH_FILTER_CONFIG_VERSION;
  hero: SearchFilterHeroConfig;
  services: Record<SearchFilterServiceKey, SearchFilterServiceConfig>;
};

export type SearchFilterFieldRegistryEntry = {
  key: string;
  /** Human label for CMS editors (English developer copy) */
  displayName: string;
  visibility: SearchFilterVisibilityCapability;
  /** When true, CMS may edit option lists; otherwise options must be omitted */
  optionsEditable: boolean;
  maxOptions: number;
  /**
   * App-owned submit/validation hint. Operators cannot change this.
   * Used by storefront panels; CMS configuration must never clear it.
   */
  panelRequired: boolean;
};

export type SearchFilterServiceRegistry = {
  service: SearchFilterServiceKey;
  heroFields: readonly SearchFilterFieldRegistryEntry[];
  resultsFilters: readonly SearchFilterFieldRegistryEntry[];
};
