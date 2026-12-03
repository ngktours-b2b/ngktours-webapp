"use client";

import { useMemo, useState } from "react";
import { TourFilters } from "@/components/tours/TourFilters";
import { TourResultCard } from "@/components/tours/TourResultCard";
import { TourSearchForm } from "@/components/tours/TourSearchForm";
import { filterTours } from "@/lib/tours/catalog-query";
import { discountedAdultPrice } from "@/lib/tours/pricing";
import type { ProductKind, Tour, TourFiltersState, TourSearchParams } from "@/types/tours";

type Props = {
  initialParams: TourSearchParams;
  initialResults: Tour[];
  kind?: ProductKind;
};

const defaultFilters = (tours: Tour[]): TourFiltersState => {
  const prices = tours.map((t) => discountedAdultPrice(t));
  const min = prices.length ? Math.floor(Math.min(...prices)) : 0;
  const max = prices.length ? Math.ceil(Math.max(...prices)) : 2000;
  return {
    nameSearch: "",
    minPrice: min,
    maxPrice: max,
    ratings: [],
    durations: [],
    inclusions: [],
    exclusions: [],
  };
};

export function ToursSearchClient({ initialParams, initialResults, kind = "tour" }: Props) {
  const noun = kind === "package" ? "Packages" : "Tours";
  const nounLower = kind === "package" ? "packages" : "tours";
  const bounds = useMemo(() => {
    const prices = initialResults.map((t) => discountedAdultPrice(t));
    return {
      min: prices.length ? Math.floor(Math.min(...prices)) : 0,
      max: prices.length ? Math.ceil(Math.max(...prices)) : 2000,
    };
  }, [initialResults]);

  const [filters, setFilters] = useState<TourFiltersState>(() => defaultFilters(initialResults));
  const [sort, setSort] = useState<TourSearchParams["sort"]>(initialParams.sort || "rating_desc");
  const activeCount =
    (filters.nameSearch ? 1 : 0) +
    filters.ratings.length +
    filters.durations.length +
    filters.inclusions.length +
    filters.exclusions.length +
    (filters.minPrice > bounds.min || filters.maxPrice < bounds.max ? 1 : 0);

  const results = useMemo(
    () =>
      filterTours(
        {
          ...initialParams,
          name: filters.nameSearch || undefined,
          minPrice: filters.minPrice,
          maxPrice: filters.maxPrice,
          ratings: filters.ratings.length ? filters.ratings : undefined,
          durations: filters.durations.length ? filters.durations : undefined,
          inclusions: filters.inclusions.length ? filters.inclusions : undefined,
          exclusions: filters.exclusions.length ? filters.exclusions : undefined,
          sort,
        },
        kind,
      ),
    [filters, sort, initialParams, kind],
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
            onClear={() => setFilters(defaultFilters(initialResults))}
          />

          <div className="ts-results">
            <div className="ts-results-head">
              <div>
                <h1>
                  {results.length} {noun}
                </h1>
                <p className="sub">
                  {initialParams.destination
                    ? `Results for ${initialParams.destination}`
                    : "Found From mock catalog"}
                </p>
              </div>
              <label className="ts-sort">
                Sort
                <select
                  className="select"
                  value={sort || "rating_desc"}
                  onChange={(e) => setSort(e.target.value as TourSearchParams["sort"])}
                >
                  <option value="rating_desc">Star Rating</option>
                  <option value="price_asc">Price: low to high</option>
                  <option value="price_desc">Price: high to low</option>
                  <option value="duration_asc">Duration</option>
                </select>
              </label>
            </div>

            {results.length === 0 ? (
              <div className="empty-state">
                No {nounLower} match your filters. Try clearing filters or choosing another destination.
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
