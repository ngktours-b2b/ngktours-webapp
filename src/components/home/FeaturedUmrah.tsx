"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { featuredUmrah } from "@/data/mock/featuredUmrah";

export function FeaturedUmrah() {
  const trackRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>(".fc");
    const step = card ? card.offsetWidth + 12 : el.clientWidth * 0.85;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section className="fs is-tint">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2c-2 3-5 5-5 9a5 5 0 0 0 10 0c0-4-3-6-5-9zm0 20c-4 0-7-2-7-5h14c0 3-3 5-7 5z" />
              </svg>
            </span>
            <span>Featured Umrah Packages</span>
          </h2>
          <Link className="fs-more" href="/umrah">
            View all
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="fs-track" ref={trackRef}>
          {featuredUmrah.map((pkg, i) => (
            <Link key={pkg.id} href={`/umrah/${pkg.id}`} className="fc fc-poster" style={{ ["--n" as string]: i }}>
              <Image src={pkg.image} alt={pkg.title} fill sizes="(max-width:767px) 85vw, (max-width:1023px) 33vw, 25vw" />
              <div className="fc-poster-top">
                <span className="fc-poster-chip">{pkg.location}</span>
              </div>
              {pkg.discount ? <span className="fc-poster-sale">{pkg.discount}% OFF</span> : null}
              <h3 className="fc-title">{pkg.title}</h3>
              <div className="fc-poster-facts">
                <span>
                  {pkg.days} Days
                </span>
                <i />
                <span>
                  {pkg.nights} Nights
                </span>
              </div>
              <div className="fc-poster-foot">
                <div>
                  <span className="fc-from">From</span>
                  <div className="fc-price">
                    <small>{pkg.currency}</small>
                    <b>{pkg.price}</b>
                  </div>
                </div>
                <span className="fc-poster-go" aria-hidden>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </span>
              </div>
            </Link>
          ))}
        </div>

        {featuredUmrah.length > 1 && (
          <div className="fs-nav">
            <button
              type="button"
              className="fs-nav-btn"
              aria-label="Previous Umrah packages"
              onClick={() => scrollBy(-1)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              className="fs-nav-btn"
              aria-label="Next Umrah packages"
              onClick={() => scrollBy(1)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
