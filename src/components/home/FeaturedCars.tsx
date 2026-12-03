"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { featuredCarLocations, featuredCars } from "@/data/mock/featuredCars";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

function formatMoney(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** Featured Cars / Transfers — dump card chrome + horizontal scroll (4 visible) */
export function FeaturedCars() {
  const trackRef = useRef<HTMLDivElement>(null);
  const locations = useMemo(() => {
    const preferred = featuredCarLocations.filter((loc) =>
      featuredCars.some((c) => c.location === loc),
    );
    const extras = Array.from(new Set(featuredCars.map((c) => c.location))).filter(
      (loc) => !preferred.includes(loc as (typeof featuredCarLocations)[number]),
    );
    return [...preferred, ...extras];
  }, []);

  const [activeLoc, setActiveLoc] = useState(locations[0] ?? "Dubai");
  const items = featuredCars.filter((c) => c.location === activeLoc);

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>("[data-car-card]");
    const step = card ? card.offsetWidth + 16 : el.clientWidth * 0.85;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section className="relative py-6 sm:py-10 mt-2">
      <div className="container">
        <div className="mb-5 sm:mb-8">
          <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5">
            <h2 className="text-base sm:text-[1.2rem] font-bold text-gray-900 flex items-center gap-2 min-w-0">
              <MaterialIcon name="directions_car" className="text-primary !text-[1.25rem] sm:!text-[1.4rem] flex-shrink-0" />
              <span className="truncate">Featured Cars</span>
            </h2>
            <Link
              href="/cars"
              className="text-sm font-semibold text-[var(--color-primary)] hover:opacity-80 inline-flex items-center gap-1 min-h-11 flex-shrink-0"
            >
              View all
              <MaterialIcon name="arrow_forward" className="!text-[16px]" />
            </Link>
          </div>

          <div className="flex gap-4 sm:gap-6 mb-5 sm:mb-8 overflow-x-auto scrollbar-hide pb-1">
            <div className="flex items-center gap-2 flex-shrink-0">
              <MaterialIcon name="verified" className="text-blue-500 !text-[20px]" />
              <span className="text-sm text-gray-700 font-medium whitespace-nowrap">Verified Cars</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <MaterialIcon name="task_alt" className="text-teal-500 !text-[20px]" />
              <span className="text-sm text-gray-700 font-medium whitespace-nowrap">Instant Confirmation</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <MaterialIcon name="workspace_premium" className="text-orange-500 !text-[20px]" />
              <span className="text-sm text-gray-700 font-medium whitespace-nowrap">Best Price Guaranteed</span>
            </div>
          </div>

          <div className="relative">
            <div className="flex gap-2 overflow-x-auto pb-3 scrollbar-hide -mx-1 px-1">
              {locations.map((loc) => {
                const active = activeLoc === loc;
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      setActiveLoc(loc);
                      trackRef.current?.scrollTo({ left: 0, behavior: "smooth" });
                    }}
                    className={`min-h-11 px-4 sm:px-5 py-2.5 rounded-full font-medium text-sm whitespace-nowrap transition-all duration-200 border shadow-sm flex-shrink-0 ${
                      active
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {loc}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 mx-auto mb-4 bg-gray-100 rounded-full flex items-center justify-center">
              <MaterialIcon name="directions_car" className="text-gray-400 !text-[24px]" />
            </div>
            <h3 className="text-gray-600 font-medium text-lg mb-2">
              No Featured Cars in {activeLoc}
            </h3>
          </div>
        ) : (
          <>
            {/* ~4 cards visible; remainder via horizontal scroll */}
            <div className="fs-track" ref={trackRef}>
              {items.map((car) => (
                <Link
                  key={car.id}
                  href={car.type === "transfer" ? `/transfers/${car.id}` : `/cars/${car.id}`}
                  data-car-card
                  className="fc-car group relative bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 border border-gray-100 flex flex-col flex-none scroll-snap-align-start"
                >
                  <div className="relative h-48 overflow-hidden bg-gray-50">
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent z-10 pointer-events-none" />
                    <div className="absolute bottom-3 left-3 z-20">
                      <span className="bg-black/40 backdrop-blur-sm text-white text-[10px] font-medium px-2.5 py-1 rounded inline-flex items-center gap-1">
                        <MaterialIcon name="location_on" className="!text-[12px]" />
                        {car.location}
                      </span>
                    </div>
                    <Image
                      src={car.image}
                      alt={car.title}
                      fill
                      sizes="(max-width:767px) 85vw, (max-width:1023px) 33vw, 25vw"
                      className="object-contain group-hover:scale-110 transition-transform duration-700"
                    />
                  </div>

                  <div className="p-4 flex-1 flex flex-col">
                    {car.refundable ? (
                      <div className="mb-2">
                        <span className="text-green-600 text-[10px] font-bold uppercase tracking-wider">
                          Refundable
                        </span>
                      </div>
                    ) : null}

                    <div className="flex items-start justify-between mb-2 gap-2">
                      <h3 className="font-bold text-gray-900 text-sm line-clamp-1 group-hover:text-blue-600 transition-colors">
                        {car.title}
                      </h3>
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        <MaterialIcon name="star" className="text-orange-400 !text-[12px]" filled />
                        <span className="text-[10px] font-bold text-gray-700">{car.rating}</span>
                      </div>
                    </div>

                    <p className="text-[11px] text-gray-500 mb-3 line-clamp-1">
                      {car.brand} {car.model} {car.year}
                    </p>

                    <div className="grid grid-cols-2 gap-2 mb-4">
                      <div className="flex items-center gap-1.5 text-gray-600">
                        <MaterialIcon name="person" className="text-blue-500 !text-[14px]" />
                        <span className="text-[10px] font-medium">{car.passengers} Seats</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-gray-600">
                        <MaterialIcon name="settings" className="text-blue-500 !text-[14px]" />
                        <span className="text-[10px] font-medium">{car.transmission}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-gray-600">
                        <MaterialIcon name="work" className="text-blue-500 !text-[14px]" />
                        <span className="text-[10px] font-medium">{car.baggage} Bags</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-gray-600">
                        <MaterialIcon name="local_gas_station" className="text-blue-500 !text-[14px]" />
                        <span className="text-[10px] font-medium">{car.fuelType}</span>
                      </div>
                    </div>

                    <div className="mt-auto pt-3 border-t border-gray-50 flex items-center justify-between gap-2">
                      <div className="flex flex-col min-w-0">
                        <span className="text-[9px] text-gray-500 uppercase font-bold tracking-wider leading-none mb-0.5">
                          {car.type === "transfer" ? "Transfer Price" : "Daily Rate"}
                        </span>
                        <span className="text-sm font-bold text-gray-900">
                          {car.currency} {formatMoney(car.price)}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg text-xs font-bold flex-shrink-0">
                        Book Now
                        <MaterialIcon name="arrow_forward" className="!text-[14px]" />
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            {items.length > 1 && (
              <div className="fs-nav">
                <button
                  type="button"
                  className="fs-nav-btn"
                  aria-label="Previous cars"
                  onClick={() => scrollByCard(-1)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="fs-nav-btn"
                  aria-label="Next cars"
                  onClick={() => scrollByCard(1)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
