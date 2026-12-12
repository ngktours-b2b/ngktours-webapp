"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { FeaturedTourCard } from "@/data/mock/featuredTourCards";
import type { FeaturedPackage } from "@/data/mock/featuredPackages";
import type {
  PublicFeaturedPackage,
  PublicFeaturedTourCard,
} from "@/lib/catalog/public-cards";
import type { StorefrontTourCatalogStatus } from "@/lib/tours/storefront-cms-tours";

export type StorefrontFeaturedCatalogValue = {
  canViewPrices: boolean;
  tourCards: FeaturedTourCard[] | PublicFeaturedTourCard[];
  tourCatalogStatus?: StorefrontTourCatalogStatus;
  packageCards: FeaturedPackage[] | PublicFeaturedPackage[];
};

const StorefrontFeaturedCatalogContext =
  createContext<StorefrontFeaturedCatalogValue | null>(null);

export function StorefrontFeaturedCatalogProvider({
  value,
  children,
}: {
  value: StorefrontFeaturedCatalogValue;
  children: ReactNode;
}) {
  return (
    <StorefrontFeaturedCatalogContext.Provider value={value}>
      {children}
    </StorefrontFeaturedCatalogContext.Provider>
  );
}

export function useOptionalStorefrontFeaturedCatalog(): StorefrontFeaturedCatalogValue | null {
  return useContext(StorefrontFeaturedCatalogContext);
}
