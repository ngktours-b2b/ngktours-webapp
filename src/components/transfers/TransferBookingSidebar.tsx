"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/CartProvider";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { DatePicker } from "@/components/ui/DatePicker";
import { TRANSFER_EXTRAS } from "@/data/mock/transfers";
import { calculateTransferPricing, formatMoney } from "@/lib/transfers/pricing";
import type { TransferExtraId, TransferVehicle } from "@/types/transfers";

type Props = {
  vehicle: TransferVehicle;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  onMetaChange?: (patch: {
    pickup?: string;
    dropoff?: string;
    date?: string;
    time?: string;
    passengers?: number;
  }) => void;
};

/** Transfer-only booking price card. Edit freely — does not affect hotels/tours/cars. */
export function TransferBookingSidebar({
  vehicle,
  pickup,
  dropoff,
  date,
  time,
  passengers,
  onMetaChange,
}: Props) {
  const router = useRouter();
  const { addItem } = useCart();
  const [cartAdded, setCartAdded] = useState(false);
  const [extras, setExtras] = useState<TransferExtraId[]>([]);
  const [error, setError] = useState<string | null>(null);

  const pricing = useMemo(
    () =>
      calculateTransferPricing({
        currency: vehicle.currency,
        transferPrice: vehicle.price,
        selectedExtras: extras,
      }),
    [vehicle, extras],
  );

  const toggleExtra = (id: TransferExtraId) => {
    setExtras((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setCartAdded(false);
  };

  const buildCartItem = () => {
    const chosenExtras = TRANSFER_EXTRAS.filter((e) => extras.includes(e.id)).map((e) => e.label);
    return {
      id: `transfer:${vehicle.slug}:${date}:${time}`,
      category: "transfer" as const,
      categoryLabel: "Transfer",
      title: vehicle.title,
      subtitle: `${pickup} → ${dropoff}`,
      slug: vehicle.slug,
      href: `/transfers/${vehicle.slug}`,
      image: vehicle.image,
      currency: vehicle.currency,
      dateLabel: `${date} · ${time}`,
      meta: [
        { icon: "group", label: "Passengers", value: String(passengers) },
        ...(chosenExtras.length ? [{ icon: "add_circle", label: "Extras", value: chosenExtras.join(", ") }] : []),
      ],
      adults: passengers,
      children: 0,
      adultPrice: 0,
      childPrice: 0,
      editableGuests: false,
      fixedTotal: pricing.total,
      unitNote: "Fixed transfer fare",
      details: {
        pickup,
        dropoff,
        date,
        time,
        passengers,
        extras: chosenExtras.join(", ") || undefined,
      },
    };
  };

  const validate = () => {
    setError(null);
    if (!pickup || !dropoff) {
      setError("Enter pickup and drop-off locations");
      return false;
    }
    if (!date) {
      setError("Select a pick-up date");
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
      <aside className="td-sidebar transfer-price-card">
        <div className="td-price-card-head">
          <div className="td-price-card-meta">
            <span className="td-best-value">
              <MaterialIcon name="airport_shuttle" className="!text-[16px]" />
              Airport Transfer
            </span>
          </div>
          <h3 className="td-price-card-title">{vehicle.title}</h3>
          <div className="td-split-prices is-3">
            <div className="td-split-price">
              <span className="td-split-label">Total</span>
              <div className="td-split-amount">{formatMoney(vehicle.currency, pricing.total)}</div>
            </div>
            <div className="td-split-price">
              <span className="td-split-label">Passengers</span>
              <div className="td-split-amount">{passengers}</div>
            </div>
            <div className="td-split-price">
              <span className="td-split-label">Wait</span>
              <div className="td-split-amount">{vehicle.waitTimeMinutes ?? 30}m</div>
            </div>
          </div>
        </div>

        <div className="td-price-card-body space-y-3">
          <div className="td-field">
            <label>Pick-up</label>
            <input
              className="input"
              value={pickup}
              onChange={(e) => onMetaChange?.({ pickup: e.target.value })}
              placeholder="City or Airport"
            />
          </div>
          <div className="td-field">
            <label>Drop-off</label>
            <input
              className="input"
              value={dropoff}
              onChange={(e) => onMetaChange?.({ dropoff: e.target.value })}
              placeholder="City or Airport"
            />
          </div>
          <div className="td-field">
            <label>Date</label>
            <DatePicker value={date} onChange={(v) => onMetaChange?.({ date: v })} label="Pick-up Date" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="td-field">
              <label>Time</label>
              <input
                className="input"
                value={time}
                onChange={(e) => onMetaChange?.({ time: e.target.value })}
              />
            </div>
            <div className="td-field">
              <label>Passengers</label>
              <select
                className="select"
                value={passengers}
                onChange={(e) => onMetaChange?.({ passengers: Number(e.target.value) })}
              >
                {Array.from({ length: Math.min(12, vehicle.passengers) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="td-field">
            <label>Extras</label>
            <div className="space-y-2">
              {TRANSFER_EXTRAS.map((extra) => (
                <label key={extra.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={extras.includes(extra.id)}
                      onChange={() => toggleExtra(extra.id)}
                    />
                    {extra.label}
                  </span>
                  <span className="tabular-nums text-slate-600">
                    +{formatMoney(vehicle.currency, extra.price)}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {error ? <p className="field-error">{error}</p> : null}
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
              <strong>{vehicle.refundable ? "Free cancellation" : "Non-refundable"}</strong>
              <p>Fixed airport transfer price with professional driver.</p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
