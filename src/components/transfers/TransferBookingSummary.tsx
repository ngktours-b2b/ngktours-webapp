"use client";

import Image from "next/image";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { BookingHoldTimer } from "@/components/tours/BookingHoldTimer";
import { TRANSFER_EXTRAS } from "@/data/mock/transfers";
import { formatLongDate } from "@/lib/transfers/search-url";
import { formatMoney } from "@/lib/transfers/pricing";
import type { TransferBookingPricing, TransferBookingSession } from "@/types/transfers";

type Props = {
  session: TransferBookingSession;
  pricing: TransferBookingPricing;
  promoCode: string;
  promoError: string | null;
  promoApplied: boolean;
  promoLoading: boolean;
  onPromoCodeChange: (value: string) => void;
  onApplyPromo: () => void;
  onClearPromo: () => void;
};

export function TransferBookingSummary({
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
            src={session.vehicleImage}
            alt=""
            width={56}
            height={56}
            className="object-cover rounded-[12px]"
          />
          <div>
            <h3>{session.vehicleTitle}</h3>
            <p>{session.location}</p>
          </div>
        </div>
        <div className="tb-meta-box">
          <div>
            <span>Pick-up</span>
            <strong>{session.pickup}</strong>
          </div>
          <div>
            <span>Drop-off</span>
            <strong>{session.dropoff}</strong>
          </div>
          <div>
            <span>Date / Time</span>
            <strong>
              {formatLongDate(session.date)} · {session.time}
            </strong>
          </div>
        </div>
      </div>

      <div className="tb-aside-card">
        <div className="tb-summary-head">
          <div>
            <p className="text-[11px] font-medium text-gray-500 mb-[2px]">Booking Summary</p>
            <h2>Your transfer</h2>
          </div>
          <span className="total">{formatMoney(pricing.currency, pricing.total)}</span>
        </div>
        <div className="tb-line">
          <span>Car Transfer Price</span>
          <span>{formatMoney(pricing.currency, pricing.transferPrice)}</span>
        </div>
        {pricing.extrasTotal > 0 ? (
          <div className="tb-line">
            <span>
              Extras (
              {session.selectedExtras
                .map((id) => TRANSFER_EXTRAS.find((e) => e.id === id)?.label ?? id)
                .join(", ")}
              )
            </span>
            <span>{formatMoney(pricing.currency, pricing.extrasTotal)}</span>
          </div>
        ) : null}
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
