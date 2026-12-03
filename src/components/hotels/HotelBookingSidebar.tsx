"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/CartProvider";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { calculateHotelPricing, formatMoney, nightsBetween } from "@/lib/hotels/pricing";
import type { Hotel, SelectedHotelRoom } from "@/types/hotels";

type Props = {
  hotel: Hotel;
  selectedRooms: SelectedHotelRoom[];
  checkIn: string;
  checkOut: string;
  adults: number;
  childrenCount: number;
  roomsCount: number;
  nationality?: string;
  onDatesChange?: (checkIn: string, checkOut: string) => void;
};

/** Hotel-only booking price card. Edit freely — does not affect tours/packages/transfers. */
export function HotelBookingSidebar({
  hotel,
  selectedRooms,
  checkIn,
  checkOut,
  adults,
  childrenCount,
  roomsCount,
  nationality,
  onDatesChange,
}: Props) {
  const router = useRouter();
  const { addItem } = useCart();
  const [cartAdded, setCartAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nights = nightsBetween(checkIn, checkOut);
  const pricing = useMemo(
    () =>
      calculateHotelPricing({
        currency: hotel.currency,
        nights,
        selectedRooms,
      }),
    [hotel.currency, nights, selectedRooms],
  );

  const buildCartItem = () => {
    const totalRoomQty = selectedRooms.reduce((s, r) => s + r.quantity, 0);
    const roomsSummary = selectedRooms.map((r) => `${r.quantity}× ${r.roomName} (${r.board})`).join(", ");
    return {
      id: `hotel:${hotel.slug}:${checkIn}:${checkOut}`,
      category: "hotel" as const,
      categoryLabel: "Hotel",
      title: hotel.title,
      subtitle: hotel.location,
      slug: hotel.slug,
      href: `/NGK-hotels/${hotel.slug}`,
      image: hotel.image,
      currency: hotel.currency,
      dateLabel: `${checkIn} → ${checkOut}`,
      meta: [
        { icon: "nights_stay", label: "Stay", value: `${nights} ${nights === 1 ? "Night" : "Nights"}` },
        { icon: "king_bed", label: "Rooms", value: roomsSummary },
      ],
      adults,
      children: childrenCount,
      adultPrice: 0,
      childPrice: 0,
      editableGuests: false,
      fixedTotal: pricing.total,
      unitNote: `${totalRoomQty} ${totalRoomQty === 1 ? "room" : "rooms"} · ${nights}n`,
      details: {
        checkIn,
        checkOut,
        nights,
        roomsSummary,
        nationality,
      },
    };
  };

  const validate = () => {
    setError(null);
    if (!checkIn || !checkOut) {
      setError("Select check-in and check-out dates");
      return false;
    }
    if (!selectedRooms.length) {
      setError("Select at least one room rate");
      return false;
    }
    return true;
  };

  const onBook = () => {
    if (!validate()) return;
    addItem(buildCartItem());
    router.push("/cart");
  };

  const onAddToCart = () => {
    if (!validate()) return;
    addItem(buildCartItem());
    setCartAdded(true);
  };

  return (
    <div className="td-aside">
      <aside className="td-sidebar hotel-price-card">
        <div className="td-price-card-head">
          <div className="td-price-card-meta">
            <span className="td-best-value">
              <MaterialIcon name="apartment" className="!text-[16px]" />
              NGK Hotels
            </span>
            <span className="td-duration">
              {nights} Night{nights === 1 ? "" : "s"}
            </span>
          </div>
          <h3 className="td-price-card-title">{hotel.title}</h3>
          <div className="td-split-prices">
            <div className="td-split-price">
              <span className="td-split-label">Total</span>
              <div className="td-split-amount">
                {selectedRooms.length
                  ? formatMoney(hotel.currency, pricing.total)
                  : formatMoney(hotel.currency, hotel.priceFrom)}
              </div>
            </div>
            <div className="td-split-price">
              <span className="td-split-label">Rooms</span>
              <div className="td-split-amount">
                {selectedRooms.reduce((s, r) => s + r.quantity, 0) || roomsCount}
              </div>
            </div>
          </div>
        </div>

        <div className="td-price-card-body">
          <div className="td-field">
            <label>Stay dates</label>
            <DateRangePicker
              start={checkIn}
              end={checkOut}
              variant="field"
              onChange={(next) => onDatesChange?.(next.start, next.end)}
              startLabel="Check-in"
              endLabel="Check-out"
            />
          </div>

          {selectedRooms.length ? (
            <ul className="td-pax-list">
              {selectedRooms.map((r) => (
                <li key={`${r.roomId}-${r.rateId}`} className="td-pax-card">
                  <div>
                    <div className="td-pax-name">{r.roomName}</div>
                    <div className="td-pax-sub">
                      {r.board} · Qty {r.quantity}
                    </div>
                  </div>
                  <div className="td-split-amount text-sm">
                    {formatMoney(hotel.currency, r.pricePerNight)}
                    <span className="from">/n</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="td-field-hint">Select room rates below to continue.</p>
          )}

          {error ? <p className="field-error mt-2">{error}</p> : null}
          {cartAdded ? (
            <div className="cta-cart-toast">
              <span>Added to cart</span>
              <Link href="/cart">View Cart</Link>
            </div>
          ) : null}

          <div className="td-actions cta-dual-row">
            <button type="button" className="td-book" onClick={onBook}>
              <span>Book Now</span>
            </button>
            <button type="button" className="cta-add-cart-btn" onClick={onAddToCart}>
              <MaterialIcon name="add_shopping_cart" className="!text-[18px]" />
              <span>{cartAdded ? "Added" : "Add to Cart"}</span>
            </button>
          </div>
        </div>

        <div className="td-trust">
          <div className="td-trust-row">
            <div>
              <strong>Free cancellation</strong>
              <p>{hotel.cancellationPolicy}</p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
