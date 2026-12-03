import { destinations, toursCatalog, toursDepartures } from "@/data/mock/tours";
import { discountedAdultPrice } from "@/lib/tours/pricing";
import type { Destination, ProductKind, Tour, TourDeparture, TourSearchParams } from "@/types/tours";

function matchesDurationFilter(days: number, duration?: string): boolean {
  if (!duration) return true;
  if (duration === "1") return days === 1;
  if (duration === "2-3") return days >= 2 && days <= 3;
  if (duration === "4-7") return days >= 4 && days <= 7;
  if (duration === "8-14") return days >= 8 && days <= 14;
  if (duration === "15+") return days >= 15;
  return true;
}

function byKind(kind?: ProductKind): Tour[] {
  if (!kind) return [...toursCatalog];
  return toursCatalog.filter((t) => t.kind === kind);
}

export function listDestinations(): Destination[] {
  return destinations;
}

export function listTours(): Tour[] {
  return byKind("tour");
}

export function listPackages(): Tour[] {
  return byKind("package");
}

export function listFeaturedTours(): Tour[] {
  return byKind("tour").filter((t) => t.featured);
}

export function listFeaturedPackages(): Tour[] {
  return byKind("package").filter((t) => t.featured);
}

export function findProductBySlugOrId(slugOrId: string, kind?: ProductKind): Tour | undefined {
  const key = slugOrId.toLowerCase();
  const pool = byKind(kind);
  return pool.find(
    (t) =>
      t.slug === key ||
      t.id === slugOrId ||
      t.aliases?.some((a) => a === slugOrId || a.toLowerCase() === key),
  );
}

/** @deprecated Prefer findProductBySlugOrId(slug, "tour") */
export function findTourBySlugOrId(slugOrId: string): Tour | undefined {
  return findProductBySlugOrId(slugOrId);
}

export function listTourDepartures(tourId: string): TourDeparture[] {
  return toursDepartures.filter((d) => d.tourId === tourId);
}

export function filterTours(params: TourSearchParams = {}, kind: ProductKind = "tour"): Tour[] {
  let results = byKind(kind);

  if (params.destination) {
    const q = params.destination.toLowerCase();
    const dest = destinations.find(
      (d) => d.name.toLowerCase() === q || d.slug === q || d.id === params.destination,
    );
    results = results.filter((t) => {
      if (dest) return t.destinationId === dest.id;
      return t.location.toLowerCase().includes(q) || t.title.toLowerCase().includes(q);
    });
  }

  if (params.type) {
    results = results.filter((t) => t.category === params.type);
  }

  if (params.duration) {
    results = results.filter((t) => matchesDurationFilter(t.durationDays, params.duration));
  }

  if (params.name) {
    const q = params.name.toLowerCase();
    results = results.filter((t) => t.title.toLowerCase().includes(q));
  }

  if (params.minPrice != null) {
    results = results.filter((t) => discountedAdultPrice(t) >= params.minPrice!);
  }
  if (params.maxPrice != null) {
    results = results.filter((t) => discountedAdultPrice(t) <= params.maxPrice!);
  }

  if (params.ratings?.length) {
    results = results.filter((t) => params.ratings!.some((r) => Math.floor(t.rating) >= r));
  }

  if (params.durations?.length) {
    results = results.filter((t) => params.durations!.includes(t.durationDays));
  }

  if (params.inclusions?.length) {
    results = results.filter((t) =>
      params.inclusions!.every((inc) =>
        t.inclusions.some((x) => x.toLowerCase() === inc.toLowerCase()),
      ),
    );
  }

  if (params.exclusions?.length) {
    results = results.filter((t) =>
      params.exclusions!.every((exc) =>
        t.exclusions.some((x) => x.toLowerCase() === exc.toLowerCase()),
      ),
    );
  }

  switch (params.sort) {
    case "price_asc":
      results.sort((a, b) => discountedAdultPrice(a) - discountedAdultPrice(b));
      break;
    case "price_desc":
      results.sort((a, b) => discountedAdultPrice(b) - discountedAdultPrice(a));
      break;
    case "rating_desc":
      results.sort((a, b) => b.rating - a.rating);
      break;
    case "duration_asc":
      results.sort((a, b) => a.durationDays - b.durationDays);
      break;
    default:
      results.sort((a, b) => b.rating - a.rating);
  }

  return results;
}

export function filterPackages(params: TourSearchParams = {}): Tour[] {
  return filterTours(params, "package");
}
