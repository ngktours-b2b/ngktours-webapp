"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { FeaturedTourCard } from "@/data/mock/featuredTourCards";

type Props = {
  tour: FeaturedTourCard;
  index?: number;
};

export function TourCard({ tour, index = 0 }: Props) {
  const [activeId, setActiveId] = useState(tour.variants[0]?.id ?? "");
  const [priceInfoOpen, setPriceInfoOpen] = useState(false);
  const active = tour.variants.find((v) => v.id === activeId) ?? tour.variants[0];
  const detailHref = active ? `/tours/${tour.id}?variant=${active.id}` : `/tours/${tour.id}`;

  if (!active) return null;

  return (
    <article className="tour-card" style={{ ["--n" as string]: index }}>
      <span className="tour-card-glow" aria-hidden />

      <div className="tour-card-photo">
        <Image
          key={active.image}
          src={active.image}
          alt={active.title}
          fill
          sizes="(max-width:767px) 85vw, (max-width:1023px) 33vw, 25vw"
        />
        <div className="tour-card-vignette" aria-hidden />

        {active.discount ? (
          <span className="tour-card-sale">
            <MaterialIcon name="sell" />
            {active.discount}% OFF
          </span>
        ) : null}

        <span className="tour-card-score">
          <b>{active.score.toFixed(1)}</b>
          {active.scoreLabel}
        </span>

        <div className="tour-card-variants" role="tablist" aria-label="Tour options">
          {tour.variants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              role="tab"
              aria-selected={variant.id === active.id}
              className={`tour-card-variant ${variant.id === active.id ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setActiveId(variant.id);
              }}
            >
              {variant.label}
            </button>
          ))}
        </div>

        <div className="tour-card-meta">
          <span className="tour-card-stars" aria-label={`${tour.starRating} out of 5`}>
            {Array.from({ length: tour.stars }).map((_, idx) => (
              <svg key={idx} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12 3l2.5 6.5L21 11l-5 4.2L17.5 22 12 18.5 6.5 22 8 15.2 3 11l6.5-1.5L12 3z" />
              </svg>
            ))}
            <em>({tour.starRating.toFixed(1)})</em>
          </span>
          <span className="tour-card-instant">
            <MaterialIcon name="bolt" />
            Instant Booking
          </span>
        </div>
      </div>

      <div className="tour-card-body">
        <div className="tour-card-place">
          <MaterialIcon name="location_on" className="!text-[15px] text-blue-600" />
          <span>{active.location}</span>
        </div>
        <h3 className="tour-card-title">{active.title}</h3>

        <hr className="tour-card-divider" />

        <div className="tour-card-foot">
          <div>
            <div className="tour-card-from-row">
              <span className="tour-card-from">From</span>
              <span className="tour-card-best">Best Price</span>
            </div>
            <div className="tour-card-price">
              <small>{tour.currency}</small>
              <b>{active.price}</b>
              <span className={`tour-card-price-info ${priceInfoOpen ? "is-open" : ""}`}>
                <button
                  type="button"
                  className="tour-card-info"
                  aria-label="Price details: per person, taxes included"
                  aria-expanded={priceInfoOpen}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPriceInfoOpen((v) => !v);
                  }}
                  onBlur={() => setPriceInfoOpen(false)}
                >
                  <MaterialIcon name="info" />
                </button>
                <span className="tour-card-info-tip" role="tooltip">
                  Per person · taxes included
                </span>
              </span>
            </div>
          </div>

          <div className="tour-card-cta">
            <Link href={detailHref} className="tour-card-cta-view">
              <span>View</span>
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
