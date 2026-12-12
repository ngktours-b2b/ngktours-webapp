import { isPricedTour, type PublicTour } from "@/lib/catalog/public-cards";
import { discountedAdultPrice } from "@/lib/tours/pricing";
import type { Tour, TourFiltersState, TourSearchParams } from "@/types/tours";

export type SearchableTour = Tour | PublicTour;

function matchesDurationFilter(days: number, durations: number[]): boolean {
  if (!durations.length) return true;
  return durations.includes(days);
}

/**
 * Client-safe filter over an already-loaded result set.
 * Does not import mock catalogs — keeps unauthorized bundles price-free when
 * the server passed public tours.
 */
export function filterLoadedTours(
  tours: SearchableTour[],
  options: {
    filters: TourFiltersState;
    sort?: TourSearchParams["sort"];
    canViewPrices: boolean;
  },
): SearchableTour[] {
  let results = [...tours];
  const { filters, sort, canViewPrices } = options;

  if (filters.nameSearch) {
    const q = filters.nameSearch.toLowerCase();
    results = results.filter((t) => t.title.toLowerCase().includes(q));
  }

  if (canViewPrices) {
    results = results.filter((t) => {
      if (!isPricedTour(t)) return true;
      const price = discountedAdultPrice(t);
      return price >= filters.minPrice && price <= filters.maxPrice;
    });
  }

  if (filters.ratings.length) {
    results = results.filter((t) =>
      filters.ratings.some((r) => Math.floor(t.rating ?? 0) >= r),
    );
  }

  if (filters.durations.length) {
    results = results.filter((t) =>
      matchesDurationFilter(t.durationDays, filters.durations),
    );
  }

  if (filters.inclusions.length) {
    results = results.filter((t) =>
      filters.inclusions.every((inc) =>
        t.inclusions.some((x) => x.toLowerCase() === inc.toLowerCase()),
      ),
    );
  }

  if (filters.exclusions.length) {
    results = results.filter((t) =>
      filters.exclusions.every((exc) =>
        t.exclusions.some((x) => x.toLowerCase() === exc.toLowerCase()),
      ),
    );
  }

  switch (sort) {
    case "price_asc":
      if (canViewPrices) {
        results.sort((a, b) => {
          if (!isPricedTour(a) || !isPricedTour(b)) return 0;
          return discountedAdultPrice(a) - discountedAdultPrice(b);
        });
      }
      break;
    case "price_desc":
      if (canViewPrices) {
        results.sort((a, b) => {
          if (!isPricedTour(a) || !isPricedTour(b)) return 0;
          return discountedAdultPrice(b) - discountedAdultPrice(a);
        });
      }
      break;
    case "duration_asc":
      results.sort((a, b) => a.durationDays - b.durationDays);
      break;
    case "rating_desc":
    default:
      results.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  }

  return results;
}

export function defaultPublicFilters(): TourFiltersState {
  return {
    nameSearch: "",
    minPrice: 0,
    maxPrice: 2000,
    ratings: [],
    durations: [],
    inclusions: [],
    exclusions: [],
  };
}

export function defaultPricedFilters(tours: SearchableTour[]): TourFiltersState {
  const priced = tours.filter(isPricedTour);
  const prices = priced.map((t) => discountedAdultPrice(t));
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
}
