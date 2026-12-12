import type { FeaturedTourCard, TourVariant } from "@/data/mock/featuredTourCards";
import type { FeaturedPackage } from "@/data/mock/featuredPackages";
import type { Tour, TourDeparture } from "@/types/tours";

/**
 * Public (price-free) catalog card shapes for unauthorized client bundles.
 * Authorized callers may still use the full mock modules on the server only.
 */

export type PublicTourVariant = Omit<
  TourVariant,
  "price" | "discount" | "score" | "scoreLabel"
> & {
  discount?: number;
  /** Set only on authorized server merges — never in public cache payloads. */
  price?: number;
  score?: number;
  scoreLabel?: string;
  /** Independent tour URL when backed by a Tour Variant Group */
  href?: string;
  /** CMS tour UUID for reference-price attachment (not a price). */
  cmsTourId?: string;
};

export type PublicFeaturedTourCard = Omit<
  FeaturedTourCard,
  "variants" | "currency" | "stars" | "starRating"
> & {
  /** Set only on authorized server merges — never in public cache payloads. */
  currency?: string;
  stars?: number;
  starRating?: number;
  score?: number;
  scoreLabel?: string;
  instantBooking?: boolean;
  showPriceBadge?: boolean;
  showNewBadge?: boolean;
  priceBadgeText?: string;
  priceTooltip?: string;
  isMockMeta?: boolean;
  isMockPricing?: boolean;
  variants: PublicTourVariant[];
};

export type PublicFeaturedPackage = Omit<
  FeaturedPackage,
  "price" | "currency" | "discount"
> & {
  discount?: number;
  price?: undefined;
  currency?: undefined;
};

export type PublicTour = Omit<
  Tour,
  "priceAdult" | "priceChild" | "currency" | "discount" | "rating" | "reviewCount"
> & {
  discount?: number;
  priceAdult?: undefined;
  priceChild?: undefined;
  currency?: undefined;
  rating?: number;
  reviewCount?: number;
  showPriceBadge?: boolean;
  showNewBadge?: boolean;
  priceBadgeText?: string;
  priceTooltip?: string;
  /** Original CMS category slug (preserves slugs outside legacy TourCategory union) */
  categorySlug?: string;
  /** Independent sibling tours linked via a Tour Variant Group */
  variantLinks?: Array<{
    tourId: string;
    slug: string;
    label: string;
    href: string;
    isPrimary: boolean;
  }>;
  isMockMeta?: boolean;
  isMockPricing?: boolean;
};

export type PublicTourDeparture = Omit<
  TourDeparture,
  "priceAdult" | "priceChild"
> & {
  priceAdult?: undefined;
  priceChild?: undefined;
};

export function isPricedTourVariant(
  variant: TourVariant | PublicTourVariant,
): variant is TourVariant {
  return typeof (variant as TourVariant).price === "number";
}

export function isPricedFeaturedTourCard(
  tour: FeaturedTourCard | PublicFeaturedTourCard,
): tour is FeaturedTourCard {
  return (
    typeof tour.currency === "string" &&
    tour.variants.some((variant) => typeof variant.price === "number")
  );
}

export function isPricedFeaturedPackage(
  pkg: FeaturedPackage | PublicFeaturedPackage,
): pkg is FeaturedPackage {
  return typeof pkg.price === "number" && typeof pkg.currency === "string";
}

export function isPricedTour(tour: Tour | PublicTour): tour is Tour {
  return typeof tour.currency === "string" && typeof tour.priceAdult === "number";
}

export function toPublicTourCard(tour: FeaturedTourCard): PublicFeaturedTourCard {
  return {
    id: tour.id,
    stars: tour.stars,
    starRating: tour.starRating,
    instantBooking: true,
    variants: tour.variants.map((variant) => ({
      id: variant.id,
      label: variant.label,
      title: variant.title,
      location: variant.location,
      image: variant.image,
      score: variant.score,
      scoreLabel: variant.scoreLabel,
      amenities: variant.amenities,
      ...(typeof variant.discount === "number" ? { discount: variant.discount } : {}),
    })),
  };
}

export function toPublicTourCards(
  tours: FeaturedTourCard[],
): PublicFeaturedTourCard[] {
  return tours.map(toPublicTourCard);
}

export function toPublicPackageCard(pkg: FeaturedPackage): PublicFeaturedPackage {
  const {
    price: _price,
    currency: _currency,
    ...rest
  } = pkg;
  void _price;
  void _currency;
  return rest;
}

export function toPublicTour(tour: Tour): PublicTour {
  const {
    priceAdult: _priceAdult,
    priceChild: _priceChild,
    currency: _currency,
    ...rest
  } = tour;
  void _priceAdult;
  void _priceChild;
  void _currency;
  return rest;
}

export function toPublicTours(tours: Tour[]): PublicTour[] {
  return tours.map(toPublicTour);
}

export function toPublicTourDeparture(
  departure: TourDeparture,
): PublicTourDeparture {
  const {
    priceAdult: _priceAdult,
    priceChild: _priceChild,
    ...rest
  } = departure;
  void _priceAdult;
  void _priceChild;
  return rest;
}

export function toPublicTourDepartures(
  departures: TourDeparture[],
): PublicTourDeparture[] {
  return departures.map(toPublicTourDeparture);
}
