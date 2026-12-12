"use client";

import type { ReactNode } from "react";
import { FeaturedBlogs } from "@/components/home/FeaturedBlogs";
import { FeaturedCars } from "@/components/home/FeaturedCars";
import { FeaturedEsim } from "@/components/home/FeaturedEsim";
import { FeaturedFlights } from "@/components/home/FeaturedFlights";
import { FeaturedStays } from "@/components/home/FeaturedStays";
import { FeaturedUmrah } from "@/components/home/FeaturedUmrah";
import { MobileApps } from "@/components/home/MobileApps";
import { SmartReads } from "@/components/home/SmartReads";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";
import type { CmsSectionTemplateKey } from "@/types/cms-pages";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

function wrap(title: string | undefined, children: ReactNode) {
  if (!title) return children;
  return (
    <div className="cms-legacy-section">
      <div className="container pt-6">
        <p className="sr-only">{title}</p>
      </div>
      {children}
    </div>
  );
}

function titleOf(settings: CmsPageSectionSettings): string | undefined {
  const value = settings.title;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function CarCardsSection(props: Props) {
  return wrap(titleOf(props.settings), <FeaturedCars />);
}

export function FlightCardsSection(props: Props) {
  return wrap(titleOf(props.settings), <FeaturedFlights />);
}

export function StayCardsSection(props: Props) {
  return wrap(titleOf(props.settings), <FeaturedStays />);
}

export function UmrahCardsSection(props: Props) {
  return wrap(titleOf(props.settings), <FeaturedUmrah />);
}

export function EsimCardsSection(props: Props) {
  return wrap(titleOf(props.settings), <FeaturedEsim />);
}

export function BlogCardsSection(props: Props) {
  return wrap(titleOf(props.settings), <FeaturedBlogs />);
}

export function SmartReadsSection(props: Props) {
  return wrap(titleOf(props.settings), <SmartReads />);
}

export function MobileAppsSection(props: Props) {
  return wrap(titleOf(props.settings), <MobileApps />);
}

export const LEGACY_HOME_TEMPLATE_KEYS = [
  "car_cards",
  "flight_cards",
  "stay_cards",
  "umrah_cards",
  "esim_cards",
  "blog_cards",
  "smart_reads",
  "mobile_apps",
] as const satisfies readonly CmsSectionTemplateKey[];
