"use client";

import Image from "next/image";
import Link from "next/link";
import { hotelsCatalog, discountedHotelPrice } from "@/data/mock/hotels";
import { hotelDetailHref } from "@/lib/hotels/paths";
import { formatMoney } from "@/lib/hotels/pricing";

export function HotelsPopularCarousel() {
  const items = hotelsCatalog.filter((h) => h.featured).slice(0, 8);

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">Popular stays</h2>
          <Link className="fs-more" href="/NGK-hotels/search">
            View all
          </Link>
        </div>
        <div className="fs-rail">
          {items.map((h, i) => (
            <Link
              key={h.id}
              href={hotelDetailHref(h.slug)}
              className="fc fc-stay"
              style={{ ["--n" as string]: i }}
            >
              <div className="fc-media">
                <Image src={h.image} alt="" fill sizes="220px" className="object-cover" />
              </div>
              <div className="fc-body">
                <h3>{h.title}</h3>
                <p>{h.location}</p>
                <strong>{formatMoney(h.currency, discountedHotelPrice(h))}</strong>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
