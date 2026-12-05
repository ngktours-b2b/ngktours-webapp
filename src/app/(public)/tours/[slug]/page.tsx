import "@/styles/common/gallery/masonry-gallery.css";
import "@/styles/common/detail/category-detail.css";
import "@/styles/common/price-cards/price-card.css";
import "@/styles/categories/tours/tour-price-card.css";

import type { Metadata } from "next";
import { ProductDetailPageShell } from "@/components/tours/ProductDetailPage";
import { toursCatalog } from "@/data/mock/tours";
import { findProductBySlugOrId } from "@/lib/tours/catalog-query";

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
  const tour = findProductBySlugOrId(slug, "tour") ?? findProductBySlugOrId(slug);
  if (!tour) return { title: "Tour not found" };
  return {
    title: tour.title,
    description: tour.description.slice(0, 160),
  };
}

export default function TourDetailPage(props: PageProps) {
  return <ProductDetailPageShell {...props} kind="tour" />;
}
