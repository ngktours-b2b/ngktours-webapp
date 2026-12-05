import "@/styles/common/hub/category-hub.css";
import "@/styles/categories/stays/stay-card.css";

import Image from "next/image";
import type { Metadata } from "next";
import { HotelSearchForm } from "@/components/hotels/HotelSearchForm";
import { HotelsPopularCarousel } from "@/components/hotels/HotelsPopularCarousel";

export const metadata: Metadata = {
  title: "NGK Hotels",
  description: "Find the perfect place to stay — hotels, apartments and resorts.",
};

export default function HotelsHubPage() {
  return (
    <div className="hotels-hub">
      <section className="hotels-hero">
        <div className="hotels-hero-media">
          <Image
            src="/hero/hero-006-ff87da9011.png"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="hotels-hero-overlay" aria-hidden />
        </div>
        <div className="hotels-hero-inner container">
          <header className="mh">
            <h1 className="mh-title">Find the perfect place to stay</h1>
            <p className="mh-lead">Hotels, apartments and resorts — compare rates and book in minutes.</p>
          </header>
          <div className="tours-search-panel">
            <HotelSearchForm />
          </div>
        </div>
      </section>

      <HotelsPopularCarousel />
      <div className="mh-end" aria-hidden />
    </div>
  );
}
