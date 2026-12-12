import "@/styles/pages/home/hero.css";
import "@/styles/categories/flights/flight-card.css";
import "@/styles/categories/stays/stay-card.css";
import "@/styles/categories/tours/tour-poster.css";
import "@/styles/categories/tours/tour-card.css";
import "@/styles/categories/packages/package-card.css";
import "@/styles/categories/cars/car-specific.css";
import "@/styles/categories/esim/esim-card.css";
import "@/styles/categories/blog/blog-post.css";
import "@/styles/categories/blog/blog-feature.css";
import "@/styles/pages/home/mobile-apps.css";

import { PageSectionsRenderer } from "@/components/storefront/PageSectionsRenderer";
import { defaultSectionsForSlug } from "@/lib/cms/pages/default-layouts";
import {
  loadCachedEnabledTourCategories,
  loadCachedPublicDestinations,
} from "@/lib/cms/pages/load-home-public-data";
import { loadCachedPublishedPageLayout } from "@/lib/cms/pages/load-published-page";
import { getDefaultSearchFilterConfig } from "@/lib/cms/search-filters/default-config";
import { loadCachedPublishedSearchFilterSettings } from "@/lib/cms/search-filters/load-published-search-filters";
import { getOptionalSupabasePublicEnv } from "@/lib/env";

export default async function HomePage() {
  const fallbackSections = defaultSectionsForSlug("home") ?? [];
  const fallbackSearchFilters = getDefaultSearchFilterConfig();

  if (!getOptionalSupabasePublicEnv()) {
    return (
      <PageSectionsRenderer
        sections={fallbackSections}
        context={{
          pageSlug: "home",
          pageKind: "standard",
          destinations: [],
          mode: "public",
          searchFilterConfig: fallbackSearchFilters,
        }}
      />
    );
  }

  const [layout, destinations, searchFilters, tourCategories] =
    await Promise.all([
      loadCachedPublishedPageLayout("home"),
      loadCachedPublicDestinations(),
      loadCachedPublishedSearchFilterSettings(),
      loadCachedEnabledTourCategories(),
    ]);

  return (
    <PageSectionsRenderer
      sections={layout.sections}
      context={{
        pageSlug: layout.slug,
        pageKind: layout.pageKind,
        destinations,
        tourCategories: tourCategories.length > 0 ? tourCategories : undefined,
        mode: "public",
        searchFilterConfig: searchFilters.config,
      }}
    />
  );
}
