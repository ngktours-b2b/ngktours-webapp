"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { TourCard } from "@/components/tours/TourCard";
import { publicFeaturedTourCards } from "@/data/mock/featuredTourCards.public";
import { useOptionalStorefrontFeaturedCatalog } from "@/lib/catalog/storefront-featured-catalog-context";

export function FeaturedTourCards() {
  const catalog = useOptionalStorefrontFeaturedCatalog();
  const sourceCards = catalog?.tourCards ?? publicFeaturedTourCards;
  const [filter, setFilter] = useState("All");
  const trackRef = useRef<HTMLDivElement>(null);
  const filters = useMemo(() => ["All", "Dubai", "Abu Dhabi", "Turkey", "Egypt", "Asia", "Jordan"], []);

  const items = sourceCards.filter((t) => {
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
            <span>Featured Tours</span>
          </h2>
          <Link className="fs-more" href="/tours">
            View all
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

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

        <div className="fs-track" ref={trackRef}>
          {items.map((tour, i) => (
            <TourCard key={tour.id} tour={tour} index={i} />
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
