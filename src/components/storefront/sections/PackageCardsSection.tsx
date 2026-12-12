"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { PackageCardPro } from "@/components/packages/PackageCardPro";
import { featuredPackages } from "@/data/mock/featuredPackages";
import {
  asRecord,
  readBoolean,
  readEnum,
  readInt,
  readString,
} from "@/lib/cms/pages/settings-helpers";
import type { CmsPageSectionSettings, PageRenderContext } from "@/types/cms-pages";

type Props = {
  settings: CmsPageSectionSettings;
  context: PageRenderContext;
};

/** Packages price ACL is deferred — tours-only for this foundation phase. */
export function PackageCardsSection({ settings, context }: Props) {
  const record = asRecord(settings);
  const title = readString(record, "title", "Featured Packages", 120);
  const subtitle = readString(record, "subtitle", "", 240);
  const limit = readInt(record, "limit", 8, 1, 24);
  const layout = readEnum(record, "layout", ["slider", "grid"] as const, "slider");
  const viewAllHref = readString(record, "viewAllHref", "/packages/search", 200);
  const usePageDestination = readBoolean(record, "usePageDestination", false);
  const destinationSlug = usePageDestination
    ? context.destination?.slug ?? ""
    : readString(record, "destinationSlug", "", 80);

  const [filter, setFilter] = useState("All");
  const trackRef = useRef<HTMLDivElement>(null);
  const filters = useMemo(() => ["All", "Dubai", "Turkey", "Asia", "Europe"], []);

  const items = useMemo(() => {
    const list = featuredPackages.filter((t) => {
      if (destinationSlug) {
        const destName = context.destination?.name ?? destinationSlug;
        return new RegExp(destName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(
          `${t.location} ${t.title}`,
        );
      }
      if (filter === "All") return true;
      if (filter === "Dubai") return t.location.includes("Dubai") || t.location.includes("Abu Dhabi");
      if (filter === "Turkey") return t.location.includes("Turkey");
      if (filter === "Asia") return /Bali|Maldives|Bangkok|Singapore/i.test(t.location + t.title);
      if (filter === "Europe") return /Paris|London|Istanbul/i.test(t.location);
      return true;
    });
    return list.slice(0, limit);
  }, [destinationSlug, filter, limit, context.destination?.name]);

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    const card = el?.querySelector<HTMLElement>(".package-card, .pkg-card, article");
    const step = card ? card.offsetWidth + 12 : 340;
    el?.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section className="fs is-tint">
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

        <div
          className={layout === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "fs-track"}
          ref={trackRef}
        >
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
          {items.length === 0 ? (
            <p className="text-sm text-slate-500">No packages match this filter yet.</p>
          ) : null}
        </div>

        {layout === "slider" ? (
          <div className="fs-nav">
            <button type="button" className="fs-nav-btn" aria-label="Previous packages" onClick={() => scrollByCard(-1)}>
              ‹
            </button>
            <button type="button" className="fs-nav-btn" aria-label="Next packages" onClick={() => scrollByCard(1)}>
              ›
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
