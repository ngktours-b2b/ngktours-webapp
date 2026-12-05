import "@/styles/common/search/category-search.css";
import "@/styles/common/filters/funnel-filters.css";
import "@/styles/categories/transfers/transfer-card.css";

import type { Metadata } from "next";
import { Suspense } from "react";
import { TransfersSearchClient } from "@/components/transfers/TransfersSearchClient";
import { SearchResultsSkeleton } from "@/components/ui/PageSkeletons";
import { filterTransfers } from "@/lib/transfers/catalog-query";
import { parseTransfersSearchParams } from "@/lib/transfers/search-url";

export const metadata: Metadata = {
  title: "Search Transfers",
  description: "Compare airport transfer vehicles by route, passengers, and price.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function TransfersSearchBody({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = parseTransfersSearchParams(raw);
  filterTransfers(params);
  return <TransfersSearchClient initialParams={params} />;
}

export default function TransfersSearchPage(props: PageProps) {
  return (
    <Suspense fallback={<SearchResultsSkeleton variant="transfers" />}>
      <TransfersSearchBody {...props} />
    </Suspense>
  );
}
