"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { TourCard } from "@/components/tours/TourCard";
import { publicFeaturedTourCards } from "@/data/mock/featuredTourCards.public";
import { useOptionalStorefrontFeaturedCatalog } from "@/lib/catalog/storefront-featured-catalog-context";

export function ToursPopularCarousel() {
  const catalog = useOptionalStorefrontFeaturedCatalog();
  const sourceCards = catalog?.tourCards ?? publicFeaturedTourCards;
  const [filter, setFilter] = useState("All");
  const trackRef = useRef<HTMLDivElement>(null);

  const locations = useMemo(() => {
    const set = new Set<string>();
    for (const card of sourceCards) {
      const loc = card.variants[0]?.location ?? "";
      const city = loc.split(",")[0]?.trim();
      if (city) set.add(city.split("&")[0]?.trim() || city);
    }
    return ["All", ...Array.from(set).slice(0, 6)];
  }, [sourceCards]);

  const items = sourceCards.filter((card) => {
    if (filter === "All") return true;
    return card.variants.some((v) => v.location.toLowerCase().includes(filter.toLowerCase()));
  });

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    const card = el?.querySelector<HTMLElement>(".tour-card");
    const step = card ? card.offsetWidth + 12 : 340;
    el?.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="m15 9-2 6-4 2 2-6z" />
              </svg>
            </span>
            <span>Popular Tours</span>
          </h2>
          <Link className="fs-more" href="/tours/search">
            View All
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="fs-filters">
          {locations.map((f) => (
            <button
              key={f}
              type="button"
              className={`segmented-item fm-pick ${filter === f ? "is-active" : ""}`}
              onClick={() => setFilter(f)}
            >
              {f}
              {f === "All" ? ` (${sourceCards.length})` : ""}
            </button>
          ))}
        </div>

        <div className="fs-track" ref={trackRef}>
          {items.map((tour, i) => (
            <TourCard key={tour.id} tour={tour} index={Math.min(i, 7)} />
          ))}
          {items.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">
              {catalog?.tourCatalogStatus === "unavailable"
                ? "Tours are temporarily unavailable. Please check back shortly."
                : sourceCards.length === 0
                  ? "No published tours are available yet."
                  : "No tours match this filter yet."}
            </p>
          ) : null}
        </div>

        {items.length > 0 ? (
          <div className="fs-nav">
            <button type="button" className="fs-nav-btn" aria-label="Previous tours" onClick={() => scrollByCard(-1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <button type="button" className="fs-nav-btn" aria-label="Next tours" onClick={() => scrollByCard(1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
