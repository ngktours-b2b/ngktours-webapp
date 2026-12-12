import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { featuredTourCards } from "@/data/mock/featuredTourCards";
import { featuredPackages } from "@/data/mock/featuredPackages";
import { toPublicTourCards } from "@/lib/catalog/public-cards";
import type { StorefrontFeaturedCatalogValue } from "@/lib/catalog/storefront-featured-catalog-context";
import type { Database } from "@/types/database.types";
import {
  loadCachedPublishedCmsTours,
  type PublishedCmsToursResult,
} from "@/lib/tours/load-published-tours";
import {
  attachReferencePricesToFeaturedCards,
  collectFeaturedCardTourIds,
} from "@/lib/tours/attach-card-reference-prices";
import { loadTourCardReferencePrices } from "@/lib/tours/load-tour-card-reference-prices";
import {
  adaptPublishedTourToFeaturedCard,
  resolveStorefrontTourCatalogStatus,
  selectCatalogRepresentativeTours,
  shouldUseMockTourFallback,
} from "@/lib/tours/storefront-cms-tours";

/**
 * Pure projection of already-loaded public published CMS tours into storefront
 * featured cards. When `canViewPrices` is true and `priceMap` is provided,
 * attaches Tour Card Reference Pax Tier unit prices (authorized path only).
 */
export function buildStorefrontFeaturedCatalog(
  published: PublishedCmsToursResult,
  canViewPrices: boolean,
  locale: string = "en",
  priceMap?: Map<
    string,
    import("@/lib/tours/card-reference-price").TourCardReferencePriceResult
  >,
): StorefrontFeaturedCatalogValue {
  const useMockFallback = shouldUseMockTourFallback(published.status);

  const representativeTours =
    published.status === "ok"
      ? selectCatalogRepresentativeTours(published.tours)
      : [];

  const publicCmsCards =
    published.status === "ok"
      ? representativeTours.map((tour) =>
          adaptPublishedTourToFeaturedCard(tour, locale),
        )
      : [];

  const tourCards = useMockFallback
    ? canViewPrices
      ? featuredTourCards
      : toPublicTourCards(featuredTourCards)
    : published.status === "ok"
      ? canViewPrices && priceMap
        ? attachReferencePricesToFeaturedCards(publicCmsCards, priceMap)
        : publicCmsCards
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
 * - Authorized price merge uses Tour Card Reference Pax Tier (never public-cache prices).
 */
export async function loadStorefrontFeaturedCatalog(
  canViewPrices: boolean,
  locale: string = "en",
  supabase?: SupabaseClient<Database> | null,
): Promise<StorefrontFeaturedCatalogValue> {
  const published = await loadCachedPublishedCmsTours();
  if (!canViewPrices || !supabase || shouldUseMockTourFallback(published.status)) {
    return buildStorefrontFeaturedCatalog(published, canViewPrices, locale);
  }

  const publicCards =
    published.status === "ok"
      ? selectCatalogRepresentativeTours(published.tours).map((tour) =>
          adaptPublishedTourToFeaturedCard(tour, locale),
        )
      : [];
  const tourIds = collectFeaturedCardTourIds(publicCards);
  const priceMap =
    tourIds.length > 0
      ? await loadTourCardReferencePrices(supabase, tourIds)
      : new Map();

  return buildStorefrontFeaturedCatalog(
    published,
    canViewPrices,
    locale,
    priceMap,
  );
}
