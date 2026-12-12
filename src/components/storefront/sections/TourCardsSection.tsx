"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { TourCard } from "@/components/tours/TourCard";
import { publicFeaturedTourCards } from "@/data/mock/featuredTourCards.public";
import {
  asRecord,
  readBoolean,
  readEnum,
  readInt,
  readString,
} from "@/lib/cms/pages/settings-helpers";
import { useOptionalStorefrontFeaturedCatalog } from "@/lib/catalog/storefront-featured-catalog-context";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

export function TourCardsSection({ settings, context }: Props) {
  const catalog = useOptionalStorefrontFeaturedCatalog();
  const sourceCards = catalog?.tourCards ?? publicFeaturedTourCards;
  const record = asRecord(settings);
  const title = readString(record, "title", "Featured Tours", 120);
  const subtitle = readString(record, "subtitle", "", 240);
  const limit = readInt(record, "limit", 8, 1, 24);
  const layout = readEnum(record, "layout", ["slider", "grid"] as const, "slider");
  const viewAllHref = readString(record, "viewAllHref", "/tours/search", 200);
  const usePageDestination = readBoolean(record, "usePageDestination", false);
  const destinationSlug = usePageDestination
    ? context.destination?.slug ?? ""
    : readString(record, "destinationSlug", "", 80);

  const [filter, setFilter] = useState("All");
  const trackRef = useRef<HTMLDivElement>(null);
  const filters = useMemo(
    () => ["All", "Dubai", "Abu Dhabi", "Turkey", "Egypt", "Asia", "Jordan"],
    [],
  );

  const items = useMemo(() => {
    const list = sourceCards.filter((t) => {
      if (destinationSlug) {
        const loc = t.variants.map((v) => v.location).join(" ");
        const destName = context.destination?.name ?? destinationSlug;
        return new RegExp(destName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(
          loc,
        );
      }
      if (filter === "All") return true;
      const loc = t.variants.map((v) => v.location).join(" ");
      if (filter === "Dubai") return /Dubai/i.test(loc);
      if (filter === "Abu Dhabi") return /Abu Dhabi/i.test(loc);
      if (filter === "Turkey") return /Turkey|Istanbul|Cappadocia|Göreme|Hagia Sophia/i.test(loc);
      if (filter === "Egypt") return /Egypt|Giza|Cairo|Nile/i.test(loc);
      if (filter === "Asia") return /Bali|Maldives|Ubud|Malé/i.test(loc);
      if (filter === "Jordan") return /Jordan|Petra|Wadi Rum/i.test(loc);
      return true;
    });
    return list.slice(0, limit);
  }, [destinationSlug, filter, limit, context.destination?.name, sourceCards]);

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    const card = el?.querySelector<HTMLElement>(".tour-card");
    const step = card ? card.offsetWidth + 12 : 340;
    el?.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section className={`fs ${layout === "grid" ? "cms-section-grid" : ""}`}>
      <div className="container">
        <div className="fs-head">
          <div>
            <h2 className="fs-title">
              <span>{title}</span>
            </h2>
            {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
          </div>
          {viewAllHref ? (
            <Link className="fs-more" href={viewAllHref}>
              View all
            </Link>
          ) : null}
        </div>

        {!destinationSlug ? (
          <div className="fs-filters">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                className={`segmented-item fm-pick ${filter === f ? "is-active" : ""}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
        ) : null}

        <div className={layout === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "fs-track"} ref={trackRef}>
          {items.map((tour, i) => (
            <TourCard key={tour.id} tour={tour} index={i} />
          ))}
          {items.length === 0 ? (
            <p className="text-sm text-slate-500">
              {catalog?.tourCatalogStatus === "unavailable"
                ? "Tours are temporarily unavailable. Please check back shortly."
                : sourceCards.length === 0
                  ? "No published tours are available yet."
                  : "No tours match this filter yet."}
            </p>
          ) : null}
        </div>

        {layout === "slider" ? (
          <div className="fs-nav">
            <button type="button" className="fs-nav-btn" aria-label="Previous tours" onClick={() => scrollByCard(-1)}>
              ‹
            </button>
            <button type="button" className="fs-nav-btn" aria-label="Next tours" onClick={() => scrollByCard(1)}>
              ›
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
