import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ProductDetailSkeleton } from "@/components/ui/PageSkeletons";
import { PackageBookingSidebar } from "@/components/packages/PackageBookingSidebar";
import { TourBookingSidebar } from "@/components/tours/TourBookingSidebar";
import { TourDetailContent } from "@/components/tours/TourDetailContent";
import { TourMasonryGallery } from "@/components/tours/TourMasonryGallery";
import { destinations } from "@/data/mock/tours/destinations";
import { findProductBySlugOrId, listTourDepartures } from "@/lib/tours/catalog-query";
import { productBasePath, productLabel, productSearchHref } from "@/lib/tours/paths";
import type { ProductKind } from "@/types/tours";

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
  const product = findProductBySlugOrId(slug);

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

  const destination = destinations.find((d) => d.id === product.destinationId);
  const galleryImages = product.gallery?.length
    ? [product.image, ...product.gallery]
    : [product.image];
  const departures = listTourDepartures(product.id);
  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const adults = Number(get("adults") || "1");
  const children = Number(get("children") || "0");
  const date = get("date") || undefined;
  const hubLabel = productLabel(kind);
  const hubHref = productBasePath(kind);

  return (
    <>
      <nav className="td-crumb" aria-label="Breadcrumb">
        <ol>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <Link href={hubHref}>{hubLabel}</Link>
          </li>
          {destination ? (
            <li>
              <Link href={productSearchHref(kind, `destination=${encodeURIComponent(destination.name)}`)}>
                {destination.name}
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
        videoUrl={product.videoUrl ?? "https://www.youtube.com/watch?v=1K8yi05vF8A"}
      />

      <div className="td-layout">
        <TourDetailContent tour={product} />
        {kind === "package" ? (
          <PackageBookingSidebar
            tour={product}
            departures={departures}
            initialDate={date}
            initialAdults={Number.isFinite(adults) && adults > 0 ? adults : 1}
            initialChildren={Number.isFinite(children) && children >= 0 ? children : 0}
          />
        ) : (
          <TourBookingSidebar
            tour={product}
            departures={departures}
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
