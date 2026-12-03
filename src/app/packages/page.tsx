import "@/styles/common/hub/category-hub.css";
import "@/styles/categories/packages/package-card.css";

import Image from "next/image";
import type { Metadata } from "next";
import { PackagesPopularCarousel } from "@/components/packages/PackagesPopularCarousel";
import { TourSearchForm } from "@/components/tours/TourSearchForm";

export const metadata: Metadata = {
  title: "Packages",
  description: "Multi-day holiday packages with guided itineraries and hotel nights included.",
};

export default function PackagesHubPage() {
  return (
    <div className="tours-hub">
      <section className="tours-hero">
        <div className="tours-hero-media">
          <Image
            src="/hero/hero-006-ff87da9011.png"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="tours-hero-overlay" aria-hidden />
        </div>
        <div className="tours-hero-inner container">
          <header className="mh">
            <h1 className="mh-title">Discover holiday packages</h1>
            <p className="mh-lead">Multi-day getaways with stays, transfers, and guided experiences.</p>
          </header>
          <div className="tours-search-panel">
            <TourSearchForm kind="package" />
          </div>
        </div>
      </section>

      <PackagesPopularCarousel />
      <div className="mh-end" aria-hidden />
    </div>
  );
}
