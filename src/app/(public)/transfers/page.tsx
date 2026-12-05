import "@/styles/common/hub/category-hub.css";
import "@/styles/categories/cars/car-specific.css";

import Image from "next/image";
import type { Metadata } from "next";
import { TransferSearchForm } from "@/components/transfers/TransferSearchForm";
import { TransfersPopularCarousel } from "@/components/transfers/TransfersPopularCarousel";

export const metadata: Metadata = {
  title: "Transfers",
  description: "Book reliable airport transfers with fixed prices.",
};

export default function TransfersHubPage() {
  return (
    <div className="transfers-hub">
      <section className="transfers-hero">
        <div className="transfers-hero-media">
          <Image
            src="/hero/hero-006-ff87da9011.png"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="transfers-hero-overlay" aria-hidden />
        </div>
        <div className="transfers-hero-inner container">
          <header className="mh">
            <h1 className="mh-title">Airport transfers made simple</h1>
            <p className="mh-lead">Fixed-price private transfers with professional drivers.</p>
          </header>
          <div className="tours-search-panel">
            <TransferSearchForm />
          </div>
        </div>
      </section>

      <TransfersPopularCarousel />
      <div className="mh-end" aria-hidden />
    </div>
  );
}
