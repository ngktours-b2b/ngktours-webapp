import type { CmsDestination } from "@/types/media";
import type { SearchFilterConfig } from "@/types/search-filters";

export const CMS_PAGE_KINDS = ["standard", "dynamic_template"] as const;
export type CmsPageKind = (typeof CMS_PAGE_KINDS)[number];

export const CMS_PAGE_STATUSES = ["draft", "published"] as const;
export type CmsPageStatus = (typeof CMS_PAGE_STATUSES)[number];

export const CMS_PAGE_CONTEXT_TYPES = ["destination"] as const;
export type CmsPageContextType = (typeof CMS_PAGE_CONTEXT_TYPES)[number];

/** Allowlisted section template keys (keep in sync with SQL cms_page_template_keys). */
export const CMS_SECTION_TEMPLATE_KEYS = [
  "hero_banner",
  "tour_cards",
  "package_cards",
  "destination_cards",
  "text_content",
  "promo_banner",
  "car_cards",
  "flight_cards",
  "stay_cards",
  "umrah_cards",
  "esim_cards",
  "blog_cards",
  "smart_reads",
  "mobile_apps",
] as const;

export type CmsSectionTemplateKey = (typeof CMS_SECTION_TEMPLATE_KEYS)[number];

export type CmsPageSectionSettings = Record<string, unknown>;

export type CmsPageSection = {
  id: string;
  templateKey: CmsSectionTemplateKey;
  enabled: boolean;
  settings: CmsPageSectionSettings;
};

export type CmsPageListItem = {
  id: string;
  slug: string;
  title: string;
  pageKind: CmsPageKind;
  contextType: CmsPageContextType | null;
  status: CmsPageStatus;
  updatedAt: string;
  publishedAt: string | null;
};

export type CmsPageEditorRecord = {
  id: string;
  slug: string;
  title: string;
  pageKind: CmsPageKind;
  contextType: CmsPageContextType | null;
  status: CmsPageStatus;
  draftSections: CmsPageSection[];
  publishedSections: CmsPageSection[];
  publishedAt: string | null;
  updatedAt: string;
};

export type PageRenderContext = {
  pageSlug: string;
  pageKind: CmsPageKind;
  destination?: CmsDestination;
  /** Active destinations for destination_cards and editor dropdowns. */
  destinations?: CmsDestination[];
  /** Enabled CMS tour categories for the home hero tour search panel. */
  tourCategories?: Array<{ value: string; label: string }>;
  /** CMS live preview uses draft; public uses published. */
  mode: "public" | "preview";
  /** Highlight this section instance in preview. */
  selectedSectionId?: string | null;
  /** Published (or preview draft) hero/search filter config when available. */
  searchFilterConfig?: SearchFilterConfig;
};

export type CmsPageActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  page?: CmsPageEditorRecord | null;
};
