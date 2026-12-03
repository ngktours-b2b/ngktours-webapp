"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { featuredStays } from "@/data/mock/featuredStays";

export function FeaturedStays() {
  const trackRef = useRef<HTMLDivElement>(null);

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M4 11V21h6v-6h4v6h6V11L12 4 4 11z" />
              </svg>
            </span>
            <span>Featured Properties</span>
          </h2>
          <Link className="fs-more" href="/NGK-hotels">
            View all
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="fs-track" ref={trackRef}>
          {featuredStays.map((h, i) => (
            <Link key={h.id} href={`/NGK-hotels/${h.id}`} className="fc fc-stay" style={{ ["--n" as string]: i }}>
              <div className="fc-stay-photo">
                <Image src={h.image} alt={h.title} fill sizes="(max-width:767px) 85vw, (max-width:1023px) 33vw, 25vw" />
                {h.discount ? <span className="fc-stay-sale">{h.discount}% OFF</span> : null}
                <span className="fc-stay-score">
                  <b>{h.score.toFixed(1)}</b> Excellent
                </span>
                <span className="fc-stay-stars" aria-label={`${h.stars} stars`}>
                  {Array.from({ length: h.stars }).map((_, idx) => (
                    <svg key={idx} viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 3l2.5 6.5L21 11l-5 4.2L17.5 22 12 18.5 6.5 22 8 15.2 3 11l6.5-1.5L12 3z" />
                    </svg>
                  ))}
                </span>
              </div>
              <div className="fc-body">
                <h3 className="fc-title">{h.title}</h3>
                <p className="fc-stay-place">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C8 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3-7-7-7z" />
                  </svg>
                  {h.location}
                </p>
                <div className="fc-chips">
                  {h.amenities.map((a) => (
                    <span key={a} className="fc-chip">
                      {a}
                    </span>
                  ))}
                </div>
              </div>
              <div className="fc-foot">
                <div>
                  <span className="fc-from">From</span>
                  <div className="fc-price">
                    <small>{h.currency}</small>
                    <b>{h.price}</b>
                  </div>
                  <span className="fc-night">per night</span>
                </div>
                <span className="btn">Book</span>
              </div>
            </Link>
          ))}
        </div>

        <div className="fs-nav">
          <button
            type="button"
            className="fs-nav-btn"
            aria-label="Previous"
            onClick={() => trackRef.current?.scrollBy({ left: -300, behavior: "smooth" })}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="fs-nav-btn"
            aria-label="Next"
            onClick={() => trackRef.current?.scrollBy({ left: 300, behavior: "smooth" })}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
