import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/styles/pages/home/hero.css";
import "@/styles/categories/tours/tour-card.css";
import "@/styles/categories/packages/package-card.css";

import { PageSectionsRenderer } from "@/components/storefront/PageSectionsRenderer";
import { TourCard } from "@/components/tours/TourCard";
import type { FeaturedTourCard } from "@/data/mock/featuredTourCards";
import { loadCanViewStorefrontPrices } from "@/lib/auth/load-can-view-storefront-prices";
import type { PublicFeaturedTourCard } from "@/lib/catalog/public-cards";
import { loadCmsDestinations } from "@/lib/cms/media";
import { defaultSectionsForSlug } from "@/lib/cms/pages/default-layouts";
import { loadPublishedPageLayout } from "@/lib/cms/pages/load-published-page";
import { isDestinationType } from "@/lib/cms/tours-master-validation";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import {
  attachReferencePricesToFeaturedCards,
  collectFeaturedCardTourIds,
} from "@/lib/tours/attach-card-reference-prices";
import { loadTourCardReferencePrices } from "@/lib/tours/load-tour-card-reference-prices";
import { loadPublishedCmsTours } from "@/lib/tours/load-published-tours";
import {
  adaptPublishedTourToFeaturedCard,
  selectCatalogRepresentativeTours,
} from "@/lib/tours/storefront-cms-tours";
import type { CmsDestination } from "@/types/media";
import { DESTINATION_TYPE_LABELS } from "@/types/tours-master";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return {
    title:
      slug
        .split("-")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ") || "Destination",
  };
}

function mapDestination(row: {
  id: string;
  slug: string;
  name: string;
  country_code: string;
  is_active: boolean;
  sort_order: number;
  parent_id?: string | null;
  destination_type?: string | null;
  cover_media_asset_id?: string | null;
}): CmsDestination {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    countryCode: row.country_code,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    parentId: row.parent_id ?? null,
    destinationType:
      row.destination_type && isDestinationType(row.destination_type)
        ? row.destination_type
        : "city",
    coverMediaAssetId: row.cover_media_asset_id ?? null,
  };
}

function collectDescendantIds(
  rootId: string,
  allDestinations: readonly CmsDestination[],
): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const d of allDestinations) {
      if (d.parentId && result.has(d.parentId) && !result.has(d.id)) {
        result.add(d.id);
        changed = true;
      }
    }
  }
  return result;
}

export default async function DestinationDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const fallbackSections = defaultSectionsForSlug("destination-detail") ?? [];

  if (!getOptionalSupabasePublicEnv()) {
    notFound();
  }

  const supabase = await createOptionalSupabaseServerClient();
  if (!supabase) {
    notFound();
  }

  const [
    { data: destinationRow, error: destinationError },
    layout,
    destinationsResult,
    publishedToursResult,
    requestLocale,
  ] = await Promise.all([
    supabase
      .from("cms_destinations")
      .select(
        "id, slug, name, country_code, is_active, sort_order, parent_id, destination_type, cover_media_asset_id",
      )
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle(),
    loadPublishedPageLayout(supabase, "destination-detail"),
    loadCmsDestinations(supabase),
    loadPublishedCmsTours(supabase),
    getRequestLocale(),
  ]);

  if (destinationError || !destinationRow) {
    notFound();
  }

  const destination = mapDestination(destinationRow);
  const allActiveDestinations = destinationsResult.destinations.filter((d) => d.isActive);
  const childDestinations = allActiveDestinations.filter(
    (d) => d.parentId === destination.id,
  );
  const scopeIds = collectDescendantIds(destination.id, allActiveDestinations);

  const canViewPrices = await loadCanViewStorefrontPrices();
  const publicDestinationCards =
    publishedToursResult.status === "ok"
      ? selectCatalogRepresentativeTours(
          publishedToursResult.tours.filter(
            (row) => row.destination && scopeIds.has(row.destination.id),
          ),
        ).map((tour) => adaptPublishedTourToFeaturedCard(tour, requestLocale.locale))
      : [];

  let destinationTourCards: Array<FeaturedTourCard | PublicFeaturedTourCard> =
    publicDestinationCards.map((card) => ({
      ...card,
      isMockPricing: false,
    }));

  if (canViewPrices && publicDestinationCards.length > 0) {
    const tourIds = collectFeaturedCardTourIds(publicDestinationCards);
    if (tourIds.length > 0) {
      const priceMap = await loadTourCardReferencePrices(supabase, tourIds);
      destinationTourCards = attachReferencePricesToFeaturedCards(
        publicDestinationCards,
        priceMap,
      );
    }
  }

  return (
    <>
      <PageSectionsRenderer
        sections={layout.sections.length > 0 ? layout.sections : fallbackSections}
        context={{
          pageSlug: layout.slug,
          pageKind: layout.pageKind,
          destination,
          destinations: destinationsResult.destinations,
          mode: "public",
        }}
      />

      {childDestinations.length > 0 ? (
        <section className="fs">
          <div className="container">
            <div className="fs-head">
              <h2 className="fs-title">
                <span>Explore {destination.name}</span>
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {childDestinations.map((child) => (
                <Link
                  key={child.id}
                  href={`/destinations/${child.slug}`}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                    {DESTINATION_TYPE_LABELS[child.destinationType ?? "city"]}
                  </p>
                  <h3 className="mt-1.5 text-lg font-semibold text-slate-900">
                    {child.name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Explore tours &amp; experiences
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {destinationTourCards.length > 0 ? (
        <section className="fs">
          <div className="container">
            <div className="fs-head">
              <h2 className="fs-title">
                <span>Tours in {destination.name}</span>
              </h2>
              <Link
                className="fs-more"
                href={`/tours/search?destination=${encodeURIComponent(destination.name)}`}
              >
                View All
              </Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {destinationTourCards.map((card, idx) => (
                <TourCard key={card.id} tour={card} index={Math.min(idx, 7)} />
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
