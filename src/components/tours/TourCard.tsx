"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { SignInForPrices } from "@/components/storefront/SignInForPrices";
import type { FeaturedTourCard } from "@/data/mock/featuredTourCards";
import {
  isPricedFeaturedTourCard,
  isPricedTourVariant,
  type PublicFeaturedTourCard,
} from "@/lib/catalog/public-cards";
import { useOptionalStorefrontPreferences } from "@/lib/auth/storefront-preferences-context";
import { buildLocalizedPathname } from "@/lib/i18n/locale-path";

type Props = {
  tour: FeaturedTourCard | PublicFeaturedTourCard;
  index?: number;
};

export function TourCard({ tour, index = 0 }: Props) {
  const prefs = useOptionalStorefrontPreferences();
  const canViewPrices = prefs?.canViewPrices ?? false;
  const [activeId, setActiveId] = useState(tour.variants[0]?.id ?? "");
  const [priceInfoOpen, setPriceInfoOpen] = useState(false);
  const active = tour.variants.find((v) => v.id === activeId) ?? tour.variants[0];
  const hasMultipleVariants = tour.variants.length > 1;
  const activeHref = active && "href" in active ? active.href : undefined;
  const activeLocale = prefs?.locale ?? "en";
  const fallbackBasePath = buildLocalizedPathname({
    pathnameWithoutLocale: `/tours/${tour.id}`,
    locale: activeLocale,
  });
  const detailHref =
    activeHref ??
    (active && (hasMultipleVariants || (active.id && active.id !== "default"))
      ? `${fallbackBasePath}?variant=${encodeURIComponent(active.id)}`
      : fallbackBasePath);
  const isPricedCard = isPricedFeaturedTourCard(tour);
  const showPrice =
    canViewPrices && isPricedCard && active && isPricedTourVariant(active);
  const isMockMeta = !isPricedCard && tour.isMockMeta === true;
  const isMockPricing = !isPricedCard && tour.isMockPricing === true;
  const priceBadgeText = isPricedCard
    ? "Best Price"
    : tour.showPriceBadge === true
      ? (tour.priceBadgeText ?? "").trim()
      : "";
  const priceTooltip = isPricedCard
    ? "Per person · taxes included"
    : (tour.priceTooltip ?? "").trim();
  const displayCurrency = isPricedCard ? tour.currency : "USD";

  const scoreValue =
    typeof active?.score === "number"
      ? active.score
      : !isPricedCard && typeof tour.score === "number"
        ? tour.score
        : undefined;
  const scoreLabel =
    active?.scoreLabel ?? (!isPricedCard ? tour.scoreLabel : undefined);
  const showScore =
    typeof scoreValue === "number" && scoreValue > 0 && Boolean(scoreLabel);

  const showStars =
    typeof tour.stars === "number" &&
    tour.stars > 0 &&
    typeof tour.starRating === "number" &&
    tour.starRating > 0;
  const showInstantBooking = isPricedCard || tour.instantBooking === true;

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

        {typeof active.discount === "number" && showPrice ? (
          <span className="tour-card-sale">
            <MaterialIcon name="sell" />
            {active.discount}% OFF
          </span>
        ) : !isPricedCard && tour.showNewBadge === true ? (
          <span className="tour-card-sale !bg-emerald-600">
            <MaterialIcon name="new_releases" />
            NEW
          </span>
        ) : null}

        {showScore ? (
          <span
            className={`tour-card-score ${isMockMeta ? "mock-unwired" : ""}`}
            title={isMockMeta ? "Mock rating — reviews not wired yet" : undefined}
          >
            <b>{scoreValue!.toFixed(1)}</b>
            {scoreLabel}
          </span>
        ) : null}

        {hasMultipleVariants ? (
          <div className="tour-card-variants" role="tablist" aria-label="Tour options">
            {tour.variants.map((variant) => {
              const variantHref = "href" in variant ? variant.href : undefined;
              const isSelected = variant.id === active.id;
              if (variantHref) {
                return (
                  <Link
                    key={variant.id}
                    href={variantHref}
                    role="tab"
                    aria-selected={isSelected}
                    className={`tour-card-variant ${isSelected ? "is-active" : ""}`}
                    onMouseEnter={() => setActiveId(variant.id)}
                    onFocus={() => setActiveId(variant.id)}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {variant.label}
                  </Link>
                );
              }
              return (
                <button
                  key={variant.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`tour-card-variant ${isSelected ? "is-active" : ""}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setActiveId(variant.id);
                  }}
                >
                  {variant.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {showStars || showInstantBooking ? (
          <div className="tour-card-meta">
            {showStars ? (
              <span
                className={`tour-card-stars ${isMockMeta ? "rounded mock-unwired" : ""}`}
                aria-label={`${tour.starRating} out of 5`}
                title={isMockMeta ? "Mock rating — reviews not wired yet" : undefined}
              >
                {Array.from({ length: tour.stars! }).map((_, idx) => (
                  <svg key={idx} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M12 3l2.5 6.5L21 11l-5 4.2L17.5 22 12 18.5 6.5 22 8 15.2 3 11l6.5-1.5L12 3z" />
                  </svg>
                ))}
                <em>({tour.starRating!.toFixed(1)})</em>
              </span>
            ) : null}
            {showInstantBooking ? (
              <span
                className={`tour-card-instant ${isMockMeta ? "mock-unwired" : ""}`}
                title={isMockMeta ? "Mock badge — instant booking not wired yet" : undefined}
              >
                <MaterialIcon name="bolt" />
                Instant Booking
              </span>
            ) : null}
          </div>
        ) : null}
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
              {priceBadgeText ? (
                <span className="tour-card-best">{priceBadgeText}</span>
              ) : null}
            </div>
            <div className="tour-card-price">
              <small>{displayCurrency}</small>
              {showPrice ? (
                <b>{active.price}</b>
              ) : !canViewPrices ? (
                <SignInForPrices iconOnly nextPath={detailHref} />
              ) : isMockPricing ? (
                <b
                  className="rounded px-1 mock-unwired"
                  title="Mock price — pricing engine not wired yet"
                >
                  120
                </b>
              ) : (
                <b title="Reference price unavailable for the configured pax tier">
                  —
                </b>
              )}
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
