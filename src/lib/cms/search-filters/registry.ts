import { SEARCH_FILTER_DEFAULT_MAX_OPTIONS } from "@/lib/cms/search-filters/constants";
import type {
  SearchFilterArea,
  SearchFilterFieldRegistryEntry,
  SearchFilterServiceKey,
  SearchFilterServiceRegistry,
  SearchFilterVisibilityCapability,
} from "@/types/search-filters";

const MAX = SEARCH_FILTER_DEFAULT_MAX_OPTIONS;

function field(
  entry: Omit<SearchFilterFieldRegistryEntry, "maxOptions"> & {
    maxOptions?: number;
  },
): SearchFilterFieldRegistryEntry {
  return {
    ...entry,
    maxOptions: entry.maxOptions ?? MAX,
  };
}

/**
 * Tours / packages hero fields.
 * `guests` is always_visible so CMS cannot hide a control the panel needs for submit.
 */
const TOURS_PACKAGES_HERO: readonly SearchFilterFieldRegistryEntry[] = [
  field({
    key: "destination",
    displayName: "Destination",
    visibility: "optional",
    optionsEditable: true,
    panelRequired: false,
  }),
  field({
    key: "date",
    displayName: "Date",
    visibility: "optional",
    optionsEditable: false,
    panelRequired: false,
  }),
  field({
    key: "duration",
    displayName: "Duration",
    visibility: "optional",
    optionsEditable: true,
    panelRequired: false,
  }),
  field({
    key: "type",
    displayName: "Type",
    visibility: "optional",
    optionsEditable: true,
    panelRequired: false,
  }),
  field({
    key: "guests",
    displayName: "Guests",
    visibility: "always_visible",
    optionsEditable: false,
    panelRequired: true,
  }),
];

const TOURS_PACKAGES_RESULTS: readonly SearchFilterFieldRegistryEntry[] = [
  field({
    key: "nameSearch",
    displayName: "Search by name",
    visibility: "optional",
    optionsEditable: false,
    panelRequired: false,
  }),
  field({
    key: "price",
    displayName: "Price range",
    visibility: "optional",
    optionsEditable: false,
    panelRequired: false,
  }),
  field({
    key: "ratings",
    displayName: "Star rating",
    visibility: "optional",
    optionsEditable: false,
    panelRequired: false,
  }),
  field({
    key: "durations",
    displayName: "Duration",
    visibility: "optional",
    optionsEditable: false,
    panelRequired: false,
  }),
  field({
    key: "inclusions",
    displayName: "Inclusions",
    visibility: "optional",
    optionsEditable: true,
    panelRequired: false,
  }),
  field({
    key: "exclusions",
    displayName: "Exclusions",
    visibility: "optional",
    optionsEditable: true,
    panelRequired: false,
  }),
];

function emptyService(
  service: SearchFilterServiceKey,
): SearchFilterServiceRegistry {
  return { service, heroFields: [], resultsFilters: [] };
}

/**
 * Code-owned per-service field registries.
 * Operators may only configure allowlisted keys; they cannot invent fields or
 * change visibility / optionsEditable / panelRequired capabilities.
 */
export const SEARCH_FILTER_SERVICE_REGISTRIES: Record<
  SearchFilterServiceKey,
  SearchFilterServiceRegistry
> = {
  flights: emptyService("flights"),
  stays: emptyService("stays"),
  tours: {
    service: "tours",
    heroFields: TOURS_PACKAGES_HERO,
    resultsFilters: TOURS_PACKAGES_RESULTS,
  },
  packages: {
    service: "packages",
    heroFields: TOURS_PACKAGES_HERO,
    resultsFilters: TOURS_PACKAGES_RESULTS,
  },
  cars: emptyService("cars"),
  cruises: emptyService("cruises"),
  bus: emptyService("bus"),
  ferries: emptyService("ferries"),
  rail: emptyService("rail"),
};

export function getSearchFilterServiceRegistry(
  service: SearchFilterServiceKey,
): SearchFilterServiceRegistry {
  return SEARCH_FILTER_SERVICE_REGISTRIES[service];
}

export function getSearchFilterFieldMeta(
  service: SearchFilterServiceKey,
  area: SearchFilterArea,
  key: string,
): SearchFilterFieldRegistryEntry | null {
  const registry = SEARCH_FILTER_SERVICE_REGISTRIES[service];
  const list =
    area === "hero" ? registry.heroFields : registry.resultsFilters;
  return list.find((entry) => entry.key === key) ?? null;
}

/** CMS may toggle enabled only when not always_visible. */
export function canToggleSearchFilterFieldVisibility(
  visibility: SearchFilterVisibilityCapability,
): boolean {
  return visibility !== "always_visible";
}

/**
 * Whether the storefront should render the field.
 * always_visible fields always render (config enabled is forced true by validators).
 */
export function shouldRenderSearchFilterField(
  visibility: SearchFilterVisibilityCapability,
  enabled: boolean,
): boolean {
  if (visibility === "always_visible") {
    return true;
  }
  return enabled;
}
