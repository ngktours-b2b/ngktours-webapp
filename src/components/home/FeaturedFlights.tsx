"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { featuredFlights } from "@/data/mock/featuredFlights";

export function FeaturedFlights() {
  const trackRef = useRef<HTMLDivElement>(null);

  return (
    <section className="fs is-tint">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
              </svg>
            </span>
            <span>Featured Flights</span>
          </h2>
          <Link className="fs-more" href="/flights">
            View all
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="fs-track" ref={trackRef}>
          {featuredFlights.map((f, i) => (
            <Link key={f.id} href="/flights" className="fc fc-flight" style={{ ["--n" as string]: i }}>
              <div className="fc-top">
                <div className="fc-carrier">
                  <div className="fc-tile">
                    <Image src={f.logo} alt="" width={40} height={40} />
                  </div>
                  <div>
                    <p className="fc-airline">{f.airline}</p>
                    <p className="fc-flight-no">{f.flightNo}</p>
                  </div>
                </div>
                <span className="fc-cabin">{f.cabin}</span>
              </div>
              <div className="fc-route">
                <div>
                  <p className="fc-time">{f.departTime}</p>
                  <p className="fc-place">
                    {f.fromCity} ({f.fromCode})
                  </p>
                </div>
                <div className="fc-leg">
                  <span className="fc-leg-length">{f.duration}</span>
                  <div className="fc-leg-line">
                    <i />
                    <b />
                    <svg viewBox="0 0 24 24" fill="currentColor">
                      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
                    </svg>
                    <b />
                    <i />
                  </div>
                  <span className="fc-leg-stops">{f.stops === 0 ? "Direct" : `${f.stops} Stop`}</span>
                </div>
                <div>
                  <p className="fc-time">{f.arriveTime}</p>
                  <p className="fc-place">
                    {f.toCity} ({f.toCode})
                  </p>
                </div>
              </div>
              <div className="fc-foot">
                <div>
                  <span className="fc-from">From</span>
                  <div className="fc-price">
                    <small>{f.currency}</small>
                    <b>{f.price}</b>
                  </div>
                </div>
                <span className="btn">
                  Select
                  <svg className="fc-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </span>
              </div>
            </Link>
          ))}
        </div>

        <div className="fs-nav">
          <button
            type="button"
            className="fs-nav-btn"
            aria-label="Previous"
            onClick={() => trackRef.current?.scrollBy({ left: -320, behavior: "smooth" })}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="fs-nav-btn"
            aria-label="Next"
            onClick={() => trackRef.current?.scrollBy({ left: 320, behavior: "smooth" })}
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
