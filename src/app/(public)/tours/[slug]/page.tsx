import "@/styles/common/gallery/masonry-gallery.css";
import "@/styles/common/detail/category-detail.css";
import "@/styles/common/price-cards/price-card.css";
import "@/styles/categories/tours/tour-price-card.css";

import type { Metadata } from "next";
import { ProductDetailPageShell } from "@/components/tours/ProductDetailPage";
import { toursCatalog } from "@/data/mock/tours";
import { buildLocalizedPathname } from "@/lib/i18n/locale-path";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { buildLocaleAlternates } from "@/lib/i18n/seo-alternates";
import { absoluteSiteUrl } from "@/lib/i18n/site-origin";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import { findProductBySlugOrId } from "@/lib/tours/catalog-query";
import { loadPublishedCmsTourBySlug } from "@/lib/tours/load-published-tours";
import {
  resolvePublishedTourSeoMetadata,
  shouldUseMockTourFallback,
} from "@/lib/tours/storefront-cms-tours";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateStaticParams() {
  return toursCatalog
    .filter((item) => item.kind === "tour")
    .flatMap((tour) => [
      { slug: tour.slug },
      ...(tour.aliases ?? []).map((alias) => ({ slug: alias })),
    ]);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const [supabase, requestLocale] = await Promise.all([
    createOptionalSupabaseServerClient(),
    getRequestLocale(),
  ]);
  const cmsResult = await loadPublishedCmsTourBySlug(supabase, slug);

  if (cmsResult.status === "ok" && cmsResult.tour) {
    const seo = resolvePublishedTourSeoMetadata(
      cmsResult.tour,
      requestLocale.locale,
    );
    const localizedPath = buildLocalizedPathname({
      pathnameWithoutLocale: seo.pathnameWithoutLocale,
      locale: requestLocale.locale,
    });
    const localeAlternates = buildLocaleAlternates({
      pathnameWithoutLocale: seo.pathnameWithoutLocale,
      translationReadyLocales: seo.translationReadyLocales,
    });
    const canonical =
      absoluteSiteUrl(localizedPath) ??
      localeAlternates.canonical ??
      localizedPath;

    return {
      title: seo.title,
      description: seo.description,
      alternates: {
        canonical,
        ...(Object.keys(localeAlternates.languages).length > 0
          ? { languages: localeAlternates.languages }
          : {}),
      },
    };
  }

  if (shouldUseMockTourFallback(cmsResult.status)) {
    const tour = findProductBySlugOrId(slug, "tour") ?? findProductBySlugOrId(slug);
    if (tour) {
      return {
        title: tour.title,
        description: tour.description.slice(0, 160),
      };
    }
  }

  return { title: "Tour not found" };
}

export default function TourDetailPage(props: PageProps) {
  return <ProductDetailPageShell {...props} kind="tour" />;
}
