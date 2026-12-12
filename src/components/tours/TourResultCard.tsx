"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { SignInForPrices } from "@/components/storefront/SignInForPrices";
import { useOptionalStorefrontPreferences } from "@/lib/auth/storefront-preferences-context";
import { isPricedTour, type PublicTour } from "@/lib/catalog/public-cards";
import { buildLocalizedPathname } from "@/lib/i18n/locale-path";
import { discountedAdultPrice, formatMoney } from "@/lib/tours/pricing";
import { productBasePath } from "@/lib/tours/paths";
import type { Tour } from "@/types/tours";

type Props = {
  tour: Tour | PublicTour;
  date?: string;
  adults?: number;
  childCount?: number;
};

export function TourResultCard({ tour, date, adults = 1, childCount = 0 }: Props) {
  const prefs = useOptionalStorefrontPreferences();
  const canViewPrices = prefs?.canViewPrices ?? false;
  const images = tour.gallery?.length ? tour.gallery : [tour.image];
  const [index, setIndex] = useState(0);
  const [priceInfoOpen, setPriceInfoOpen] = useState(false);
  const qs = new URLSearchParams();
  if (date) qs.set("date", date);
  if (adults) qs.set("adults", String(adults));
  if (childCount) qs.set("children", String(childCount));
  const activeLocale = prefs?.locale ?? "en";
  const localizedPath = buildLocalizedPathname({
    pathnameWithoutLocale: `${productBasePath(tour.kind)}/${tour.slug}`,
    locale: activeLocale,
  });
  const queryStr = qs.toString();
  const href = queryStr ? `${localizedPath}?${queryStr}` : localizedPath;
  const showPrice = canViewPrices && isPricedTour(tour);
  const price = showPrice ? discountedAdultPrice(tour) : null;
  const isMockMeta = !isPricedTour(tour) && tour.isMockMeta === true;
  const isMockPricing = !isPricedTour(tour) && tour.isMockPricing === true;
  const priceBadgeText =
    !isPricedTour(tour) && tour.showPriceBadge === true
      ? (tour.priceBadgeText ?? "").trim()
      : "";
  const showNewBadge = !isPricedTour(tour) && tour.showNewBadge === true;
  const priceTooltip = !isPricedTour(tour) ? (tour.priceTooltip ?? "").trim() : "";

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

  const hasRating = typeof tour.rating === "number" && tour.rating > 0;
  const filled = hasRating ? Math.round(tour.rating!) : 0;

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
          {hasRating ? (
            <span
              className={`trc-badge-rating ${isMockMeta ? "mock-unwired" : ""}`}
              title={isMockMeta ? "Mock rating — reviews not wired yet" : undefined}
            >
              <MaterialIcon name="star" className="!text-[14px] text-amber-300" filled />
              {tour.rating!.toFixed(1)}
            </span>
          ) : null}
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
          <div className="flex items-start justify-between gap-3">
            <h3>
              <Link href={href} className="hover:text-blue-600 transition-colors">
                {tour.title}
              </Link>
            </h3>
            {typeof tour.discount === "number" && tour.discount > 0 && showPrice ? (
              <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white shadow-sm">
                <MaterialIcon name="sell" className="!text-[13px]" />
                {tour.discount}% OFF
              </span>
            ) : showNewBadge ? (
              <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white shadow-sm">
                <MaterialIcon name="new_releases" className="!text-[13px]" />
                NEW
              </span>
            ) : null}
          </div>
          <div className="trc-loc">
            <MaterialIcon name="location_on" className="!text-[16px]" />
            {tour.location}
          </div>
          {hasRating ? (
            <div
              className={`trc-stars ${isMockMeta ? "inline-flex rounded px-1 mock-unwired" : ""}`}
              aria-label={`Rating ${tour.rating}`}
              title={isMockMeta ? "Mock rating — reviews not wired yet" : undefined}
            >
              {Array.from({ length: 5 }, (_, i) => (
                <MaterialIcon
                  key={i}
                  name="star"
                  filled={i < filled}
                  className={`!text-[16px] ${i < filled ? "text-yellow-500" : "text-slate-300"}`}
                />
              ))}
              <span className="score">({tour.rating!.toFixed(1)})</span>
            </div>
          ) : null}

          {tour.description ? (
            <p className="mt-2 text-sm text-slate-600 line-clamp-2 leading-relaxed">
              {tour.description}
            </p>
          ) : null}

          {tour.inclusions.length > 0 ? (
            <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Included highlights">
              {tour.inclusions.slice(0, 4).map((item) => (
                <li
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-50 border border-slate-200/80 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                >
                  <MaterialIcon
                    name="check_circle"
                    className="!text-[13px] text-emerald-600 shrink-0"
                  />
                  <span className="truncate max-w-[180px]">{item}</span>
                </li>
              ))}
              {tour.inclusions.length > 4 ? (
                <li className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  +{tour.inclusions.length - 4} more
                </li>
              ) : null}
            </ul>
          ) : null}

          {!isPricedTour(tour) && tour.variantLinks && tour.variantLinks.length >= 2 ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Available options">
              {tour.variantLinks.map((variant) => {
                const isCurrent = variant.slug === tour.slug;
                return (
                  <Link
                    key={variant.tourId}
                    href={variant.href}
                    className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                      isCurrent
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50"
                    }`}
                  >
                    {variant.label}
                  </Link>
                );
              })}
            </div>
          ) : null}

          <div className="trc-foot">
            <div className="trc-price">
              <div className="tour-card-from-row">
                <p className="from">From</p>
                {priceBadgeText ? (
                  <span className="tour-card-best">{priceBadgeText}</span>
                ) : null}
              </div>
              {showPrice && price != null ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <p className="amount">{formatMoney(tour.currency, price)}</p>
                    {priceTooltip ? (
                      <span className={`tour-card-price-info ${priceInfoOpen ? "is-open" : ""}`}>
                        <button
                          type="button"
                          className="tour-card-info"
                          aria-label={`Price details: ${priceTooltip}`}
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
                          {priceTooltip}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  <p className="per">per person</p>
                </>
              ) : !canViewPrices ? (
                <div className="flex items-center gap-1">
                  <span className="text-xs font-semibold text-slate-500">USD</span>
                  <SignInForPrices iconOnly nextPath={href} />
                  {priceTooltip ? (
                    <span className={`tour-card-price-info ${priceInfoOpen ? "is-open" : ""}`}>
                      <button
                        type="button"
                        className="tour-card-info"
                        aria-label={`Price details: ${priceTooltip}`}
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
                        {priceTooltip}
                      </span>
                    </span>
                  ) : null}
                </div>
              ) : isMockPricing ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <p
                      className="amount inline-block rounded px-1 mock-unwired"
                      title="Mock price — pricing engine not wired yet"
                    >
                      {formatMoney("USD", 120)}
                    </p>
                    {priceTooltip ? (
                      <span className={`tour-card-price-info ${priceInfoOpen ? "is-open" : ""}`}>
                        <button
                          type="button"
                          className="tour-card-info"
                          aria-label={`Price details: ${priceTooltip}`}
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
                          {priceTooltip}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  <p className="per">per person</p>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <p
                      className="amount"
                      title="Reference price unavailable for the configured pax tier"
                    >
                      —
                    </p>
                  </div>
                  <p className="per">per person</p>
                </>
              )}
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
