"use client";

import Link from "next/link";
import { HeroSection } from "@/components/home/HeroSection";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";
import { asRecord, readBoolean, readString } from "@/lib/cms/pages/settings-helpers";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

/**
 * Home / marketing hero. When `showSearch` is enabled (default on home),
 * renders the real storefront search tabs + filter panels.
 * Destination pages can disable search and use a simpler CTA banner.
 */
export function HeroBannerSection({ settings, context }: Props) {
  const record = asRecord(settings);
  const useDestinationName = readBoolean(record, "useDestinationNameAsTitle", false);
  const title =
    useDestinationName && context.destination
      ? context.destination.name
      : readString(record, "title", "Find your next adventure", 120);
  const subtitle = readString(
    record,
    "subtitle",
    "Book flights, stays, tours, and more — all in one place with trusted travel partners.",
    240,
  );
  const ctaText = readString(record, "ctaText", "", 80);
  const ctaHref = readString(record, "ctaHref", "/destinations", 200);
  const showSearch = readBoolean(record, "showSearch", context.pageSlug === "home");

  if (showSearch) {
    const cmsDestinations = (context.destinations ?? [])
      .filter((d) => d.isActive)
      .map((d) => d.name);
    return (
      <HeroSection
        title={title}
        subtitle={subtitle}
        searchFilterConfig={context.searchFilterConfig}
        cmsDestinations={cmsDestinations.length > 0 ? cmsDestinations : undefined}
        cmsCategories={context.tourCategories}
      />
    );
  }

  return (
    <section className="cms-hero-banner relative overflow-hidden bg-slate-900 text-white">
      <div
        className="absolute inset-0 bg-cover bg-center opacity-60"
        style={{ backgroundImage: "url(/hero/hero-006-ff87da9011.png)" }}
        aria-hidden
      />
      <div className="relative container mx-auto px-4 py-20 md:py-28">
        <h1 className="max-w-3xl text-3xl font-semibold tracking-tight md:text-5xl">{title}</h1>
        {subtitle ? (
          <p className="mt-4 max-w-2xl text-base text-slate-100 md:text-lg">{subtitle}</p>
        ) : null}
        {ctaText && ctaHref ? (
          <div className="mt-8">
            <Link
              href={ctaHref}
              className="inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              {ctaText}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
