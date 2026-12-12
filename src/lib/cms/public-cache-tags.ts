import "server-only";

/**
 * Shared revalidation tags for genuinely public, cookie-independent storefront
 * datasets cached via `unstable_cache`.
 *
 * Security boundary: never use these tags to cache authenticated user context,
 * MFA verification state, authorization decisions, or B2B/private prices.
 */
export const CMS_LOCALES_CACHE_TAG = "cms-locales";
export const CMS_TYPOGRAPHY_CACHE_TAG = "cms-typography";
export const CMS_PAGES_CACHE_TAG = "cms-pages";
export const CMS_SEARCH_FILTERS_CACHE_TAG = "cms-search-filters";
export const CMS_TOURS_CACHE_TAG = "cms-tours";
export const CMS_TOUR_MASTER_CACHE_TAG = "cms-tour-master";
export const CMS_TOUR_MANAGER_SETTINGS_CACHE_TAG = "cms-tour-manager-settings";
export const CMS_DESTINATIONS_CACHE_TAG = "cms-destinations";
