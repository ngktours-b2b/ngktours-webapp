"use client";

import Image from "next/image";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { BookingHoldTimer } from "@/components/tours/BookingHoldTimer";
import { formatLongDate } from "@/lib/tours/search-url";
import { formatMoney, partyLabel } from "@/lib/tours/pricing";
import type { BookingPricing, BookingSession } from "@/types/tours";

type Props = {
  session: BookingSession;
  pricing: BookingPricing;
  durationLabel: string;
  promoCode: string;
  promoError: string | null;
  promoApplied: boolean;
  promoLoading: boolean;
  onPromoCodeChange: (value: string) => void;
  onApplyPromo: () => void;
  onClearPromo: () => void;
};

export function TourBookingSummary({
  session,
  pricing,
  durationLabel,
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
          <Image src={session.tourImage} alt="" width={56} height={56} className="object-cover rounded-[12px]" />
          <div>
            <h3>{session.tourTitle}</h3>
            <p>{session.location}</p>
          </div>
        </div>
        <div className="tb-meta-box">
          <div>
            <span>Start Date</span>
            <strong>{formatLongDate(session.date)}</strong>
          </div>
          <div>
            <span>Duration</span>
            <strong>{durationLabel}</strong>
          </div>
          <div>
            <span>Travelers</span>
            <strong>{partyLabel(session.adults, session.children)}</strong>
          </div>
        </div>
      </div>

      <div className="tb-aside-card">
        <div className="tb-summary-head">
          <h2>Booking Summary</h2>
          <span className="total">{formatMoney(pricing.currency, pricing.total)}</span>
        </div>
        <div className="tb-line">
          <span>Adults × {pricing.adults}</span>
          <span>{formatMoney(pricing.currency, pricing.adultUnit * pricing.adults)}</span>
        </div>
        {pricing.children > 0 ? (
          <div className="tb-line">
            <span>Children × {pricing.children}</span>
            <span>{formatMoney(pricing.currency, pricing.childUnit * pricing.children)}</span>
          </div>
        ) : null}
        <div className="tb-line">
          <span>Tour Price</span>
          <span>{formatMoney(pricing.currency, pricing.subtotal)}</span>
        </div>
        <div className="tb-line">
          <span>Taxes & Fees</span>
          <span>Included</span>
        </div>
        {promoApplied && pricing.discountAmount > 0 ? (
          <div className="tb-line" style={{ color: "#059669" }}>
            <span>Promo ({pricing.promoCode})</span>
            <span>-{formatMoney(pricing.currency, pricing.discountAmount)}</span>
          </div>
        ) : null}
        <div className="tb-line total">
          <span>Total Price</span>
          <span>{formatMoney(pricing.currency, pricing.total)}</span>
        </div>
      </div>

      <div className="tb-aside-card">
        <div className="tb-promo-title">
          <MaterialIcon name="confirmation_number" className="!text-[18px]" />
          Promo Code
        </div>
        {!promoApplied ? (
          <div>
            <div className="tb-promo">
              <input
                type="text"
                value={promoCode}
                onChange={(e) => onPromoCodeChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onApplyPromo();
                  }
                }}
                placeholder="Enter promo code"
                disabled={promoLoading}
              />
              <button
                type="button"
                className="btn"
                onClick={onApplyPromo}
                disabled={promoLoading || !promoCode.trim()}
              >
                {promoLoading ? "Checking..." : "Apply"}
              </button>
            </div>
            {promoError ? <div className="promo-err">{promoError}</div> : null}
            <p className="text-[11px] text-slate-400 mt-1 mb-0">Try DISCOUNT10, SAVE15, or WELCOME5</p>
          </div>
        ) : (
          <div className="promo-ok flex items-center justify-between gap-2">
            <span>Promo {pricing.promoCode} applied</span>
            <button type="button" className="text-xs font-semibold underline" onClick={onClearPromo}>
              Remove
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
