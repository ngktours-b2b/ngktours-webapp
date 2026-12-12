import "@/styles/common/hub/category-hub.css";
import "@/styles/categories/tours/tour-card.css";

import Image from "next/image";
import type { Metadata } from "next";
import { TourSearchForm } from "@/components/tours/TourSearchForm";
import { ToursPopularCarousel } from "@/components/tours/ToursPopularCarousel";
import { loadCmsDestinations } from "@/lib/cms/media";
import { loadPublishedSearchFilterSettingsOptional } from "@/lib/cms/search-filters/load-published-search-filters";
import { getVisibleServiceFields } from "@/lib/cms/search-filters/storefront";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Tours",
  description: "Discover tours and activities — guided tours, day trips and experiences.",
};

export default async function ToursHubPage() {
  const supabase = await createOptionalSupabaseServerClient();
  const [searchFilters, destinationsResult, categoriesResult] = await Promise.all([
    loadPublishedSearchFilterSettingsOptional(supabase),
    supabase ? loadCmsDestinations(supabase) : Promise.resolve({ destinations: [] }),
    supabase
      ? supabase
          .from("cms_tour_categories")
          .select("slug, name")
          .eq("is_enabled", true)
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: null }),
  ]);

  const heroFields = getVisibleServiceFields(searchFilters.config, "tours", "hero");
  const cmsDestinations = destinationsResult.destinations
    .filter((d) => d.isActive)
    .map((d) => d.name);
  const cmsCategories = (categoriesResult.data ?? []).map((c) => ({
    value: c.slug,
    label: c.name,
  }));

  return (
    <div className="tours-hub">
      <section className="tours-hero">
        <div className="tours-hero-media">
          <Image
            src="/hero/hero-006-ff87da9011.png"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="tours-hero-overlay" aria-hidden />
        </div>
        <div className="tours-hero-inner container">
          <header className="mh">
            <h1 className="mh-title">Discover tours and activities</h1>
            <p className="mh-lead">Guided tours, day trips and experiences, booked in minutes.</p>
          </header>
          <div className="tours-search-panel">
            <TourSearchForm
              heroFields={heroFields}
              cmsDestinations={cmsDestinations.length > 0 ? cmsDestinations : undefined}
              cmsCategories={cmsCategories.length > 0 ? cmsCategories : undefined}
            />
          </div>
        </div>
      </section>

      <ToursPopularCarousel />
      <div className="mh-end" aria-hidden />
    </div>
  );
}
