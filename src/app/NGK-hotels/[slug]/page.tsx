import "@/styles/common/gallery/masonry-gallery.css";
import "@/styles/common/detail/category-detail.css";
import "@/styles/common/price-cards/price-card.css";
import "@/styles/categories/hotels/hotel-single.css";

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductDetailSkeleton } from "@/components/ui/PageSkeletons";
import { HotelDetailContent } from "@/components/hotels/HotelDetailContent";
import { hotelsCatalog } from "@/data/mock/hotels";
import { findHotelBySlugOrId } from "@/lib/hotels/catalog-query";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateStaticParams() {
  return hotelsCatalog.flatMap((hotel) => [
    { slug: hotel.slug },
    ...(hotel.aliases ?? []).map((alias) => ({ slug: alias })),
  ]);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const hotel = findHotelBySlugOrId(slug);
  if (!hotel) return { title: "Hotel not found" };
  return {
    title: hotel.title,
    description: hotel.description.slice(0, 160),
  };
}

async function HotelDetailBody({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const hotel = findHotelBySlugOrId(slug);
  if (!hotel) notFound();

  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };

  return (
    <div className="hotel-detail">
      <div className="container">
        <nav className="td-crumb" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Home</Link>
            </li>
            <li>
              <Link href="/NGK-hotels">NGK Hotels</Link>
            </li>
            <li aria-current="page">
              <span>{hotel.title}</span>
            </li>
          </ol>
        </nav>
        <HotelDetailContent
          hotel={hotel}
          initialCheckIn={get("checkIn")}
          initialCheckOut={get("checkOut")}
          initialAdults={Number(get("adults") || "2")}
          initialChildren={Number(get("children") || "0")}
          initialRooms={Number(get("rooms") || "1")}
          nationality={get("nationality")}
        />
      </div>
    </div>
  );
}

export default function HotelDetailPage(props: PageProps) {
  return (
    <Suspense fallback={<ProductDetailSkeleton variant="hotel" />}>
      <HotelDetailBody {...props} />
    </Suspense>
  );
}
