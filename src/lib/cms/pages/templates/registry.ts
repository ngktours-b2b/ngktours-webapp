import { HeroBannerSection } from "@/components/storefront/sections/HeroBannerSection";
import { TourCardsSection } from "@/components/storefront/sections/TourCardsSection";
import { PackageCardsSection } from "@/components/storefront/sections/PackageCardsSection";
import { DestinationCardsSection } from "@/components/storefront/sections/DestinationCardsSection";
import { TextContentSection } from "@/components/storefront/sections/TextContentSection";
import { PromoBannerSection } from "@/components/storefront/sections/PromoBannerSection";
import {
  BlogCardsSection,
  CarCardsSection,
  EsimCardsSection,
  FlightCardsSection,
  MobileAppsSection,
  SmartReadsSection,
  StayCardsSection,
  UmrahCardsSection,
} from "@/components/storefront/sections/LegacyHomeSections";
import {
  assertRegistryComplete as assertMetaComplete,
  getSectionTemplateMeta,
  isKnownTemplateKey,
  listSectionTemplateMeta,
  SECTION_TEMPLATE_META,
} from "@/lib/cms/pages/templates/definitions";
import type { SectionTemplateDefinition } from "@/lib/cms/pages/templates/types";
import type { CmsSectionTemplateKey } from "@/types/cms-pages";

const COMPONENTS: Record<
  CmsSectionTemplateKey,
  SectionTemplateDefinition["Component"]
> = {
  hero_banner: HeroBannerSection,
  tour_cards: TourCardsSection,
  package_cards: PackageCardsSection,
  destination_cards: DestinationCardsSection,
  text_content: TextContentSection,
  promo_banner: PromoBannerSection,
  car_cards: CarCardsSection,
  flight_cards: FlightCardsSection,
  stay_cards: StayCardsSection,
  umrah_cards: UmrahCardsSection,
  esim_cards: EsimCardsSection,
  blog_cards: BlogCardsSection,
  smart_reads: SmartReadsSection,
  mobile_apps: MobileAppsSection,
};

export const SECTION_TEMPLATES: SectionTemplateDefinition[] =
  SECTION_TEMPLATE_META.map((meta) => ({
    ...meta,
    Component: COMPONENTS[meta.key],
  }));

const byKey = new Map(
  SECTION_TEMPLATES.map((template) => [template.key, template] as const),
);

export function getSectionTemplate(
  key: string,
): SectionTemplateDefinition | undefined {
  return byKey.get(key as CmsSectionTemplateKey);
}

export function listSectionTemplates(): SectionTemplateDefinition[] {
  return SECTION_TEMPLATES.slice();
}

export {
  getSectionTemplateMeta,
  isKnownTemplateKey,
  listSectionTemplateMeta,
};

export function assertRegistryComplete(): void {
  assertMetaComplete();
  for (const meta of listSectionTemplateMeta()) {
    if (!COMPONENTS[meta.key]) {
      throw new Error(`Missing section component for ${meta.key}`);
    }
  }
}
