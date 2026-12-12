import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ProductDetailSkeleton } from "@/components/ui/PageSkeletons";
import { PackageBookingSidebar } from "@/components/packages/PackageBookingSidebar";
import { TourBookingSidebar } from "@/components/tours/TourBookingSidebar";
import { TourDetailContent } from "@/components/tours/TourDetailContent";
import { TourMasonryGallery } from "@/components/tours/TourMasonryGallery";
import { loadCanViewStorefrontPrices } from "@/lib/auth/load-can-view-storefront-prices";
import { isPricedTour, toPublicTour, type PublicTour } from "@/lib/catalog/public-cards";
import { destinations } from "@/data/mock/tours/destinations";
import { buildLocalizedPathname } from "@/lib/i18n/locale-path";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { createOptionalSupabaseServerClient } from "@/lib/supabase/server";
import { findProductBySlugOrId, listTourDepartures } from "@/lib/tours/catalog-query";
import { loadPublishedCmsTourBySlug } from "@/lib/tours/load-published-tours";
import { productBasePath } from "@/lib/tours/paths";
import { getTourDetailLabels } from "@/lib/tours/tour-detail-labels";
import {
  adaptPublishedTourToDetailModel,
  resolveLegacyVariantRedirectSlug,
  shouldUseMockTourFallback,
  type StorefrontTourVariation,
  type StorefrontVariantLink,
} from "@/lib/tours/storefront-cms-tours";
import type { ProductKind, Tour } from "@/types/tours";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function ProductDetailBody({
  params,
  searchParams,
  kind,
}: PageProps & { kind: ProductKind }) {
  const { slug } = await params;
  const sp = await searchParams;
  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const requestedVariantSlug = get("variant") || null;

  let product: Tour | PublicTour | null = null;
  let cmsTourId: string | null = null;
  let variations: StorefrontTourVariation[] = [];
  let variantLinks: StorefrontVariantLink[] = [];
  let destinationName: string | null = null;
  const requestLocale = await getRequestLocale();
  const activeLocale = requestLocale.locale;
  const detailLabels = getTourDetailLabels(activeLocale);

  if (kind === "tour") {
    const supabase = await createOptionalSupabaseServerClient();
    const cmsResult = await loadPublishedCmsTourBySlug(supabase, slug);

    if (cmsResult.status === "ok" && cmsResult.tour) {
      cmsTourId = cmsResult.tour.id;
      // Gracefully redirect legacy ?variant=<slug> URLs to the migrated independent sibling tour
      if (requestedVariantSlug) {
        const targetSlug = resolveLegacyVariantRedirectSlug(
          cmsResult.tour,
          requestedVariantSlug,
        );
        if (targetSlug) {
          redirect(
            buildLocalizedPathname({
              pathnameWithoutLocale: `/tours/${targetSlug}`,
              locale: requestLocale.locale,
            }),
          );
        }
      }

      const adapted = adaptPublishedTourToDetailModel(
        cmsResult.tour,
        requestLocale.locale,
      );
      product = adapted.tour;
      variations = adapted.variations;
      variantLinks = adapted.variantLinks;
      destinationName = adapted.tour.location || null;
    } else if (shouldUseMockTourFallback(cmsResult.status)) {
      const mockProduct = findProductBySlugOrId(slug);
      if (mockProduct) {
        product = mockProduct;
      }
    }
  } else {
    // Packages remain on their separate mock catalog in this phase
    const mockProduct = findProductBySlugOrId(slug);
    if (mockProduct) {
      product = mockProduct;
    }
  }

  if (!product) notFound();

  // Wrong funnel URL → send users to the correct tours/packages path
  if (product.kind !== kind) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      if (typeof value === "string") qs.set(key, value);
      else if (Array.isArray(value) && value[0]) qs.set(key, value[0]);
    }
    const suffix = qs.toString() ? `?${qs}` : "";
    redirect(`${productBasePath(product.kind)}/${product.slug}${suffix}`);
  }

  const canViewPrices = await loadCanViewStorefrontPrices();
  const mockDestination = destinations.find((d) => d.id === product.destinationId);
  const breadcrumbDestination = destinationName ?? mockDestination?.name ?? null;
  const galleryImages = product.gallery?.length
    ? Array.from(new Set([product.image, ...product.gallery]))
    : [product.image];
  const pricedTour = isPricedTour(product) ? product : null;
  const sidebarTour: Tour | PublicTour =
    kind === "tour" && !canViewPrices && pricedTour ? toPublicTour(pricedTour) : product;
  const departures = canViewPrices && pricedTour ? listTourDepartures(pricedTour.id) : [];
  const adults = Number(get("adults") || "1");
  const children = Number(get("children") || "0");
  const date = get("date") || undefined;
  const hubLabel = kind === "package" ? detailLabels.packages : detailLabels.tours;
  const homeHref = buildLocalizedPathname({
    pathnameWithoutLocale: "/",
    locale: activeLocale,
  });
  const hubHref = buildLocalizedPathname({
    pathnameWithoutLocale: productBasePath(kind),
    locale: activeLocale,
  });
  const detailPath = buildLocalizedPathname({
    pathnameWithoutLocale: `${productBasePath(kind)}/${product.slug}`,
    locale: activeLocale,
  });

  return (
    <>
      <nav className="td-crumb" aria-label="Breadcrumb">
        <ol>
          <li>
            <Link href={homeHref}>{detailLabels.home}</Link>
          </li>
          <li>
            <Link href={hubHref}>{hubLabel}</Link>
          </li>
          {breadcrumbDestination ? (
            <li>
              <Link
                href={`${buildLocalizedPathname({
                  pathnameWithoutLocale: `${productBasePath(kind)}/search`,
                  locale: activeLocale,
                })}?destination=${encodeURIComponent(breadcrumbDestination)}`}
              >
                {breadcrumbDestination}
              </Link>
            </li>
          ) : null}
          <li aria-current="page">
            <span>{product.title}</span>
          </li>
        </ol>
      </nav>

      <TourMasonryGallery
        images={galleryImages}
        title={product.title}
        videoUrl={
          "videoUrl" in product && product.videoUrl
            ? product.videoUrl
            : "https://www.youtube.com/watch?v=1K8yi05vF8A"
        }
      />

      <div className="td-layout">
        <TourDetailContent
          tour={product}
          variations={variations}
          variantLinks={variantLinks}
          initialVariationSlug={requestedVariantSlug}
          locale={activeLocale}
        />
        {kind === "package" && pricedTour ? (
          <PackageBookingSidebar
            tour={pricedTour}
            departures={listTourDepartures(pricedTour.id)}
            initialDate={date}
            initialAdults={Number.isFinite(adults) && adults > 0 ? adults : 1}
            initialChildren={Number.isFinite(children) && children >= 0 ? children : 0}
          />
        ) : (
          <TourBookingSidebar
            tour={sidebarTour}
            departures={departures}
            canViewPrices={canViewPrices}
            cmsTourId={canViewPrices ? cmsTourId : null}
            detailPath={detailPath}
            initialDate={date}
            initialAdults={Number.isFinite(adults) && adults > 0 ? adults : 1}
            initialChildren={Number.isFinite(children) && children >= 0 ? children : 0}
          />
        )}
      </div>
    </>
  );
}

export function ProductDetailPageShell({
  kind,
  ...props
}: PageProps & { kind: ProductKind }) {
  return (
    <Suspense fallback={<ProductDetailSkeleton variant={kind} />}>
      <div className="tour-detail">
        <div className="container">
          <ProductDetailBody {...props} kind={kind} />
        </div>
      </div>
    </Suspense>
  );
}
