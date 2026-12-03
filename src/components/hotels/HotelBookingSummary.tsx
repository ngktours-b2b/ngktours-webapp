"use client";

import Image from "next/image";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { BookingHoldTimer } from "@/components/tours/BookingHoldTimer";
import { formatLongDate } from "@/lib/hotels/search-url";
import { formatMoney } from "@/lib/hotels/pricing";
import type { HotelBookingPricing, HotelBookingSession } from "@/types/hotels";

type Props = {
  session: HotelBookingSession;
  pricing: HotelBookingPricing;
  promoCode: string;
  promoError: string | null;
  promoApplied: boolean;
  promoLoading: boolean;
  onPromoCodeChange: (value: string) => void;
  onApplyPromo: () => void;
  onClearPromo: () => void;
};

export function HotelBookingSummary({
  session,
  pricing,
  promoCode,
  promoError,
  promoApplied,
  promoLoading,
  onPromoCodeChange,
  onApplyPromo,
  onClearPromo,
}: Props) {
  return (
    <aside className="tb-aside">
      <BookingHoldTimer expiresAt={session.holdExpiresAt} />

      <div className="tb-aside-card">
        <div className="tb-summary-tour">
          <Image
            src={session.hotelImage}
            alt=""
            width={56}
            height={56}
            className="object-cover rounded-[12px]"
          />
          <div>
            <h3>{session.hotelTitle}</h3>
            <p>{session.location}</p>
          </div>
        </div>
        <div className="tb-meta-box">
          <div>
            <span>Check-in</span>
            <strong>{formatLongDate(session.checkIn)}</strong>
          </div>
          <div>
            <span>Nights</span>
            <strong>{session.nights}</strong>
          </div>
          <div>
            <span>Check-out</span>
            <strong>{formatLongDate(session.checkOut)}</strong>
          </div>
        </div>
      </div>

      <div className="tb-aside-card">
        <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-gray-400 mb-2 flex items-center gap-1">
          <MaterialIcon name="bed" className="!text-[14px]" />
          Selected Rooms
        </p>
        {session.selectedRooms.map((room) => (
          <div key={`${room.roomId}-${room.rateId}`} className="mb-3 pb-3 border-b border-gray-100 last:border-0">
            <p className="font-bold text-[13px] text-gray-900 leading-tight">{room.roomName}</p>
            <p className="text-xs text-slate-500 mb-1">{room.board}</p>
            <div className="tb-line">
              <span>Price per Night</span>
              <span>{formatMoney(session.currency, room.pricePerNight)}</span>
            </div>
            <div className="tb-line">
              <span>Nights × Rooms</span>
              <span>
                {session.nights} × {room.quantity}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="tb-aside-card">
        <div className="tb-summary-head">
          <div>
            <p className="text-[11px] font-medium text-gray-500 mb-[2px]">Booking Summary</p>
            <h2>
              {session.selectedRooms.reduce((s, r) => s + r.quantity, 0)} Room
              {session.selectedRooms.reduce((s, r) => s + r.quantity, 0) === 1 ? "" : "s"} ·{" "}
              {session.nights} Night{session.nights === 1 ? "" : "s"}
            </h2>
          </div>
          <span className="total">{formatMoney(pricing.currency, pricing.total)}</span>
        </div>
        <div className="tb-line">
          <span>Rooms Total</span>
          <span>{formatMoney(pricing.currency, pricing.roomsSubtotal)}</span>
        </div>
        <div className="tb-line">
          <span>Taxes & Fees</span>
          <span>{formatMoney(pricing.currency, pricing.taxesFees)}</span>
        </div>
        {promoApplied && pricing.discountAmount > 0 ? (
          <div className="tb-line" style={{ color: "#059669" }}>
            <span>Promo ({pricing.promoCode})</span>
            <span>-{formatMoney(pricing.currency, pricing.discountAmount)}</span>
          </div>
        ) : null}
        <div className="tb-line total">
          <span>Total</span>
          <span>{formatMoney(pricing.currency, pricing.total)}</span>
        </div>
      </div>

      <div className="tb-aside-card">
        <div className="tb-promo-title">
          <MaterialIcon name="confirmation_number" className="!text-[18px]" />
          Promo code
        </div>
        {!promoApplied ? (
          <div className="tb-promo-row">
            <input
              className="input text-sm font-mono flex-1"
              placeholder="Enter promo code"
              value={promoCode}
              disabled={promoLoading}
              onChange={(e) => onPromoCodeChange(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onApplyPromo();
                }
              }}
            />
            <button type="button" className="btn text-sm" disabled={promoLoading} onClick={onApplyPromo}>
              {promoLoading ? "Checking..." : "Apply"}
            </button>
          </div>
        ) : (
          <button type="button" className="text-sm text-primary font-semibold" onClick={onClearPromo}>
            Remove promo
          </button>
        )}
        {promoError ? <p className="field-error mt-2">{promoError}</p> : null}
      </div>
    </aside>
  );
}
