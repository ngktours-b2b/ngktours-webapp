"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { discountedAdultPrice, formatMoney } from "@/lib/tours/pricing";
import { productDetailHref } from "@/lib/tours/paths";
import type { Tour } from "@/types/tours";

type Props = {
  tour: Tour;
  date?: string;
  adults?: number;
  childCount?: number;
};

export function TourResultCard({ tour, date, adults = 1, childCount = 0 }: Props) {
  const images = tour.gallery?.length ? tour.gallery : [tour.image];
  const [index, setIndex] = useState(0);
  const price = discountedAdultPrice(tour);
  const qs = new URLSearchParams();
  if (date) qs.set("date", date);
  if (adults) qs.set("adults", String(adults));
  if (childCount) qs.set("children", String(childCount));
  const href = productDetailHref(tour, qs.toString() || undefined);

  const prev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIndex((i) => (i - 1 + images.length) % images.length);
  };
  const next = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIndex((i) => (i + 1) % images.length);
  };

  const filled = Math.round(tour.rating);

  return (
    <article className="tour-result-card">
      <div className="tour-result-main">
        <div className="tour-result-media group">
          <Link href={href} className="absolute inset-0 block">
            <Image
              src={images[index] ?? tour.image}
              alt={tour.title}
              fill
              sizes="(max-width:767px) 100vw, 280px"
              className="object-cover"
            />
          </Link>
          <span className="trc-badge-duration">
            {tour.durationDays} {tour.durationDays === 1 ? "Day" : "Days"}
          </span>
          <span className="trc-badge-rating">
            <MaterialIcon name="star" className="!text-[14px] text-amber-300" filled />
            {tour.rating.toFixed(1)}
          </span>
          {images.length > 1 ? (
            <>
              <button type="button" className="trc-nav prev" onClick={prev} aria-label="Previous image">
                <MaterialIcon name="chevron_left" className="!text-[18px]" />
              </button>
              <button type="button" className="trc-nav next" onClick={next} aria-label="Next image">
                <MaterialIcon name="chevron_right" className="!text-[18px]" />
              </button>
              <span className="trc-counter">
                {index + 1}/{images.length}
              </span>
            </>
          ) : null}
        </div>

        <div className="tour-result-body">
          <h3>
            <Link href={href} className="hover:text-blue-600 transition-colors">
              {tour.title}
            </Link>
          </h3>
          <div className="trc-loc">
            <MaterialIcon name="location_on" className="!text-[16px]" />
            {tour.location}
          </div>
          <div className="trc-stars" aria-label={`Rating ${tour.rating}`}>
            {Array.from({ length: 5 }, (_, i) => (
              <MaterialIcon
                key={i}
                name="star"
                filled={i < filled}
                className={`!text-[16px] ${i < filled ? "text-yellow-500" : "text-slate-300"}`}
              />
            ))}
            <span className="score">({tour.rating.toFixed(1)})</span>
          </div>

          <div className="trc-foot">
            <div className="trc-price">
              <p className="from">From</p>
              <p className="amount">{formatMoney(tour.currency, price)}</p>
              <p className="per">per person</p>
            </div>
            <Link href={href} className="btn">
              More Details
              <MaterialIcon name="arrow_forward" className="!text-[18px]" />
            </Link>
          </div>
        </div>
      </div>

      <div className="tour-result-strip">
        <MaterialIcon name="group" className="!text-[14px]" />
        max {tour.maxAdults + tour.maxChildren} Travelers
      </div>
    </article>
  );
}
