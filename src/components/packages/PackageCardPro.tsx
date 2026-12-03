"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export type PackageCardProItem = {
  id: string;
  slug: string;
  href: string;
  title: string;
  location: string;
  images: string[];
  badge?: string;
  rating: number;
  reviewCount?: number;
  duration: string;
  currency: string;
  price: number;
  highlights?: string[];
  inclusions?: string[];
};

const DEFAULT_FEATURES = [
  { icon: "hotel", label: "5-Star Hotel" },
  { icon: "directions_car", label: "Airport Transfer" },
  { icon: "restaurant", label: "Daily Breakfast" },
  { icon: "map", label: "Guided Tours" },
];

const DEFAULT_HIGHLIGHTS = ["Free Cancellation", "Instant Confirmation"];
const DEFAULT_INCLUSIONS = [
  "Luxury hotel accommodation with daily breakfast",
  "Private return airport transfers",
  "Guided city & landmark excursions",
  "24/7 local concierge & WhatsApp support",
];

export function PackageCardPro({ pkg }: { pkg: PackageCardProItem }) {
  const [slide, setSlide] = useState(0);
  const [accOpen, setAccOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);

  const slides = pkg.images.length > 0 ? pkg.images : ["/tours/tours-032.jpg"];
  const highlights = pkg.highlights?.length ? pkg.highlights : DEFAULT_HIGHLIGHTS;
  const inclusions = pkg.inclusions?.length ? pkg.inclusions : DEFAULT_INCLUSIONS;

  useEffect(() => {
    if (!accOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (cardRef.current && !cardRef.current.contains(target)) setAccOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [accOpen]);

  const moveSlide = (dir: -1 | 1) => {
    setSlide((prev) => (prev + dir + slides.length) % slides.length);
  };

  return (
    <article ref={cardRef} className="package-card-pro fc">
      {/* Hero Image Slider */}
      <div className="package-hero">
        <div className="slider-track" style={{ transform: `translateX(-${slide * 100}%)` }}>
          {slides.map((src, idx) => (
            <div key={`${pkg.id}-slide-${idx}`} className="slide">
              <Image src={src} alt={pkg.title} fill sizes="(max-width:639px) 86vw, 360px" className="object-cover" />
            </div>
          ))}
        </div>

        {slides.length > 1 ? (
          <>
            <button
              type="button"
              className="slider-arrow slider-prev"
              aria-label="Previous photo"
              onClick={() => moveSlide(-1)}
            >
              <MaterialIcon name="chevron_left" className="!text-[18px]" />
            </button>
            <button
              type="button"
              className="slider-arrow slider-next"
              aria-label="Next photo"
              onClick={() => moveSlide(1)}
            >
              <MaterialIcon name="chevron_right" className="!text-[18px]" />
            </button>
          </>
        ) : null}

        <div className="hero-overlay-top">
          <span className="badge-bestseller">{pkg.badge || "Best Seller"}</span>
          <span className="badge-rating">
            <MaterialIcon name="star" filled className="!text-[13px] text-amber-400" />
            {pkg.rating.toFixed(1)}
            {pkg.reviewCount ? ` (${pkg.reviewCount})` : ""}
          </span>
        </div>

        <div className="hero-overlay-bottom">
          <div className="duration-tag">
            <MaterialIcon name="schedule" className="!text-[14px]" />
            {pkg.duration}
          </div>
          {slides.length > 1 ? (
            <div className="carousel-dots">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}`}
                  className={`dot${slide === idx ? " active" : ""}`}
                  onClick={() => setSlide(idx)}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Main Body */}
      <div className="package-body">
        <div className="package-location">
          <MaterialIcon name="location_on" className="!text-[15px] text-blue-600" />
          <span>{pkg.location}</span>
        </div>

        <h3 className="package-title">
          <Link href={pkg.href}>{pkg.title}</Link>
        </h3>

        <div className="features-grid">
          {DEFAULT_FEATURES.map((f) => (
            <div key={f.label} className="feature-item-pro">
              <MaterialIcon name={f.icon} className="!text-[15px] text-blue-600" />
              <span>{f.label}</span>
            </div>
          ))}
        </div>

        <div className="highlights-row">
          {highlights.slice(0, 3).map((h) => (
            <span key={h} className="highlight-chip-pro">
              <MaterialIcon name="check_circle" className="!text-[13px] text-emerald-600" />
              {h}
            </span>
          ))}
        </div>

        <div className="accordion-wrapper">
          <button
            type="button"
            className="accordion-btn"
            aria-expanded={accOpen}
            onClick={() => setAccOpen((v) => !v)}
          >
            <span>Package Inclusions</span>
            <MaterialIcon
              name="expand_less"
              className={`!text-[18px] transition-transform duration-200 ${accOpen ? "rotate-180" : ""}`}
            />
          </button>
        </div>

        {/* Slide-up Inclusions Popup inside card body (does not change card height) */}
        <div
          className={`inclusions-sheet${accOpen ? " is-open" : ""}`}
          role="dialog"
          aria-label="Package inclusions"
          aria-hidden={!accOpen}
        >
          <div className="inclusions-sheet-head">
            <span>Package Inclusions</span>
            <button
              type="button"
              className="inclusions-sheet-close"
              aria-label="Close inclusions"
              onClick={() => setAccOpen(false)}
            >
              <MaterialIcon name="close" className="!text-[16px]" />
            </button>
          </div>
          <ul>
            {inclusions.map((inc) => (
              <li key={inc}>
                <MaterialIcon name="check_circle" className="!text-[14px] text-emerald-600 shrink-0" />
                <span>{inc}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Footer & Dual Split Action */}
      <div className="package-footer-pro">
        <div className="total-preview-block">
          <span className="total-lbl">Starting from</span>
          <span className="total-val">
            {pkg.currency} {pkg.price.toLocaleString("en-US")}
          </span>
        </div>

        <div className="split-btn-group">
          <Link href={pkg.href} className="btn-view-part">
            View Package
          </Link>
        </div>
      </div>
    </article>
  );
}
