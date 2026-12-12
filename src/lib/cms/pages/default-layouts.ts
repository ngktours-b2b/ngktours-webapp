import type { CmsPageSection } from "@/types/cms-pages";

function section(
  id: string,
  templateKey: CmsPageSection["templateKey"],
  settings: CmsPageSection["settings"] = {},
): CmsPageSection {
  return { id, templateKey, enabled: true, settings };
}

/** Hard-coded Home fallback matching today's storefront section order. */
export const DEFAULT_HOME_SECTIONS: CmsPageSection[] = [
  section("00000000-0000-4000-8000-000000000001", "hero_banner", {
    title: "Find your next adventure",
    subtitle:
      "Book flights, stays, tours, and more — all in one place with trusted travel partners.",
    ctaText: "Explore Destinations",
    ctaHref: "/destinations",
    showSearch: true,
  }),
  section("00000000-0000-4000-8000-000000000002", "tour_cards", {
    title: "Featured Tours",
    subtitle: "",
    limit: 8,
    layout: "slider",
    columns: 3,
    destinationSlug: "",
    sortBy: "popular",
    viewAllHref: "/tours/search",
  }),
  section("00000000-0000-4000-8000-000000000003", "package_cards", {
    title: "Featured Packages",
    subtitle: "",
    limit: 8,
    layout: "slider",
    columns: 3,
    destinationSlug: "",
    sortBy: "popular",
    viewAllHref: "/packages/search",
  }),
  section("00000000-0000-4000-8000-000000000004", "car_cards", {
    title: "Featured Cars / Transfers",
  }),
  section("00000000-0000-4000-8000-000000000005", "flight_cards", {
    title: "Featured Flights",
  }),
  section("00000000-0000-4000-8000-000000000006", "stay_cards", {
    title: "Featured Stays",
  }),
  section("00000000-0000-4000-8000-000000000007", "umrah_cards", {
    title: "Featured Umrah Packages",
  }),
  section("00000000-0000-4000-8000-000000000008", "esim_cards", {
    title: "eSIM",
  }),
  section("00000000-0000-4000-8000-000000000009", "blog_cards", {
    title: "Travel Blog",
  }),
  section("00000000-0000-4000-8000-00000000000a", "smart_reads", {
    title: "Smart Reads Before You Go",
  }),
  section("00000000-0000-4000-8000-00000000000b", "mobile_apps", {
    title: "Get the NGK App",
  }),
];

export const DEFAULT_ALL_DESTINATIONS_SECTIONS: CmsPageSection[] = [
  section("10000000-0000-4000-8000-000000000001", "hero_banner", {
    title: "Explore Destinations",
    subtitle: "Find places to visit with NGK Tours.",
    ctaText: "Browse Tours",
    ctaHref: "/tours",
    showSearch: false,
  }),
  section("10000000-0000-4000-8000-000000000002", "destination_cards", {
    title: "All Destinations",
    subtitle: "Active destinations from the CMS catalogue.",
    limit: 24,
    layout: "grid",
    columns: 3,
    destinationIds: [],
  }),
];

export const DEFAULT_DESTINATION_DETAIL_SECTIONS: CmsPageSection[] = [
  section("20000000-0000-4000-8000-000000000001", "hero_banner", {
    title: "",
    subtitle: "Discover tours and packages for this destination.",
    ctaText: "View Tours",
    ctaHref: "/tours/search",
    useDestinationNameAsTitle: true,
    showSearch: false,
  }),
  section("20000000-0000-4000-8000-000000000002", "tour_cards", {
    title: "Tours",
    subtitle: "",
    limit: 8,
    layout: "slider",
    columns: 3,
    destinationSlug: "",
    usePageDestination: true,
    sortBy: "popular",
    viewAllHref: "/tours/search",
  }),
  section("20000000-0000-4000-8000-000000000003", "package_cards", {
    title: "Packages",
    subtitle: "",
    limit: 8,
    layout: "slider",
    columns: 3,
    destinationSlug: "",
    usePageDestination: true,
    sortBy: "popular",
    viewAllHref: "/packages/search",
  }),
];

export function defaultSectionsForSlug(slug: string): CmsPageSection[] | null {
  switch (slug) {
    case "home":
      return DEFAULT_HOME_SECTIONS.map((s) => ({ ...s, settings: { ...s.settings } }));
    case "all-destinations":
      return DEFAULT_ALL_DESTINATIONS_SECTIONS.map((s) => ({
        ...s,
        settings: { ...s.settings },
      }));
    case "destination-detail":
      return DEFAULT_DESTINATION_DETAIL_SECTIONS.map((s) => ({
        ...s,
        settings: { ...s.settings },
      }));
    default:
      return null;
  }
}
