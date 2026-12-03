"use client";

import Link from "next/link";
import { useRef } from "react";
import { featuredEsim } from "@/data/mock/featuredEsim";

export function FeaturedEsim() {
  const trackRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: number) => {
    trackRef.current?.scrollBy({ left: dir * 280, behavior: "smooth" });
  };

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.5V8h4.5L14 3.5z" />
              </svg>
            </span>
            <span>eSIM · Stay connected</span>
          </h2>
          <Link className="fs-more" href="/esim">
            View all
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
        <div className="fs-track" ref={trackRef}>
          {featuredEsim.map((item, i) => (
            <Link key={item.id} href="/esim" className="fc" style={{ ["--n" as string]: i }}>
              <div className="fc-top">
                <div className="fc-tile" aria-hidden>
                  <span className="text-2xl leading-none">{item.flag}</span>
                </div>
                <div className="fc-signal" data-level={item.signal}>
                  <span>LTE</span>
                  <span className="fc-bars" aria-hidden>
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
              <h3 className="fc-title">{item.country}</h3>
              <div className="fc-chips">
                <span className="fc-chip">{item.plans} plans</span>
                <span className="fc-chip">Instant</span>
              </div>
              <div className="fc-foot">
                <div>
                  <span className="fc-from">From</span>
                  <div className="fc-price">
                    <small>{item.currency}</small>
                    <b>{item.fromPrice.toFixed(2)}</b>
                  </div>
                </div>
                <span className="btn">
                  Browse
                  <svg className="fc-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </span>
              </div>
            </Link>
          ))}
        </div>
        <div className="fs-nav">
          <button type="button" className="fs-nav-btn" aria-label="Previous" onClick={() => scrollBy(-1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button type="button" className="fs-nav-btn" aria-label="Next" onClick={() => scrollBy(1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
