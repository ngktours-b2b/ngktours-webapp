import {
  asRecord,
  basicTitleSettings,
  readBoolean,
  readEnum,
  readInt,
  readString,
  readStringArray,
} from "@/lib/cms/pages/settings-helpers";
import type { SectionSettingsField } from "@/lib/cms/pages/templates/types";
import type {
  CmsPageSectionSettings,
  CmsSectionTemplateKey,
} from "@/types/cms-pages";
import { CMS_SECTION_TEMPLATE_KEYS } from "@/types/cms-pages";

export type SectionTemplateMeta = {
  key: CmsSectionTemplateKey;
  displayName: string;
  description: string;
  category: "hero" | "catalog" | "content" | "promo" | "misc";
  allowMultiple: boolean;
  usesPageContext?: Array<"destination">;
  mockProductSource?: boolean;
  defaultSettings: CmsPageSectionSettings;
  settingsFields: SectionSettingsField[];
  validateSettings: (
    raw: unknown,
  ) => { ok: true; settings: CmsPageSectionSettings } | { ok: false; error: string };
};

function catalogCardValidator(defaults: {
  title: string;
  viewAllHref: string;
}): SectionTemplateMeta["validateSettings"] {
  return (raw) => {
    const record = asRecord(raw);
    return {
      ok: true,
      settings: {
        title: readString(record, "title", defaults.title, 120),
        subtitle: readString(record, "subtitle", "", 240),
        limit: readInt(record, "limit", 8, 1, 24),
        layout: readEnum(record, "layout", ["slider", "grid"] as const, "slider"),
        columns: readInt(record, "columns", 3, 1, 4),
        destinationSlug: readString(record, "destinationSlug", "", 80),
        usePageDestination: readBoolean(record, "usePageDestination", false),
        sortBy: readEnum(
          record,
          "sortBy",
          ["popular", "newest", "price_asc", "price_desc"] as const,
          "popular",
        ),
        viewAllHref: readString(record, "viewAllHref", defaults.viewAllHref, 200),
      },
    };
  };
}

const catalogCardFields = (includeDestination = true): SectionSettingsField[] => [
  { name: "title", label: "Title", type: "text" },
  { name: "subtitle", label: "Subtitle", type: "text" },
  { name: "limit", label: "Number of cards", type: "number", min: 1, max: 24 },
  {
    name: "layout",
    label: "Layout",
    type: "select",
    options: [
      { value: "slider", label: "Slider" },
      { value: "grid", label: "Grid" },
    ],
  },
  { name: "columns", label: "Columns", type: "number", min: 1, max: 4 },
  ...(includeDestination
    ? ([
        {
          name: "destinationSlug",
          label: "Destination filter",
          type: "destination_select",
          helpText: "Uses CMS destinations. Leave empty for all.",
        },
        {
          name: "usePageDestination",
          label: "Use current page destination (dynamic pages)",
          type: "boolean",
        },
      ] satisfies SectionSettingsField[])
    : []),
  {
    name: "sortBy",
    label: "Sort by",
    type: "select",
    options: [
      { value: "popular", label: "Popular" },
      { value: "newest", label: "Newest" },
      { value: "price_asc", label: "Price: low to high" },
      { value: "price_desc", label: "Price: high to low" },
    ],
  },
  { name: "viewAllHref", label: "View all link", type: "text" },
];

const titleOnlyFields: SectionSettingsField[] = [
  { name: "title", label: "Title", type: "text" },
  { name: "subtitle", label: "Subtitle", type: "text" },
];

function titleOnlyMeta(
  key: CmsSectionTemplateKey,
  displayName: string,
  description: string,
  defaultTitle: string,
): SectionTemplateMeta {
  return {
    key,
    displayName,
    description,
    category: "misc",
    allowMultiple: false,
    defaultSettings: { title: defaultTitle, subtitle: "" },
    settingsFields: titleOnlyFields,
    validateSettings: (raw) => basicTitleSettings(raw, { title: defaultTitle }),
  };
}

export const SECTION_TEMPLATE_META: SectionTemplateMeta[] = [
  {
    key: "hero_banner",
    displayName: "Hero Banner",
    description: "Large banner with heading, supporting text, and CTA.",
    category: "hero",
    allowMultiple: true,
    usesPageContext: ["destination"],
    defaultSettings: {
      title: "Find your next adventure",
      subtitle:
        "Book flights, stays, tours, and more — all in one place with trusted travel partners.",
      ctaText: "Explore Destinations",
      ctaHref: "/destinations",
      useDestinationNameAsTitle: false,
      showSearch: true,
    },
    settingsFields: [
      { name: "title", label: "Heading", type: "text" },
      { name: "subtitle", label: "Description", type: "textarea" },
      {
        name: "showSearch",
        label: "Show search / filter tabs (home hero)",
        type: "boolean",
      },
      { name: "ctaText", label: "Button text (when search is off)", type: "text" },
      { name: "ctaHref", label: "Button URL (when search is off)", type: "text" },
      {
        name: "useDestinationNameAsTitle",
        label: "Use destination name as heading on dynamic pages",
        type: "boolean",
      },
    ],
    validateSettings: (raw) => {
      const record = asRecord(raw);
      return {
        ok: true,
        settings: {
          title: readString(record, "title", "Find your next adventure", 120),
          subtitle: readString(record, "subtitle", "", 240),
          ctaText: readString(record, "ctaText", "Explore Destinations", 80),
          ctaHref: readString(record, "ctaHref", "/destinations", 200),
          useDestinationNameAsTitle: readBoolean(
            record,
            "useDestinationNameAsTitle",
            false,
          ),
          showSearch: readBoolean(record, "showSearch", true),
        },
      };
    },
  },
  {
    key: "tour_cards",
    displayName: "Tour Cards",
    description: "Featured tours carousel or grid. Product data is mock until catalogs ship.",
    category: "catalog",
    allowMultiple: true,
    usesPageContext: ["destination"],
    mockProductSource: true,
    defaultSettings: {
      title: "Featured Tours",
      subtitle: "",
      limit: 8,
      layout: "slider",
      columns: 3,
      destinationSlug: "",
      usePageDestination: false,
      sortBy: "popular",
      viewAllHref: "/tours/search",
    },
    settingsFields: catalogCardFields(),
    validateSettings: catalogCardValidator({
      title: "Featured Tours",
      viewAllHref: "/tours/search",
    }),
  },
  {
    key: "package_cards",
    displayName: "Package Cards",
    description: "Featured packages carousel or grid. Product data is mock until catalogs ship.",
    category: "catalog",
    allowMultiple: true,
    usesPageContext: ["destination"],
    mockProductSource: true,
    defaultSettings: {
      title: "Featured Packages",
      subtitle: "",
      limit: 8,
      layout: "slider",
      columns: 3,
      destinationSlug: "",
      usePageDestination: false,
      sortBy: "popular",
      viewAllHref: "/packages/search",
    },
    settingsFields: catalogCardFields(),
    validateSettings: catalogCardValidator({
      title: "Featured Packages",
      viewAllHref: "/packages/search",
    }),
  },
  {
    key: "destination_cards",
    displayName: "Destination Cards",
    description: "Cards linked to CMS destinations.",
    category: "catalog",
    allowMultiple: true,
    defaultSettings: {
      title: "All Destinations",
      subtitle: "",
      limit: 24,
      layout: "grid",
      columns: 3,
      destinationIds: [],
    },
    settingsFields: [
      { name: "title", label: "Title", type: "text" },
      { name: "subtitle", label: "Subtitle", type: "text" },
      { name: "limit", label: "Number of destinations", type: "number", min: 1, max: 48 },
      {
        name: "layout",
        label: "Layout",
        type: "select",
        options: [
          { value: "grid", label: "Grid" },
          { value: "slider", label: "Slider" },
        ],
      },
      { name: "columns", label: "Columns", type: "number", min: 1, max: 4 },
      {
        name: "destinationIds",
        label: "Selected destinations",
        type: "destination_multi",
        helpText: "Leave empty to show all active destinations.",
      },
    ],
    validateSettings: (raw) => {
      const record = asRecord(raw);
      return {
        ok: true,
        settings: {
          title: readString(record, "title", "All Destinations", 120),
          subtitle: readString(record, "subtitle", "", 240),
          limit: readInt(record, "limit", 24, 1, 48),
          layout: readEnum(record, "layout", ["grid", "slider"] as const, "grid"),
          columns: readInt(record, "columns", 3, 1, 4),
          destinationIds: readStringArray(record, "destinationIds", 48),
        },
      };
    },
  },
  {
    key: "text_content",
    displayName: "Text / Content",
    description: "Simple heading and body text block.",
    category: "content",
    allowMultiple: true,
    defaultSettings: { title: "", body: "" },
    settingsFields: [
      { name: "title", label: "Heading", type: "text" },
      { name: "body", label: "Body", type: "textarea" },
    ],
    validateSettings: (raw) => {
      const record = asRecord(raw);
      return {
        ok: true,
        settings: {
          title: readString(record, "title", "", 120),
          body: readString(record, "body", "", 4000),
        },
      };
    },
  },
  {
    key: "promo_banner",
    displayName: "Promotional Banner",
    description: "Promotional strip with CTA.",
    category: "promo",
    allowMultiple: true,
    defaultSettings: {
      title: "Get Exclusive Travel Deals",
      subtitle: "Stay inspired with curated offers from NGK Tours.",
      ctaText: "Browse Tours",
      ctaHref: "/tours",
    },
    settingsFields: [
      { name: "title", label: "Heading", type: "text" },
      { name: "subtitle", label: "Description", type: "textarea" },
      { name: "ctaText", label: "Button text", type: "text" },
      { name: "ctaHref", label: "Button URL", type: "text" },
    ],
    validateSettings: (raw) => {
      const record = asRecord(raw);
      return {
        ok: true,
        settings: {
          title: readString(record, "title", "Get Exclusive Travel Deals", 120),
          subtitle: readString(record, "subtitle", "", 240),
          ctaText: readString(record, "ctaText", "Browse Tours", 80),
          ctaHref: readString(record, "ctaHref", "/tours", 200),
        },
      };
    },
  },
  titleOnlyMeta(
    "car_cards",
    "Car / Transfer Cards",
    "Existing featured cars section (mock data).",
    "Featured Cars / Transfers",
  ),
  titleOnlyMeta(
    "flight_cards",
    "Flight Cards",
    "Existing featured flights section (mock data).",
    "Featured Flights",
  ),
  titleOnlyMeta(
    "stay_cards",
    "Stay Cards",
    "Existing featured stays section (mock data).",
    "Featured Stays",
  ),
  titleOnlyMeta(
    "umrah_cards",
    "Umrah Cards",
    "Existing featured Umrah section (mock data).",
    "Featured Umrah Packages",
  ),
  titleOnlyMeta("esim_cards", "eSIM Cards", "Existing eSIM section (mock data).", "eSIM"),
  titleOnlyMeta(
    "blog_cards",
    "Blog Cards",
    "Existing travel blog section (mock data).",
    "Travel Blog",
  ),
  titleOnlyMeta(
    "smart_reads",
    "Smart Reads",
    "Existing Smart Reads section.",
    "Smart Reads Before You Go",
  ),
  titleOnlyMeta(
    "mobile_apps",
    "Mobile Apps",
    "Existing mobile apps promo section.",
    "Get the NGK App",
  ),
];

const metaByKey = new Map(
  SECTION_TEMPLATE_META.map((template) => [template.key, template] as const),
);

export function getSectionTemplateMeta(
  key: string,
): SectionTemplateMeta | undefined {
  return metaByKey.get(key as CmsSectionTemplateKey);
}

export function listSectionTemplateMeta(): SectionTemplateMeta[] {
  return SECTION_TEMPLATE_META.slice();
}

export function isKnownTemplateKey(key: string): key is CmsSectionTemplateKey {
  return (CMS_SECTION_TEMPLATE_KEYS as readonly string[]).includes(key);
}

export function assertRegistryComplete(): void {
  for (const key of CMS_SECTION_TEMPLATE_KEYS) {
    if (!metaByKey.has(key)) {
      throw new Error(`Missing section template registry entry for ${key}`);
    }
  }
}
