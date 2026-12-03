"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { HotelBookingSidebar } from "@/components/hotels/HotelBookingSidebar";
import { HotelSearchForm } from "@/components/hotels/HotelSearchForm";
import { TourMasonryGallery } from "@/components/tours/TourMasonryGallery";
import { reviewsForHotel } from "@/data/mock/hotels/reviews";
import { formatMoney, nightsBetween } from "@/lib/hotels/pricing";
import { formatLongDate } from "@/lib/hotels/search-url";
import type { Hotel, HotelRoom, HotelRoomRate, SelectedHotelRoom } from "@/types/hotels";

type Props = {
  hotel: Hotel;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialAdults?: number;
  initialChildren?: number;
  initialRooms?: number;
  nationality?: string;
};

/** Room-level features shown as chips on each room card (template: Room card amenities row). */
const ROOM_FEATURES = ["Air conditioning", "Flat-screen TV", "Mini bar", "Safe", "Private bathroom"];

const MAX_QTY = 5;

function scoreLabel(score: number): string {
  if (score >= 9) return "Superb";
  if (score >= 8) return "Very good";
  if (score >= 7) return "Good";
  return "Pleasant";
}

export function HotelDetailContent({
  hotel,
  initialCheckIn = "",
  initialCheckOut = "",
  initialAdults = 2,
  initialChildren = 0,
  initialRooms = 1,
  nationality,
}: Props) {
  const [checkIn, setCheckIn] = useState(initialCheckIn);
  const [checkOut, setCheckOut] = useState(initialCheckOut);
  const [selected, setSelected] = useState<Record<string, SelectedHotelRoom>>({});
  const [descExpanded, setDescExpanded] = useState(false);

  const selectedRooms = useMemo(() => Object.values(selected), [selected]);
  const nights = nightsBetween(checkIn, checkOut);
  const reviews = useMemo(() => reviewsForHotel(hotel, 4), [hotel]);

  const galleryImages = hotel.gallery?.length ? [hotel.image, ...hotel.gallery] : [hotel.image];

  const highlights = [
    `Located in ${hotel.location}`,
    `${hotel.stars}-star ${hotel.accommodationType.toLowerCase()} rated ${hotel.score.toFixed(1)}/10`,
    ...hotel.amenities.slice(0, 3).map((a) => `${a} for guests`),
  ];

  const descriptionLong = hotel.description.length > 220;

  const setRate = (room: HotelRoom, rate: HotelRoomRate, quantity: number) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (quantity <= 0) {
        delete next[room.id];
        return next;
      }
      next[room.id] = {
        roomId: room.id,
        roomName: room.name,
        rateId: rate.id,
        board: rate.board,
        refundable: rate.refundable,
        pricePerNight: rate.pricePerNight,
        quantity,
      };
      return next;
    });
  };

  const rateQty = (room: HotelRoom, rate: HotelRoomRate): number =>
    selected[room.id]?.rateId === rate.id ? selected[room.id].quantity : 0;

  return (
    <>
      <TourMasonryGallery images={galleryImages} title={hotel.title} />

      {/* Search section (template: "Modify Search" card) */}
      <section className="hd-card hd-search">
        <div className="hd-card-header">
          <span className="material-symbols-outlined hd-card-icon">edit_calendar</span>
          <h3>Modify Search</h3>
          <span className="hd-card-sub">{hotel.title}</span>
        </div>
        <div className="hd-card-body">
          <HotelSearchForm
            initialDestination={hotel.city}
            initialCheckIn={checkIn}
            initialCheckOut={checkOut}
            initialAdults={initialAdults}
            initialChildren={initialChildren}
            initialRooms={initialRooms}
            initialNationality={nationality}
          />
        </div>
      </section>

      <div className="td-layout">
        {/* ===== Left column ===== */}
        <div className="td-main">
          {/* Hotel details */}
          <section className="hd-card hd-details">
            <div className="hd-stars" aria-label={`${hotel.stars} star hotel`}>
              {Array.from({ length: hotel.stars }).map((_, i) => (
                <MaterialIcon key={i} name="star" filled className="!text-[18px]" />
              ))}
              <span className="hd-type">{hotel.accommodationType}</span>
            </div>
            <div className="hd-title-row">
              <div>
                <h1 className="hd-title">{hotel.title}</h1>
                <p className="hd-address">
                  <MaterialIcon name="location_on" className="!text-[18px]" />
                  {hotel.location}
                </p>
              </div>
              <div className="hd-score">
                <span className="hd-score-num">{hotel.score.toFixed(1)}</span>
                <span className="hd-score-label">
                  {scoreLabel(hotel.score)}
                  <small>{hotel.reviewCount} reviews</small>
                </span>
              </div>
            </div>
          </section>

          {/* Overview */}
          <section className="hd-card hd-overview">
            <h3 className="hd-section-title">About this stay</h3>
            <div className={`hd-desc${descExpanded || !descriptionLong ? "" : " is-clamped"}`}>
              <p>{hotel.description}</p>
              <h4>Highlights</h4>
              <ul>
                {highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
            {descriptionLong ? (
              <button type="button" className="hd-readmore" onClick={() => setDescExpanded((v) => !v)}>
                {descExpanded ? "Read less" : "Read more"}
              </button>
            ) : null}
          </section>

          {/* Amenities */}
          <section className="hd-card hd-amenities">
            <h3 className="hd-section-title">Key amenities</h3>
            <div className="hd-amenity-grid">
              {hotel.amenities.map((a) => (
                <div key={a} className="hd-amenity">
                  <MaterialIcon name="check_circle" filled className="!text-[18px] text-green-600" />
                  <span>{a}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Room cards (template: room card + rate options table) */}
          <section className="hd-rooms">
            <h3 className="hd-section-title hd-section-title--lg">
              Available rooms <span className="hd-count">{hotel.rooms.length} rooms available</span>
            </h3>

            {hotel.rooms.map((room) => (
              <article key={room.id} className="hd-card hd-room">
                <div className="hd-room-head">
                  <div className="hd-room-thumb">
                    <Image src={room.image} alt={room.name} fill sizes="(max-width:767px) 100vw, 160px" className="object-cover" />
                  </div>
                  <div className="hd-room-info">
                    <h4>{room.name}</h4>
                    <div className="hd-room-meta">
                      <span>
                        <MaterialIcon name="person" className="!text-[16px]" />
                        {room.maxOccupancy} {room.maxOccupancy > 1 ? "Adults" : "Adult"}
                      </span>
                      <span>
                        <MaterialIcon name="bed" className="!text-[16px]" />
                        {room.beds}
                      </span>
                    </div>
                    <p>{room.description}</p>
                    <div className="hd-chips">
                      {ROOM_FEATURES.slice(0, 4).map((f) => (
                        <span key={f} className="hd-chip">
                          <MaterialIcon name="check" className="!text-[13px]" />
                          {f}
                        </span>
                      ))}
                      <span className="hd-chip hd-chip--more">+{ROOM_FEATURES.length - 4} More</span>
                    </div>
                    <span className="hd-rates-pill">
                      {room.rates.length} {room.rates.length === 1 ? "Rate" : "Rates"}
                    </span>
                  </div>
                </div>

                <div className="hd-rate-table" role="table" aria-label={`${room.name} rates`}>
                  <div className="hd-rate-row hd-rate-row--head" role="row">
                    <span role="columnheader">Rate type</span>
                    <span role="columnheader" className="hd-col-features">Features</span>
                    <span role="columnheader" className="hd-col-price">Price</span>
                    <span role="columnheader" className="hd-col-qty">Qty</span>
                    <span role="columnheader" className="hd-col-action" />
                  </div>

                  {room.rates.map((rate) => {
                    const isSelected = rateQty(room, rate) > 0;
                    const qty = rateQty(room, rate);
                    const totalStay = rate.pricePerNight * nights * Math.max(1, qty);
                    return (
                      <div key={rate.id} role="row" className={`hd-rate-row${isSelected ? " is-selected" : ""}`}>
                        <div role="cell" className="hd-rate-type">
                          <strong>{rate.refundable ? "Refundable" : "Non-refundable"}</strong>
                          <span className="hd-rate-board">{rate.board}</span>
                          {rate.breakfastIncluded && !/breakfast/i.test(rate.board) ? (
                            <span className="hd-rate-bf">+ Breakfast</span>
                          ) : null}
                          {rate.refundable && rate.freeCancellationUntil ? (
                            <span className="hd-rate-free">
                              Free cancellation until {formatLongDate(rate.freeCancellationUntil)}
                            </span>
                          ) : null}
                        </div>

                        <div role="cell" className="hd-col-features hd-rate-features">
                          <span>
                            <MaterialIcon name="restaurant" className="!text-[14px]" />
                            {rate.breakfastIncluded ? "Breakfast included" : "Room only"}
                          </span>
                          {rate.refundable ? (
                            <span>
                              <MaterialIcon name="event_available" className="!text-[14px]" />
                              Free cancellation
                            </span>
                          ) : null}
                        </div>

                        <div role="cell" className="hd-col-price hd-rate-price">
                          <strong>{formatMoney(hotel.currency, rate.pricePerNight)}</strong>
                          <span>per night</span>
                          <small>Total {formatMoney(hotel.currency, totalStay)}</small>
                        </div>

                        <div role="cell" className="hd-col-qty">
                          <select
                            className="hd-qty"
                            aria-label={`Rooms for ${room.name}`}
                            value={qty}
                            onChange={(e) => setRate(room, rate, Number(e.target.value))}
                          >
                            {Array.from({ length: MAX_QTY + 1 }, (_, n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div role="cell" className="hd-col-action">
                          <button
                            type="button"
                            className={`hd-select-btn${isSelected ? " is-selected" : ""}`}
                            onClick={() => (isSelected ? setRate(room, rate, 0) : setRate(room, rate, 1))}
                          >
                            {isSelected ? (
                              <>
                                <MaterialIcon name="check" className="!text-[16px]" />
                                Selected
                              </>
                            ) : (
                              "Select Room"
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </section>

          {/* Map */}
          <section className="hd-card hd-map">
            <div className="hd-map-head">
              <div>
                <h3 className="hd-section-title">Location on Map</h3>
                <p className="hd-address">
                  <MaterialIcon name="location_on" className="!text-[18px]" />
                  {hotel.title}, {hotel.location}
                </p>
              </div>
              <a
                className="hd-map-link"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.title} ${hotel.location}`)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MaterialIcon name="open_in_new" className="!text-[16px]" />
                Open in Google Maps
              </a>
            </div>
            <div className="hd-map-frame">
              <iframe
                title={`Map of ${hotel.title}`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://www.google.com/maps?q=${encodeURIComponent(`${hotel.title} ${hotel.location}`)}&output=embed`}
              />
            </div>
          </section>
        </div>

        {/* ===== Right column: price card (sticky) ===== */}
        <HotelBookingSidebar
          hotel={hotel}
          selectedRooms={selectedRooms}
          checkIn={checkIn}
          checkOut={checkOut}
          adults={initialAdults}
          childrenCount={initialChildren}
          roomsCount={initialRooms}
          nationality={nationality}
          onDatesChange={(ci, co) => {
            setCheckIn(ci);
            setCheckOut(co);
          }}
        />
      </div>

      {/* ===== Full width sections ===== */}
      <div className="hd-full">
        <section className="hd-card">
          <h3 className="hd-section-title">Cancellation Policy</h3>
          <ul className="hd-policy-list">
            <li>{hotel.cancellationPolicy}</li>
            <li>Non-refundable rates cannot be cancelled or changed; the full amount is charged at booking.</li>
            <li>Late cancellations and no-shows are charged the first night.</li>
          </ul>
        </section>

        <section className="hd-card">
          <h3 className="hd-section-title">Privacy Policy</h3>
          <p className="hd-policy-text">
            Your personal information is collected solely for reservation purposes and is protected in accordance
            with applicable data protection regulations.
          </p>
        </section>

        <section className="hd-card">
          <div className="hd-reviews-head">
            <h3 className="hd-section-title">Traveller reviews</h3>
            <span className="hd-review-score">
              {hotel.score.toFixed(1)}
              <small>/10</small>
            </span>
          </div>
          <p className="hd-review-count">
            {scoreLabel(hotel.score)} · based on {hotel.reviewCount} reviews
          </p>
          <div className="hd-review-list">
            {reviews.map((r) => (
              <article key={r.id} className="hd-review">
                <div className="hd-review-top">
                  <div className="hd-avatar">{r.author.charAt(0)}</div>
                  <div>
                    <strong>{r.author}</strong>
                    <span>
                      {r.country} · {r.tripType} · {r.date}
                    </span>
                  </div>
                  <span className="hd-review-rating">{r.rating.toFixed(1)}</span>
                </div>
                <h4>{r.title}</h4>
                <p>{r.text}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
