"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { PackageCardPro } from "@/components/packages/PackageCardPro";
import { listFeaturedPackages } from "@/lib/tours/catalog-query";
import { discountedAdultPrice } from "@/lib/tours/pricing";
import { productDetailHref } from "@/lib/tours/paths";

export function PackagesPopularCarousel() {
  const all = useMemo(() => listFeaturedPackages(), []);
  const [filter, setFilter] = useState("All");
  const trackRef = useRef<HTMLDivElement>(null);

  const locations = useMemo(() => {
    const set = new Set<string>();
    for (const t of all) {
      const city = t.location.split(",")[0]?.trim();
      if (city) set.add(city);
    }
    return ["All", ...Array.from(set).slice(0, 6)];
  }, [all]);

  const items = all.filter((t) => {
    if (filter === "All") return true;
    return t.location.toLowerCase().includes(filter.toLowerCase());
  });

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    const card = el?.querySelector<HTMLElement>(".fc");
    const step = card ? card.offsetWidth + 16 : 300;
    el?.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7l2-7z" />
              </svg>
            </span>
            <span>Popular Packages</span>
          </h2>
          <Link className="fs-more" href="/packages/search">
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
              {f === "All" ? ` (${all.length})` : ""}
            </button>
          ))}
        </div>

        <div className="fs-track" ref={trackRef}>
          {items.map((pkg) => {
            const price = discountedAdultPrice(pkg);
            const gallery = pkg.gallery?.length
              ? [pkg.image, ...pkg.gallery.slice(0, 2)]
              : [
                  pkg.image,
                  "/featured/tours/tours-046-5cf4f5f584.jpg",
                  "/featured/tours/tours-047-e157ff80a2.jpg",
                ];
            return (
              <PackageCardPro
                key={pkg.id}
                pkg={{
                  id: pkg.id,
                  slug: pkg.slug,
                  href: productDetailHref(pkg),
                  title: pkg.title,
                  location: pkg.location,
                  images: gallery,
                  badge: pkg.discount ? `-${pkg.discount}% OFF` : "Best Seller",
                  rating: pkg.rating,
                  reviewCount: pkg.reviewCount,
                  duration: `${pkg.durationDays} ${pkg.durationDays === 1 ? "Day" : "Days"}${pkg.durationNights > 0 ? ` / ${pkg.durationNights} ${pkg.durationNights === 1 ? "Night" : "Nights"}` : ""}`,
                  currency: pkg.currency,
                  price,
                  inclusions: pkg.inclusions?.length ? pkg.inclusions.slice(0, 4) : undefined,
                }}
              />
            );
          })}
        </div>

        <div className="fs-nav">
          <button type="button" className="fs-nav-btn" aria-label="Previous" onClick={() => scrollByCard(-1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button type="button" className="fs-nav-btn" aria-label="Next" onClick={() => scrollByCard(1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
