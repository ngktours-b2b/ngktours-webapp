import "@/styles/common/search/category-search.css";
import "@/styles/common/filters/funnel-filters.css";

import type { Metadata } from "next";
import { Suspense } from "react";
import { ToursSearchClient } from "@/components/tours/ToursSearchClient";
import { SearchResultsSkeleton } from "@/components/ui/PageSkeletons";
import { filterTours } from "@/lib/tours/catalog-query";
import { parseToursSearchParams } from "@/lib/tours/search-url";

export const metadata: Metadata = {
  title: "Search Tours",
  description: "Filter and compare tours by destination, date, price, and inclusions.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function ToursSearchBody({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = parseToursSearchParams(raw);
  const initialResults = filterTours(params, "tour");
  return <ToursSearchClient initialParams={params} initialResults={initialResults} kind="tour" />;
}

export default function ToursSearchPage(props: PageProps) {
  return (
    <Suspense fallback={<SearchResultsSkeleton variant="tours" />}>
      <ToursSearchBody {...props} />
    </Suspense>
  );
}
