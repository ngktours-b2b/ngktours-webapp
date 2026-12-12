import type { SearchFilterServiceKey } from "@/types/search-filters";

export const SEARCH_FILTER_SERVICE_KEYS = [
  "flights",
  "stays",
  "tours",
  "packages",
  "cars",
  "cruises",
  "bus",
  "ferries",
  "rail",
] as const satisfies readonly SearchFilterServiceKey[];

export const SEARCH_FILTER_FALLBACK_ICON = "search";

/** Matches `cms_search_filter_normalize_icon` allowlist in SQL. */
export const SEARCH_FILTER_ICON_ALLOWLIST = [
  "flight_takeoff",
  "apartment",
  "explore",
  "package_2",
  "directions_car",
  "directions_boat",
  "directions_bus",
  "train",
  "search",
  "apps",
  "tune",
  "calendar_month",
  "person",
  "payments",
  "star",
  "check_circle",
  "cancel",
  "location_on",
  "schedule",
  "hotel",
  "mosque",
  "sim_card",
  "hiking",
  "museum",
  "beach_access",
  "location_city",
  "pets",
  "today",
  "date_range",
  "calendar_view_week",
  "event_repeat",
  "all_inclusive",
] as const;

export const SEARCH_FILTER_DEFAULT_MAX_OPTIONS = 50;
export const SEARCH_FILTER_MAX_FIELDS_PER_AREA = 40;
export const SEARCH_FILTER_LABEL_MAX_LENGTH = 120;
export const SEARCH_FILTER_LOCALE_KEY_MAX_LENGTH = 32;
export const SEARCH_FILTER_FIELD_KEY_MAX_LENGTH = 64;
export const SEARCH_FILTER_OPTION_VALUE_MAX_LENGTH = 120;
export const SEARCH_FILTER_SORT_ORDER_MAX = 100_000;

export function isSearchFilterServiceKey(
  value: string,
): value is SearchFilterServiceKey {
  return (SEARCH_FILTER_SERVICE_KEYS as readonly string[]).includes(value);
}
