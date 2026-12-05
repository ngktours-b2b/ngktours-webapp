import "@/styles/common/search/category-search.css";
import "@/styles/common/filters/funnel-filters.css";

import type { Metadata } from "next";
import { Suspense } from "react";
import { ToursSearchClient } from "@/components/tours/ToursSearchClient";
import { SearchResultsSkeleton } from "@/components/ui/PageSkeletons";
import { filterPackages } from "@/lib/tours/catalog-query";
import { parseToursSearchParams } from "@/lib/tours/search-url";

export const metadata: Metadata = {
  title: "Search Packages",
  description: "Filter and compare holiday packages by destination, date, price, and inclusions.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function PackagesSearchBody({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = parseToursSearchParams(raw);
  const initialResults = filterPackages(params);
  return <ToursSearchClient initialParams={params} initialResults={initialResults} kind="package" />;
}

export default function PackagesSearchPage(props: PageProps) {
  return (
    <Suspense fallback={<SearchResultsSkeleton variant="packages" />}>
      <PackagesSearchBody {...props} />
    </Suspense>
  );
}
