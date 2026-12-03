import "@/styles/common/gallery/masonry-gallery.css";
import "@/styles/common/detail/category-detail.css";
import "@/styles/common/price-cards/price-card.css";
import "@/styles/categories/cars/car-specific.css";

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductDetailSkeleton } from "@/components/ui/PageSkeletons";
import { TransferDetailContent } from "@/components/transfers/TransferDetailContent";
import { transfersCatalog } from "@/data/mock/transfers";
import { findTransferBySlugOrId } from "@/lib/transfers/catalog-query";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateStaticParams() {
  return transfersCatalog.flatMap((v) => [
    { slug: v.slug },
    ...(v.aliases ?? []).map((alias) => ({ slug: alias })),
  ]);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const vehicle = findTransferBySlugOrId(slug);
  if (!vehicle) return { title: "Transfer not found" };
  return {
    title: vehicle.title,
    description: vehicle.description.slice(0, 160),
  };
}

async function TransferDetailBody({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const vehicle = findTransferBySlugOrId(slug);
  if (!vehicle) notFound();

  const get = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };

  return (
    <div className="transfer-detail">
      <div className="container">
        <nav className="td-crumb" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Home</Link>
            </li>
            <li>
              <Link href="/transfers">Transfers</Link>
            </li>
            <li aria-current="page">
              <span>{vehicle.title}</span>
            </li>
          </ol>
        </nav>
        <TransferDetailContent
          vehicle={vehicle}
          initialPickup={get("pickup")}
          initialDropoff={get("dropoff")}
          initialDate={get("date")}
          initialTime={get("time") || "10:00"}
          initialPassengers={Number(get("passengers") || "2")}
        />
      </div>
    </div>
  );
}

export default function TransferDetailPage(props: PageProps) {
  return (
    <Suspense fallback={<ProductDetailSkeleton variant="transfer" />}>
      <TransferDetailBody {...props} />
    </Suspense>
  );
}
