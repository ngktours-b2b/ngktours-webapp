import "@/styles/common/search/category-search.css";
import "@/styles/common/filters/funnel-filters.css";
import "@/styles/categories/tours/tour-card.css";

import type { Metadata } from "next";
import { Suspense } from "react";
import { ToursSearchClient } from "@/components/tours/ToursSearchClient";
import { SearchResultsSkeleton } from "@/components/ui/PageSkeletons";
import { loadCanViewStorefrontPrices } from "@/lib/auth/load-can-view-storefront-prices";
import { toPublicTours } from "@/lib/catalog/public-cards";
import { loadCmsDestinations } from "@/lib/cms/media";
import { loadPublishedSearchFilterSettingsOptional } from "@/lib/cms/search-filters/load-published-search-filters";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import { attachReferencePricesToPublicTours } from "@/lib/tours/attach-card-reference-prices";
import { filterTours } from "@/lib/tours/catalog-query";
import { loadTourCardReferencePrices } from "@/lib/tours/load-tour-card-reference-prices";
import { loadPublishedCmsTours } from "@/lib/tours/load-published-tours";
import { parseToursSearchParams } from "@/lib/tours/search-url";
import {
  adaptPublishedTourToPublicTour,
  filterPublishedCmsTours,
  resolveStorefrontTourCatalogStatus,
  selectCatalogRepresentativeTours,
  shouldUseMockTourFallback,
} from "@/lib/tours/storefront-cms-tours";

export const metadata: Metadata = {
  title: "Search Tours",
  description: "Filter and compare tours by destination, date, price, and inclusions.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function ToursSearchBody({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = parseToursSearchParams(raw);
  const [canViewPrices, supabase, requestLocale] = await Promise.all([
    loadCanViewStorefrontPrices(),
    createOptionalSupabaseServerClient(),
    getRequestLocale(),
  ]);
  const [searchFilters, publishedCms, destinationsResult, categoriesResult] =
    await Promise.all([
      loadPublishedSearchFilterSettingsOptional(supabase),
      loadPublishedCmsTours(supabase),
      supabase ? loadCmsDestinations(supabase) : Promise.resolve({ destinations: [] }),
      supabase
        ? supabase
            .from("cms_tour_categories")
            .select("slug, name")
            .eq("is_enabled", true)
            .order("sort_order", { ascending: true })
        : Promise.resolve({ data: null }),
    ]);

  const useMockFallback = shouldUseMockTourFallback(publishedCms.status);
  const isCmsCatalog = !useMockFallback && publishedCms.status === "ok";
  const tourCatalogStatus = resolveStorefrontTourCatalogStatus(
    publishedCms.status,
    publishedCms.tours.length,
    useMockFallback,
  );

  const initialResults = useMockFallback
    ? (() => {
        const pricedResults = filterTours(params, "tour");
        return canViewPrices ? pricedResults : toPublicTours(pricedResults);
      })()
    : publishedCms.status === "ok"
      ? await (async () => {
          const publicResults = filterPublishedCmsTours(
            selectCatalogRepresentativeTours(publishedCms.tours).map((tour) =>
              adaptPublishedTourToPublicTour(tour, requestLocale.locale),
            ),
            params,
          );
          if (!canViewPrices || !supabase) {
            return publicResults.map((tour) => ({
              ...tour,
              isMockPricing: false,
            }));
          }
          const priceMap = await loadTourCardReferencePrices(
            supabase,
            publicResults.map((tour) => tour.id),
          );
          return attachReferencePricesToPublicTours(publicResults, priceMap);
        })()
      : [];

  const cmsDestinations = destinationsResult.destinations
    .filter((d) => d.isActive)
    .map((d) => d.name);
  const cmsCategories = (categoriesResult.data ?? []).map((c) => ({
    value: c.slug,
    label: c.name,
  }));

  return (
    <ToursSearchClient
      initialParams={params}
      initialResults={initialResults}
      kind="tour"
      canViewPrices={canViewPrices}
      searchFilterConfig={searchFilters.config}
      tourCatalogStatus={tourCatalogStatus}
      isCmsCatalog={isCmsCatalog}
      cmsDestinations={cmsDestinations.length > 0 ? cmsDestinations : undefined}
      cmsCategories={cmsCategories.length > 0 ? cmsCategories : undefined}
    />
  );
}

export default function ToursSearchPage(props: PageProps) {
  return (
    <Suspense fallback={<SearchResultsSkeleton variant="tours" />}>
      <ToursSearchBody {...props} />
    </Suspense>
  );
}
