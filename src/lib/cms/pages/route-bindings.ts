import type { CmsPageContextType, CmsPageKind } from "@/types/cms-pages";

export type CmsPageRouteBinding = {
  slug: string;
  label: string;
  pageKind: CmsPageKind;
  contextType: CmsPageContextType | null;
  /** Human-readable path pattern for CMS UI. */
  pathPattern: string;
};

/** Known App Router bindings for CMS pages. */
export const CMS_PAGE_ROUTE_BINDINGS: CmsPageRouteBinding[] = [
  {
    slug: "home",
    label: "Home",
    pageKind: "standard",
    contextType: null,
    pathPattern: "/",
  },
  {
    slug: "all-destinations",
    label: "All Destinations",
    pageKind: "standard",
    contextType: null,
    pathPattern: "/destinations",
  },
  {
    slug: "destination-detail",
    label: "Destination Detail",
    pageKind: "dynamic_template",
    contextType: "destination",
    pathPattern: "/destinations/[slug]",
  },
];

export function getRouteBinding(slug: string): CmsPageRouteBinding | undefined {
  return CMS_PAGE_ROUTE_BINDINGS.find((binding) => binding.slug === slug);
}
