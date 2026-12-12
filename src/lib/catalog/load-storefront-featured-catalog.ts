import "server-only";

import { featuredTourCards } from "@/data/mock/featuredTourCards";
import { featuredPackages } from "@/data/mock/featuredPackages";
import { toPublicTourCards } from "@/lib/catalog/public-cards";
import type { StorefrontFeaturedCatalogValue } from "@/lib/catalog/storefront-featured-catalog-context";
import {
  loadCachedPublishedCmsTours,
  type PublishedCmsToursResult,
} from "@/lib/tours/load-published-tours";
import {
  adaptPublishedTourToFeaturedCard,
  resolveStorefrontTourCatalogStatus,
  selectCatalogRepresentativeTours,
  shouldUseMockTourFallback,
} from "@/lib/tours/storefront-cms-tours";

/**
 * Pure projection of already-loaded public published CMS tours into storefront
 * featured cards, applying the caller's verified `canViewPrices` boundary ONLY
 * after public tour retrieval.
 */
export function buildStorefrontFeaturedCatalog(
  published: PublishedCmsToursResult,
  canViewPrices: boolean,
  locale: string = "en",
): StorefrontFeaturedCatalogValue {
  const useMockFallback = shouldUseMockTourFallback(published.status);

  const representativeTours =
    published.status === "ok"
      ? selectCatalogRepresentativeTours(published.tours)
      : [];

  const tourCards = useMockFallback
    ? canViewPrices
      ? featuredTourCards
      : toPublicTourCards(featuredTourCards)
    : published.status === "ok"
      ? representativeTours.map((tour) =>
          adaptPublishedTourToFeaturedCard(tour, locale),
        )
      : [];

  return {
    canViewPrices,
    tourCards,
    tourCatalogStatus: resolveStorefrontTourCatalogStatus(
      published.status,
      published.tours.length,
      useMockFallback,
    ),
    packageCards: featuredPackages,
  };
}

/**
 * Server-only featured catalog for the storefront.
 * - Uses published CMS tours when the CMS database is available (0 published => empty state, never mock).
 * - Uses mock tour fallback ONLY when Supabase is unconfigured in non-production environments.
 * - Never silently falls back to mock tours when migrations are pending or DB queries fail.
 * - Packages remain on their separate `featuredPackages` source in this phase.
 */
export async function loadStorefrontFeaturedCatalog(
  canViewPrices: boolean,
  locale: string = "en",
): Promise<StorefrontFeaturedCatalogValue> {
  const published = await loadCachedPublishedCmsTours();
  return buildStorefrontFeaturedCatalog(published, canViewPrices, locale);
}
