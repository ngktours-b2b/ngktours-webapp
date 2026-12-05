import "@/styles/common/hub/category-hub.css";
import "@/styles/categories/tours/tour-card.css";

import Image from "next/image";
import type { Metadata } from "next";
import { TourSearchForm } from "@/components/tours/TourSearchForm";
import { ToursPopularCarousel } from "@/components/tours/ToursPopularCarousel";

export const metadata: Metadata = {
  title: "Tours",
  description: "Discover tours and activities — guided tours, day trips and experiences.",
};

export default function ToursHubPage() {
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
            <h1 className="mh-title">Discover tours and activities</h1>
            <p className="mh-lead">Guided tours, day trips and experiences, booked in minutes.</p>
          </header>
          <div className="tours-search-panel">
            <TourSearchForm />
          </div>
        </div>
      </section>

      <ToursPopularCarousel />
      <div className="mh-end" aria-hidden />
    </div>
  );
}
