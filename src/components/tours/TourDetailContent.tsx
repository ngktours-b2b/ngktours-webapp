"use client";

import { useState } from "react";
import Image from "next/image";
import { TourDetailVariationSelector } from "@/components/tours/TourDetailVariationSelector";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { PublicTour } from "@/lib/catalog/public-cards";
import type {
  StorefrontTourVariation,
  StorefrontVariantLink,
} from "@/lib/tours/storefront-cms-tours";
import { getTourDetailLabels } from "@/lib/tours/tour-detail-labels";
import type { Tour } from "@/types/tours";

type Props = {
  tour: Tour | PublicTour;
  variations?: StorefrontTourVariation[];
  variantLinks?: StorefrontVariantLink[];
  initialVariationSlug?: string | null;
  locale?: string;
};

export function TourDetailContent({
  tour,
  variations = [],
  variantLinks = [],
  initialVariationSlug = null,
  locale = "en",
}: Props) {
  const labels = getTourDetailLabels(locale);
  const [openDays, setOpenDays] = useState<number[]>([0]);
  const hasRating = typeof tour.rating === "number" && tour.rating > 0;
  const filled = hasRating ? Math.round(tour.rating!) : 0;

  const toggleDay = (index: number) => {
    setOpenDays((prev) => (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]));
  };

  const allOpen = openDays.length === tour.itinerary.length;

  return (
    <div className="td-main">
      <div className="td-header-card">
        <span className="td-type-pill">{tour.category}</span>
        {hasRating ? (
          <div
            className={`td-star-row ${"isMockMeta" in tour && tour.isMockMeta ? "inline-flex rounded px-1.5 py-0.5 mock-unwired" : ""}`}
            aria-label={`Rating ${tour.rating}`}
            title={"isMockMeta" in tour && tour.isMockMeta ? "Mock rating — reviews not wired yet" : undefined}
          >
            {Array.from({ length: 5 }, (_, i) => (
              <MaterialIcon key={i} name="star" filled={i < filled} />
            ))}
            <span className="ms-2 text-sm text-gray-500">
              {tour.rating!.toFixed(1)}
              {typeof tour.reviewCount === "number" && tour.reviewCount > 0
                ? ` · ${tour.reviewCount} ${labels.reviewsLabel}`
                : ""}
            </span>
          </div>
        ) : null}
        <h1 className="td-title">{tour.title}</h1>
        <div className="td-meta">
          <span>
            <MaterialIcon name="location_on" className="!text-[18px]" />
            {tour.location}
          </span>
          <span>
            <MaterialIcon name="schedule" className="!text-[18px]" />
            {tour.durationDays}{" "}
            {tour.durationDays === 1 ? labels.daySingular : labels.dayPlural}
            {tour.durationNights > 0
              ? ` · ${tour.durationNights} ${tour.durationNights === 1 ? labels.nightSingular : labels.nightPlural}`
              : ""}
          </span>
          <span className="td-meta-pill">
            <MaterialIcon name="category" className="!text-[18px]" />
            {tour.category}
          </span>
        </div>
      </div>

      <section className="td-about">
        <h3>{labels.aboutThisTour}</h3>
        <p>{tour.description}</p>
      </section>

      {variantLinks.length >= 2 || variations.length > 0 ? (
        <TourDetailVariationSelector
          variations={variations}
          variantLinks={variantLinks}
          currentTourSlug={tour.slug}
          initialSlug={initialVariationSlug}
          locale={locale}
        />
      ) : null}

      <section className="td-card">
        <div className="td-incl-grid">
          <div>
            <h3>{labels.whatsIncluded}</h3>
            <ul className="td-list">
              {tour.inclusions.map((item) => (
                <li key={item}>
                  <MaterialIcon name="check_circle" className="!text-[18px] text-green-600" filled />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{labels.whatsExcluded}</h3>
            <ul className="td-list">
              {tour.exclusions.map((item) => (
                <li key={item}>
                  <MaterialIcon name="cancel" className="!text-[18px] text-red-600" filled />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {tour.itinerary.length > 0 ? (
        <section className="td-card">
          <div className="td-itinerary-tools">
            <h2 className="!mb-0">{labels.tourItinerary}</h2>
            <button
              type="button"
              className="td-open-all"
              onClick={() => setOpenDays(allOpen ? [] : tour.itinerary.map((_, i) => i))}
            >
              {allOpen ? labels.closeAll : labels.openAll}
            </button>
          </div>
          {tour.itinerary.map((day, index) => {
            const open = openDays.includes(index);
            return (
              <div key={day.day} className="itinerary-day">
                <button type="button" className="itinerary-toggle" onClick={() => toggleDay(index)} aria-expanded={open}>
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="itinerary-day-num">{day.day}</span>
                    <span className="min-w-0 text-start">
                      <span className="block font-semibold text-gray-900 text-sm sm:text-base">{day.title}</span>
                      <span className="mt-1 flex items-center gap-1 text-xs sm:text-sm text-gray-500">
                        <MaterialIcon name="location_on" className="!text-[14px]" />
                        {day.location}
                      </span>
                    </span>
                  </span>
                  <MaterialIcon
                    name="expand_more"
                    className={`text-gray-500 transition-transform ${open ? "rotate-180" : ""}`}
                  />
                </button>
                {open ? (
                  <div className="itinerary-panel">
                    <div className="itinerary-activity-wrap">
                      <h5 className="font-medium text-gray-700 text-sm mt-3 mb-1">
                        {labels.activitiesHeading}
                      </h5>
                      {day.activities.map((activity) => (
                        <div key={activity.title} className="itinerary-activity">
                          {activity.image ? (
                            <Image
                              src={activity.image}
                              alt=""
                              width={64}
                              height={64}
                              className="w-12 h-12 sm:w-16 sm:h-16 rounded object-cover"
                            />
                          ) : null}
                          <div>
                            <h6 className="font-medium text-gray-800 text-sm sm:text-base m-0">{activity.title}</h6>
                            <p className="text-xs sm:text-sm text-gray-600 mt-1 m-0">{activity.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      {tour.cancellationPolicy.trim().length > 0 ? (
        <section className="td-card">
          <h2>{labels.cancellationPolicy}</h2>
          <p className="m-0 text-sm text-gray-600 leading-relaxed">{tour.cancellationPolicy}</p>
        </section>
      ) : null}
    </div>
  );
}
