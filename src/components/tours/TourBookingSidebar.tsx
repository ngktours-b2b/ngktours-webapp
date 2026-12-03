"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/CartProvider";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TourDatePicker } from "@/components/tours/TourDatePicker";
import { formatMoney, partyLabel } from "@/lib/tours/pricing";
import type { Tour, TourDeparture } from "@/types/tours";

type Props = {
  tour: Tour;
  departures: TourDeparture[];
  initialDate?: string;
  initialAdults?: number;
  initialChildren?: number;
};

type TourExtra = {
  id: string;
  label: string;
  hint: string;
  price: number;
};

const MAX_INFANTS = 4;

function durationLabel(tour: Tour): string {
  if (tour.durationDays <= 1 && tour.durationNights === 0) return "1 Day";
  if (tour.durationNights > 0) {
    return `${tour.durationDays}D / ${tour.durationNights}N`;
  }
  return `${tour.durationDays} Days`;
}

function unitMoney(currency: string, amount: number): string {
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function PaxStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="td-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Decrease ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <MaterialIcon name="remove" className="!text-[14px]" />
      </button>
      <select
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label={`Increase ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <MaterialIcon name="add" className="!text-[14px]" />
      </button>
    </div>
  );
}

/** Tour-only booking price card. Edit freely — does not affect packages/stays/cars. */
export function TourBookingSidebar({
  tour,
  departures,
  initialDate,
  initialAdults = 1,
  initialChildren = 0,
}: Props) {
  const router = useRouter();
  const { addItem } = useCart();
  const [cartAdded, setCartAdded] = useState(false);
  const [date, setDate] = useState(initialDate || "");
  const [adults, setAdults] = useState(Math.min(Math.max(1, initialAdults), tour.maxAdults));
  const [children, setChildren] = useState(Math.min(Math.max(0, initialChildren), tour.maxChildren));
  const [infants, setInfants] = useState(0);
  const [showInfants, setShowInfants] = useState(false);
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [openPanel, setOpenPanel] = useState<"extras" | "breakdown" | null>(null);
  const extrasOpen = openPanel === "extras";
  const breakdownOpen = openPanel === "breakdown";
  const togglePanel = (panel: "extras" | "breakdown") => {
    setOpenPanel((current) => (current === panel ? null : panel));
  };
  const [error, setError] = useState<string | null>(null);

  const extras = useMemo<TourExtra[]>(
    () => [
      {
        id: "entry-ticket",
        label: "Entry Ticket",
        hint: "Attraction admission per adult",
        price: Math.max(25, Math.round(tour.priceAdult * 0.18)),
      },
      {
        id: "hotel-pickup",
        label: "Hotel Pickup",
        hint: "Private transfer from hotel",
        price: Math.max(35, Math.round(tour.priceAdult * 0.22)),
      },
      {
        id: "lunch",
        label: "Lunch Upgrade",
        hint: "Set menu lunch included",
        price: Math.max(18, Math.round(tour.priceAdult * 0.12)),
      },
      {
        id: "photo-package",
        label: "Photo Package",
        hint: "Professional digital photos",
        price: Math.max(15, Math.round(tour.priceAdult * 0.1)),
      },
    ],
    [tour.priceAdult],
  );

  const availableDates = useMemo(() => departures.map((d) => d.date), [departures]);

  const selected = useMemo(() => {
    if (!date) return undefined;
    return departures.find((d) => d.date === date);
  }, [departures, date]);

  const adultUnit = selected?.priceAdult ?? tour.priceAdult;
  const childUnit = selected?.priceChild ?? tour.priceChild;
  const infantUnit = 0;
  const adultTotal = adultUnit * adults;
  const childTotal = childUnit * children;
  const infantTotal = infantUnit * infants;
  const extrasTotal = extras
    .filter((extra) => selectedExtras.includes(extra.id))
    .reduce((sum, extra) => sum + extra.price, 0);
  const total = adultTotal + childTotal + infantTotal + extrasTotal;

  const setAdultsClamped = (n: number) => setAdults(Math.min(tour.maxAdults, Math.max(1, n)));
  const setChildrenClamped = (n: number) => setChildren(Math.min(tour.maxChildren, Math.max(0, n)));
  const setInfantsClamped = (n: number) => {
    setInfants(Math.min(MAX_INFANTS, Math.max(0, n)));
  };
  const revealInfants = () => {
    setShowInfants(true);
    setInfants((n) => (n > 0 ? n : 1));
  };
  const hideInfants = () => {
    setShowInfants(false);
    setInfants(0);
  };

  const toggleExtra = (id: string) => {
    setSelectedExtras((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setCartAdded(false);
  };

  const validateDate = () => {
    if (!date) {
      setError("Please select a start date");
      return false;
    }
    if (availableDates.length > 0 && !availableDates.includes(date)) {
      setError("Please choose an available departure date");
      return false;
    }
    setError(null);
    return true;
  };

  const buildCartItem = () => {
    const chosenExtras = extras.filter((extra) => selectedExtras.includes(extra.id));
    return {
      id: `tour:${tour.slug}:${date}`,
      category: "tour" as const,
      categoryLabel: "Tour",
      title: tour.title,
      subtitle: tour.location,
      slug: tour.slug,
      href: `/tours/${tour.slug}`,
      image: tour.image,
      currency: tour.currency,
      dateLabel: date,
      meta: [
        { icon: "schedule", label: "Duration", value: durationLabel(tour) },
        ...(chosenExtras.length
          ? [{ icon: "add_circle", label: "Extras", value: chosenExtras.map((e) => e.label).join(", ") }]
          : []),
      ],
      adults,
      children,
      adultPrice: adultUnit,
      childPrice: childUnit,
      editableGuests: extrasTotal === 0,
      fixedTotal: extrasTotal > 0 ? total : undefined,
      unitNote: `${unitMoney(tour.currency, adultUnit)} / adult`,
      details: {
        date,
        duration: durationLabel(tour),
        extras: chosenExtras.map((e) => e.label).join(", ") || undefined,
      },
    };
  };

  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  const bookNow = () => {
    if (!validateDate()) return;
    addItem(buildCartItem());
    setMobileOpen(false);
    router.push("/cart");
  };

  const addToCart = () => {
    if (!validateDate()) return;
    addItem(buildCartItem());
    setCartAdded(true);
  };

  return (
    <div className={`td-aside ${mobileOpen ? "is-mobile-open" : ""}`}>
      {/* Mobile Sticky Bottom Bar (collapsed state on < 1024px) */}
      <div className="td-mobile-bar" role="region" aria-label="Tour booking summary">
        <button
          type="button"
          className="td-mobile-bar-summary"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-controls="tour-mobile-price-sheet"
        >
          <div className="td-mobile-bar-price">
            <span className="td-mobile-bar-from">Total</span>
            <strong>{formatMoney(tour.currency, total)}</strong>
          </div>
          <div className="td-mobile-bar-meta">
            <span>{durationLabel(tour)}</span>
            <span aria-hidden>·</span>
            <span>{partyLabel(adults, children)}</span>
            {date ? (
              <>
                <span aria-hidden>·</span>
                <span>{date}</span>
              </>
            ) : null}
          </div>
        </button>
        <button
          type="button"
          className="td-mobile-bar-cta"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-controls="tour-mobile-price-sheet"
        >
          <span>Select &amp; Book</span>
          <MaterialIcon name="expand_less" className="!text-[18px]" />
        </button>
      </div>

      <aside id="tour-mobile-price-sheet" className="td-sidebar tour-price-card">
        {/* Mobile Full-Screen Sheet Top Bar */}
        <div className="td-mobile-sheet-head">
          <div className="td-mobile-sheet-title">
            <strong>Book This Tour</strong>
            <span>{formatMoney(tour.currency, total)} · {partyLabel(adults, children)}</span>
          </div>
          <button
            type="button"
            className="td-mobile-sheet-close"
            aria-label="Close booking panel"
            onClick={() => setMobileOpen(false)}
          >
            <MaterialIcon name="close" className="!text-[20px]" />
          </button>
        </div>

        <div className="td-price-card-head">
          <div className="td-price-card-meta">
            <span className="td-best-value">
              <MaterialIcon name="local_fire_department" className="!text-[12px]" />
              Best Value
            </span>
            <span className="td-duration">
              <MaterialIcon name="schedule" className="!text-[14px]" />
              {durationLabel(tour)}
            </span>
          </div>

          <h3 className="td-price-card-title">{tour.title}</h3>

          <div className="td-split-prices">
            <div className="td-split-price">
              <span className="td-split-label">Adult (18+)</span>
              <div className="td-split-amount">
                <span className="from">From</span> {unitMoney(tour.currency, adultUnit)}
              </div>
            </div>
            <div className="td-split-price">
              <span className="td-split-label">Child (2-17)</span>
              <div className="td-split-amount">
                <span className="from">From</span> {unitMoney(tour.currency, childUnit)}
              </div>
            </div>
          </div>
        </div>

        <div className="td-price-card-body">
          <div className="td-field">
            <label htmlFor="start_date">Start Date</label>
            <TourDatePicker
              id="start_date"
              value={date}
              onChange={(next) => {
                setDate(next);
                setError(null);
                setCartAdded(false);
              }}
              availableDates={availableDates}
              placeholder="Select date"
            />
            <p className="td-field-hint">Only available departure dates can be chosen.</p>
          </div>

          <div className="td-pax-list">
            <div className="td-pax-card">
              <div className="td-pax-info">
                <div className="td-pax-name">
                  <MaterialIcon name="person" className="td-pax-icon !text-[16px]" />
                  Adults
                </div>
                <div className="td-pax-sub">
                  Age 18+ · <span>{unitMoney(tour.currency, adultUnit)}</span>
                </div>
              </div>
              <PaxStepper
                label="Adults"
                value={adults}
                min={1}
                max={tour.maxAdults}
                onChange={setAdultsClamped}
              />
            </div>

            <div className="td-pax-card">
              <div className="td-pax-info">
                <div className="td-pax-name">
                  <MaterialIcon name="boy" className="td-pax-icon !text-[16px]" />
                  Children
                </div>
                <div className="td-pax-sub">
                  Age 2-17 · <span>{unitMoney(tour.currency, childUnit)}</span>
                </div>
              </div>
              <PaxStepper
                label="Children"
                value={children}
                min={0}
                max={tour.maxChildren}
                onChange={setChildrenClamped}
              />
            </div>

            {showInfants ? (
              <div className="td-pax-card td-pax-card-infant">
                <button
                  type="button"
                  className="td-remove-infant"
                  aria-label="Remove infants"
                  onClick={hideInfants}
                >
                  <MaterialIcon name="close" className="!text-[14px]" />
                </button>
                <div className="td-pax-info">
                  <div className="td-pax-name">
                    <MaterialIcon name="child_care" className="td-pax-icon !text-[16px]" />
                    Infants
                  </div>
                  <div className="td-pax-sub">
                    Age 0-1 · <span>Free</span>
                  </div>
                </div>
                <PaxStepper
                  label="Infants"
                  value={infants}
                  min={0}
                  max={MAX_INFANTS}
                  onChange={setInfantsClamped}
                />
              </div>
            ) : (
              <button type="button" className="td-add-infant" onClick={revealInfants}>
                <MaterialIcon name="add" className="!text-[14px]" />
                Add infant
              </button>
            )}
          </div>

          <div className={`td-breakdown${extrasOpen ? " is-open" : ""}`}>
            <button
              type="button"
              className="td-breakdown-toggle"
              aria-expanded={extrasOpen}
              onClick={() => togglePanel("extras")}
            >
              <span>
                <MaterialIcon name="add_circle" className="!text-[16px]" />
                Add Extras
                {selectedExtras.length > 0 ? (
                  <em className="td-extras-count">{selectedExtras.length}</em>
                ) : null}
              </span>
              <MaterialIcon name="expand_more" className="td-breakdown-chevron !text-[18px]" />
            </button>
            {extrasOpen ? (
              <div className="td-breakdown-panel td-extras-panel">
                {extras.map((extra) => {
                  const checked = selectedExtras.includes(extra.id);
                  return (
                    <label key={extra.id} className={`td-extra-item${checked ? " is-checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleExtra(extra.id)}
                      />
                      <span className="td-extra-copy">
                        <strong>{extra.label}</strong>
                        <small>{extra.hint}</small>
                      </span>
                      <span className="td-extra-price">+{unitMoney(tour.currency, extra.price)}</span>
                    </label>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className={`td-breakdown${breakdownOpen ? " is-open" : ""}`}>
            <button
              type="button"
              className="td-breakdown-toggle"
              aria-expanded={breakdownOpen}
              onClick={() => togglePanel("breakdown")}
            >
              <span>
                <MaterialIcon name="receipt_long" className="!text-[16px]" />
                View Price Breakdown
              </span>
              <MaterialIcon name="expand_more" className="td-breakdown-chevron !text-[18px]" />
            </button>
            {breakdownOpen ? (
              <div className="td-breakdown-panel">
                <div className="td-breakdown-row">
                  <span>
                    Adults ({adults} × {formatMoney(tour.currency, adultUnit)})
                  </span>
                  <strong>{formatMoney(tour.currency, adultTotal)}</strong>
                </div>
                {children > 0 ? (
                  <div className="td-breakdown-row">
                    <span>
                      Children ({children} × {formatMoney(tour.currency, childUnit)})
                    </span>
                    <strong>{formatMoney(tour.currency, childTotal)}</strong>
                  </div>
                ) : null}
                {infants > 0 ? (
                  <div className="td-breakdown-row">
                    <span>Infants ({infants} × Free)</span>
                    <strong>{formatMoney(tour.currency, 0)}</strong>
                  </div>
                ) : null}
                {extras
                  .filter((extra) => selectedExtras.includes(extra.id))
                  .map((extra) => (
                    <div key={extra.id} className="td-breakdown-row">
                      <span>{extra.label}</span>
                      <strong>{formatMoney(tour.currency, extra.price)}</strong>
                    </div>
                  ))}
                <div className="td-breakdown-row is-muted">
                  <span>Taxes & Service Fees</span>
                  <em>Included</em>
                </div>
              </div>
            ) : null}
          </div>

          <div className="td-total">
            <div>
              <span className="td-total-label">Total Amount</span>
              <span className="td-total-party">{partyLabel(adults, children, infants)}</span>
            </div>
            <div className="sum">{formatMoney(tour.currency, total)}</div>
          </div>

          {error ? <p className="td-book-error">{error}</p> : null}
          {cartAdded ? (
            <div className="cta-cart-toast">
              <span>Added to cart</span>
              <Link href="/cart">View Cart</Link>
            </div>
          ) : null}

          <div className="td-actions">
            <button type="button" className="td-book" onClick={bookNow}>
              <MaterialIcon name="event_available" className="!text-[18px]" />
              <span>Book Now</span>
            </button>
            <button type="button" className="td-cart" onClick={addToCart}>
              <MaterialIcon name="add_shopping_cart" className="!text-[18px]" />
              <span>{cartAdded ? "Added" : "Add to Cart"}</span>
            </button>
          </div>
        </div>

        <div className="td-trust">
          <div className="td-trust-row">
            <MaterialIcon name="check_circle" className="td-trust-icon success !text-[16px]" />
            <div>
              <strong>Reserve Now, Pay Later</strong>
              <p>Secure your spot with flexible reservation.</p>
            </div>
          </div>
          <div className="td-trust-foot">
            <MaterialIcon name="shield" className="td-trust-icon shield !text-[14px]" />
            <span>Free cancellation available</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
