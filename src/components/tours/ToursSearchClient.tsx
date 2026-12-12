"use client";

import { useMemo, useState } from "react";
import { TourFilters } from "@/components/tours/TourFilters";
import { TourResultCard } from "@/components/tours/TourResultCard";
import { TourSearchForm } from "@/components/tours/TourSearchForm";
import { useOptionalStorefrontPreferences } from "@/lib/auth/storefront-preferences-context";
import { isPricedTour, type PublicTour } from "@/lib/catalog/public-cards";
import {
  defaultPricedFilters,
  defaultPublicFilters,
  filterLoadedTours,
  type SearchableTour,
} from "@/lib/tours/filter-results";
import { discountedAdultPrice } from "@/lib/tours/pricing";
import { getVisibleServiceFields } from "@/lib/cms/search-filters/storefront";
import type { StorefrontTourCatalogStatus } from "@/lib/tours/storefront-cms-tours";
import type { SearchFilterConfig } from "@/types/search-filters";
import type { ProductKind, Tour, TourSearchParams } from "@/types/tours";

type Props = {
  initialParams: TourSearchParams;
  initialResults: Array<Tour | PublicTour>;
  kind?: ProductKind;
  canViewPrices?: boolean;
  searchFilterConfig?: SearchFilterConfig;
  tourCatalogStatus?: StorefrontTourCatalogStatus;
  /** True when results are loaded from published CMS tours (not mock fallback) */
  isCmsCatalog?: boolean;
  cmsDestinations?: string[];
  cmsCategories?: Array<{ value: string; label: string }>;
};

export function ToursSearchClient({
  initialParams,
  initialResults,
  kind = "tour",
  canViewPrices: canViewPricesProp,
  searchFilterConfig,
  tourCatalogStatus = "ready",
  isCmsCatalog = false,
  cmsDestinations,
  cmsCategories,
}: Props) {
  const prefs = useOptionalStorefrontPreferences();
  const canViewPrices = canViewPricesProp ?? prefs?.canViewPrices ?? false;
  const noun = kind === "package" ? "Packages" : "Tours";
  const nounLower = kind === "package" ? "packages" : "tours";
  const serviceKey = kind === "package" ? "packages" : "tours";
  const resultsFilters = searchFilterConfig
    ? getVisibleServiceFields(searchFilterConfig, serviceKey, "results")
    : undefined;
  const heroFields = searchFilterConfig
    ? getVisibleServiceFields(searchFilterConfig, serviceKey, "hero")
    : undefined;
  const bounds = useMemo(() => {
    if (!canViewPrices) return { min: 0, max: 2000 };
    const prices = initialResults
      .filter(isPricedTour)
      .map((t) => discountedAdultPrice(t));
    return {
      min: prices.length ? Math.floor(Math.min(...prices)) : 0,
      max: prices.length ? Math.ceil(Math.max(...prices)) : 2000,
    };
  }, [canViewPrices, initialResults]);

  const [filters, setFilters] = useState(() =>
    canViewPrices
      ? defaultPricedFilters(initialResults as SearchableTour[])
      : defaultPublicFilters(),
  );
  const [sort, setSort] = useState<TourSearchParams["sort"]>(
    canViewPrices ? initialParams.sort || "rating_desc" : "rating_desc",
  );
  const activeCount =
    (filters.nameSearch ? 1 : 0) +
    filters.ratings.length +
    filters.durations.length +
    filters.inclusions.length +
    filters.exclusions.length +
    (canViewPrices &&
    (filters.minPrice > bounds.min || filters.maxPrice < bounds.max)
      ? 1
      : 0);

  const results = useMemo(
    () =>
      filterLoadedTours(initialResults, {
        filters,
        sort,
        canViewPrices,
      }),
    [filters, sort, initialResults, canViewPrices],
  );

  return (
    <div className="tours-search">
      <div className="ts-modify">
        <div className="container">
          <div className="ts-modify-panel">
            <TourSearchForm
              kind={kind}
              initialDestination={initialParams.destination || ""}
              initialDate={initialParams.date || ""}
              initialAdults={initialParams.adults || 1}
              initialChildren={initialParams.children || 0}
              initialDuration={initialParams.duration || ""}
              initialType={initialParams.type || ""}
              heroFields={heroFields}
              cmsDestinations={cmsDestinations}
              cmsCategories={cmsCategories}
            />
          </div>
        </div>
      </div>

      <div className="container">
        <div className="ts-layout">
          <TourFilters
            value={filters}
            priceBounds={bounds}
            activeCount={activeCount}
            onChange={setFilters}
            onClear={() =>
              setFilters(
                canViewPrices
                  ? defaultPricedFilters(initialResults as SearchableTour[])
                  : defaultPublicFilters(),
              )
            }
            showPriceFilter={canViewPrices}
            isCmsCatalog={isCmsCatalog}
            resultsFilters={resultsFilters}
          />

          <div className="ts-results">
            <div className="ts-results-head">
              <div>
                <h1>
                  {results.length} {noun}
                </h1>
                <p
                  className={`sub ${!isCmsCatalog && kind === "tour" ? "inline-block px-1 mock-unwired" : ""}`}
                >
                  {initialParams.destination
                    ? `Results for ${initialParams.destination}`
                    : isCmsCatalog
                      ? `Published ${nounLower}`
                      : "Found from mock catalog"}
                </p>
              </div>
              <label
                className={`ts-sort ${isCmsCatalog && sort !== "duration_asc" ? "mock-unwired" : ""}`}
                title={
                  isCmsCatalog && sort !== "duration_asc"
                    ? "Rating and price sorting are not wired yet"
                    : undefined
                }
              >
                Sort
                <select
                  className="select"
                  value={sort || "rating_desc"}
                  onChange={(e) =>
                    setSort(e.target.value as TourSearchParams["sort"])
                  }
                >
                  <option value="rating_desc">Star Rating</option>
                  {canViewPrices ? (
                    <>
                      <option value="price_asc">Price: low to high</option>
                      <option value="price_desc">Price: high to low</option>
                    </>
                  ) : null}
                  <option value="duration_asc">Duration</option>
                </select>
              </label>
            </div>

            {results.length === 0 ? (
              <div className="empty-state">
                {tourCatalogStatus === "unavailable"
                  ? `Tours are temporarily unavailable. Please check back shortly.`
                  : tourCatalogStatus === "empty" && initialResults.length === 0
                    ? `No published ${nounLower} are available yet. Check back soon.`
                    : `No ${nounLower} match your filters. Try clearing filters or choosing another destination.`}
              </div>
            ) : (
              <div className="ts-list">
                {results.map((tour) => (
                  <TourResultCard
                    key={tour.id}
                    tour={tour}
                    date={initialParams.date}
                    adults={initialParams.adults}
                    childCount={initialParams.children}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
