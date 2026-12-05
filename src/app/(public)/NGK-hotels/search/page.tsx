import "@/styles/common/search/category-search.css";
import "@/styles/common/filters/funnel-filters.css";

import type { Metadata } from "next";
import { Suspense } from "react";
import { HotelsSearchClient } from "@/components/hotels/HotelsSearchClient";
import { SearchResultsSkeleton } from "@/components/ui/PageSkeletons";
import { filterHotels } from "@/lib/hotels/catalog-query";
import { parseHotelsSearchParams } from "@/lib/hotels/search-url";

export const metadata: Metadata = {
  title: "Search Hotels",
  description: "Filter and compare hotels by destination, dates, price, and amenities.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function HotelsSearchBody({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = parseHotelsSearchParams(raw);
  // Prefetch validates catalog wiring for the current query.
  filterHotels(params);
  return <HotelsSearchClient initialParams={params} />;
}

export default function HotelsSearchPage(props: PageProps) {
  return (
    <Suspense fallback={<SearchResultsSkeleton variant="hotels" />}>
      <HotelsSearchBody {...props} />
    </Suspense>
  );
}
