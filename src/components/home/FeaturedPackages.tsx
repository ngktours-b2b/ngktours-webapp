"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { PackageCardPro } from "@/components/packages/PackageCardPro";
import { featuredPackages } from "@/data/mock/featuredPackages";

export function FeaturedPackages() {
  const [filter, setFilter] = useState("All");
  const trackRef = useRef<HTMLDivElement>(null);
  const filters = useMemo(() => ["All", "Dubai", "Turkey", "Asia", "Europe"], []);

  const items = featuredPackages.filter((t) => {
    if (filter === "All") return true;
    if (filter === "Dubai") return t.location.includes("Dubai") || t.location.includes("Abu Dhabi");
    if (filter === "Turkey") return t.location.includes("Turkey");
    if (filter === "Asia") return /Bali|Maldives|Bangkok|Singapore/i.test(t.location + t.title);
    if (filter === "Europe") return /Paris|London|Istanbul/i.test(t.location);
    return true;
  });

  return (
    <section className="fs is-tint">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7l2-7z" />
              </svg>
            </span>
            <span>Featured Packages</span>
          </h2>
          <Link className="fs-more" href="/packages">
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
          {items.map((pkg) => (
            <PackageCardPro
              key={pkg.id}
              pkg={{
                id: pkg.id,
                slug: pkg.slug,
                href: `/packages/${pkg.slug}`,
                title: pkg.title,
                location: pkg.location,
                images: [
                  pkg.image,
                  "/featured/tours/tours-046-5cf4f5f584.jpg",
                  "/featured/tours/tours-047-e157ff80a2.jpg",
                ],
                badge: pkg.discount ? `${pkg.discount}% OFF` : "Best Seller",
                rating: pkg.rating,
                duration: `${pkg.days} ${pkg.days === 1 ? "Day" : "Days"}${pkg.nights > 0 ? ` / ${pkg.nights} ${pkg.nights === 1 ? "Night" : "Nights"}` : ""}`,
                currency: pkg.currency,
                price: pkg.price,
              }}
            />
          ))}
        </div>

        <div className="fs-nav">
          <button
            type="button"
            className="fs-nav-btn"
            aria-label="Previous packages"
            onClick={() => {
              const el = trackRef.current;
              const card = el?.querySelector<HTMLElement>(".fc");
              const step = card ? card.offsetWidth + 12 : 300;
              el?.scrollBy({ left: -step, behavior: "smooth" });
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="fs-nav-btn"
            aria-label="Next packages"
            onClick={() => {
              const el = trackRef.current;
              const card = el?.querySelector<HTMLElement>(".fc");
              const step = card ? card.offsetWidth + 12 : 300;
              el?.scrollBy({ left: step, behavior: "smooth" });
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
