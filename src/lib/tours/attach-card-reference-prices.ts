import type { FeaturedTourCard } from "@/data/mock/featuredTourCards";
import type {
  PublicFeaturedTourCard,
  PublicTour,
  PublicTourVariant,
} from "@/lib/catalog/public-cards";
import type { TourCardReferencePriceResult } from "@/lib/tours/card-reference-price";
import type { Tour } from "@/types/tours";

/**
 * Attach exact matrix unit prices to featured cards for authorized viewers.
 * Missing tiers stay without a price (no invention / no silent substitute).
 */
export function attachReferencePricesToFeaturedCards(
  cards: readonly PublicFeaturedTourCard[],
  pricesByTourId: Map<string, TourCardReferencePriceResult>,
): Array<FeaturedTourCard | PublicFeaturedTourCard> {
  return cards.map((card) => {
    let currency: string | undefined;
    const variants: PublicTourVariant[] = card.variants.map((variant) => {
      const tourId =
        typeof variant.cmsTourId === "string" && variant.cmsTourId
          ? variant.cmsTourId
          : null;
      const resolved = tourId ? pricesByTourId.get(tourId) : undefined;
      if (!resolved?.ok) {
        const { price: _removed, ...rest } = variant;
        void _removed;
        return rest;
      }
      currency = currency ?? resolved.currencyCode;
      return {
        ...variant,
        price: resolved.priceMajor,
      };
    });

    if (!currency) {
      return {
        ...card,
        isMockPricing: false,
        variants,
      };
    }

    return {
      ...card,
      currency,
      isMockPricing: false,
      variants,
    };
  });
}

export function attachReferencePricesToPublicTours(
  tours: readonly PublicTour[],
  pricesByTourId: Map<string, TourCardReferencePriceResult>,
): Array<Tour | PublicTour> {
  return tours.map((tour) => {
    const resolved = pricesByTourId.get(tour.id);
    if (!resolved?.ok) {
      return {
        ...tour,
        isMockPricing: false,
      };
    }
    return {
      ...tour,
      currency: resolved.currencyCode,
      priceAdult: resolved.priceMajor,
      priceChild: resolved.priceMajor,
      isMockPricing: false,
    } as Tour;
  });
}

export function collectFeaturedCardTourIds(
  cards: readonly PublicFeaturedTourCard[],
): string[] {
  const ids: string[] = [];
  for (const card of cards) {
    for (const variant of card.variants) {
      if (typeof variant.cmsTourId === "string" && variant.cmsTourId) {
        ids.push(variant.cmsTourId);
      }
    }
  }
  return [...new Set(ids)];
}
