"use client";

import Image from "next/image";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { discountedHotelPrice } from "@/data/mock/hotels";
import { hotelDetailHref } from "@/lib/hotels/paths";
import { formatMoney } from "@/lib/hotels/pricing";
import type { Hotel } from "@/types/hotels";

type Props = {
  hotel: Hotel;
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  childrenCount?: number;
  rooms?: number;
  nationality?: string;
};

export function HotelResultCard({
  hotel,
  checkIn,
  checkOut,
  adults = 2,
  childrenCount = 0,
  rooms = 1,
  nationality,
}: Props) {
  const price = discountedHotelPrice(hotel);
  const qs = new URLSearchParams();
  if (checkIn) qs.set("checkIn", checkIn);
  if (checkOut) qs.set("checkOut", checkOut);
  if (adults) qs.set("adults", String(adults));
  if (childrenCount) qs.set("children", String(childrenCount));
  if (rooms) qs.set("rooms", String(rooms));
  if (nationality) qs.set("nationality", nationality);
  const href = hotelDetailHref(hotel.slug, qs.toString() || undefined);

  return (
    <article className="hotel-result-card">
      <div className="hotel-result-main">
        <div className="hotel-result-media">
          <Link href={href} className="absolute inset-0 block">
            <Image
              src={hotel.image}
              alt={hotel.title}
              fill
              sizes="(max-width:767px) 100vw, 280px"
              className="object-cover"
            />
          </Link>
          <span className="trc-badge-duration">{hotel.accommodationType}</span>
          <span className="trc-badge-rating">
            <MaterialIcon name="star" className="!text-[14px] text-amber-300" filled />
            {hotel.score.toFixed(1)}
          </span>
        </div>
        <div className="hotel-result-body">
          <h3>
            <Link href={href} className="hover:text-blue-600 transition-colors">
              {hotel.title}
            </Link>
          </h3>
          <div className="trc-loc">
            <MaterialIcon name="location_on" className="!text-[16px]" />
            {hotel.location}
          </div>
          <div className="trc-stars" aria-label={`${hotel.stars} stars`}>
            {Array.from({ length: 5 }, (_, i) => (
              <MaterialIcon
                key={i}
                name="star"
                filled={i < hotel.stars}
                className={`!text-[16px] ${i < hotel.stars ? "text-yellow-500" : "text-slate-300"}`}
              />
            ))}
            <span className="score">({hotel.score.toFixed(1)})</span>
          </div>
          <div className="trc-foot">
            <div className="trc-price">
              <p className="from">From</p>
              <p className="amount">{formatMoney(hotel.currency, price)}</p>
              <p className="per">per night</p>
            </div>
            <Link href={href} className="btn">
              View Rooms
              <MaterialIcon name="arrow_forward" className="!text-[18px]" />
            </Link>
          </div>
        </div>
      </div>
      <div className="hotel-result-strip">
        <MaterialIcon name="apartment" className="!text-[14px]" />
        {hotel.amenities.slice(0, 3).join(" · ")}
      </div>
    </article>
  );
}
