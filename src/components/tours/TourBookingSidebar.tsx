"use client";

import Link from "next/link";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  createStorefrontTourBookingAction,
  evaluateStorefrontTourBookingAction,
  loadStorefrontTourCalendarAvailabilityAction,
} from "@/app/(public)/tours/booking-engine-actions";
import { useCart } from "@/components/cart/CartProvider";
import { SignInForPrices } from "@/components/storefront/SignInForPrices";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TourDatePicker } from "@/components/tours/TourDatePicker";
import { isPricedTour, type PublicTour } from "@/lib/catalog/public-cards";
import { formatMoney, partyLabel } from "@/lib/tours/pricing";
import type {
  BookingPaymentMethod,
  BookingRecord,
  TourExtraItem,
  TourPriceQuoteResult,
} from "@/types/booking-engine";
import type { Tour, TourDeparture } from "@/types/tours";

type Props = {
  tour: Tour | PublicTour;
  departures: TourDeparture[];
  canViewPrices?: boolean;
  cmsTourId?: string | null;
  detailPath?: string;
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

function durationLabel(tour: Tour | PublicTour): string {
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
  canViewPrices = false,
  cmsTourId = null,
  detailPath,
  initialDate,
  initialAdults = 1,
  initialChildren = 0,
}: Props) {
  const router = useRouter();
  const { addItem } = useCart();
  const isEngineTour = Boolean(canViewPrices && cmsTourId);
  const pricedTour = canViewPrices && isPricedTour(tour) ? tour : null;
  const isMockPricing = !isEngineTour && !isPricedTour(tour) && tour.isMockPricing === true;
  const priceBadgeText = isPricedTour(tour)
    ? "Best Value"
    : tour.showPriceBadge === true
      ? (tour.priceBadgeText ?? "").trim()
      : "";
  const priceTooltip = isPricedTour(tour)
    ? "Per person · taxes included"
    : (tour.priceTooltip ?? "").trim();
  const resolvedDetailPath = detailPath ?? `/tours/${tour.slug}`;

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

  // Live Central Engine state (Availability + Pricing + Booking) for CMS tours
  const [engineLoading, setEngineLoading] = useState(false);
  const [engineAvailable, setEngineAvailable] = useState<boolean | null>(null);
  const [engineQuote, setEngineQuote] = useState<Extract<TourPriceQuoteResult, { ok: true }> | null>(null);
  const [engineExtrasConfig, setEngineExtrasConfig] = useState<TourExtraItem[]>([]);
  const [engineCheckoutOpen, setEngineCheckoutOpen] = useState(false);
  const [engineSubmitting, setEngineSubmitting] = useState(false);
  const [engineLeadName, setEngineLeadName] = useState("");
  const [engineLeadEmail, setEngineLeadEmail] = useState("");
  const [engineLeadPhone, setEngineLeadPhone] = useState("");
  const [enginePaymentMethod, setEnginePaymentMethod] =
    useState<BookingPaymentMethod>("bank_transfer");
  const [engineIdempotencyKey, setEngineIdempotencyKey] = useState<string>("");
  const [engineConfirmed, setEngineConfirmed] = useState<{
    booking: BookingRecord;
    paymentMessage: string;
  } | null>(null);
  const [engineSelectableDates, setEngineSelectableDates] = useState<string[]>(
    [],
  );
  const [engineClosedDates, setEngineClosedDates] = useState<string[]>([]);
  const loadedCalendarMonthsRef = useRef<Set<string>>(new Set());

  const monthBounds = useCallback((monthKey: string) => {
    const [yStr, mStr] = monthKey.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
      return null;
    }
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const fromDate = `${yStr}-${mStr}-01`;
    const toDate = `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`;
    return { fromDate, toDate };
  }, []);

  const ensureEngineCalendarMonth = useCallback(
    (monthKey: string) => {
      if (!isEngineTour || !cmsTourId) return;
      const cacheKey = `${monthKey}:${adults}:${children}:${infants}`;
      if (loadedCalendarMonthsRef.current.has(cacheKey)) return;
      const bounds = monthBounds(monthKey);
      if (!bounds) return;

      loadedCalendarMonthsRef.current.add(cacheKey);
      void loadStorefrontTourCalendarAvailabilityAction({
        tourId: cmsTourId,
        fromDate: bounds.fromDate,
        toDate: bounds.toDate,
        adults,
        children,
        infants,
      }).then((res) => {
        if (!res.ok) {
          loadedCalendarMonthsRef.current.delete(cacheKey);
          return;
        }
        startTransition(() => {
          setEngineSelectableDates((prev) => {
            const kept = prev.filter(
              (iso) => iso < bounds.fromDate || iso > bounds.toDate,
            );
            return [...kept, ...res.selectableDates].sort();
          });
          setEngineClosedDates((prev) => {
            const kept = prev.filter(
              (iso) => iso < bounds.fromDate || iso > bounds.toDate,
            );
            return [...kept, ...res.closedDates].sort();
          });
          setDate((current) => {
            if (
              !current ||
              current < bounds.fromDate ||
              current > bounds.toDate ||
              res.selectableDates.includes(current)
            ) {
              return current;
            }
            setError(null);
            setEngineAvailable(null);
            setEngineQuote(null);
            return "";
          });
        });
      });
    },
    [isEngineTour, cmsTourId, adults, children, infants, monthBounds],
  );

  // Prefetch current and next month for engine-backed calendars.
  useEffect(() => {
    if (!isEngineTour || !cmsTourId) return;
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const currentKey = `${year}-${String(month).padStart(2, "0")}`;
    const next = new Date(year, month, 1);
    const nextKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
    ensureEngineCalendarMonth(currentKey);
    ensureEngineCalendarMonth(nextKey);
  }, [isEngineTour, cmsTourId, adults, children, infants, ensureEngineCalendarMonth]);

  useEffect(() => {
    if (!isEngineTour || !cmsTourId || !date) {
      return;
    }

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setEngineLoading(true);
      setError(null);
    });

    evaluateStorefrontTourBookingAction({
      tourId: cmsTourId,
      serviceDate: date,
      adults,
      children,
      infants,
      selectedExtras: selectedExtras.map((extraId) => ({ extraId, quantity: 1 })),
    })
      .then((res) => {
        if (cancelled) return;
        if (res.availableExtras) {
          setEngineExtrasConfig(res.availableExtras);
        }
        if (!res.ok) {
          setEngineAvailable(res.available ?? null);
          setEngineQuote(null);
          setError(res.error ?? "Unable to evaluate pricing for this date.");
          return;
        }
        if (res.available === false) {
          setEngineAvailable(false);
          setEngineQuote(null);
          setError(res.availability?.reason ?? "Selected date is unavailable.");
          return;
        }
        setEngineAvailable(true);
        setEngineQuote(res.quote ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setEngineQuote(null);
        setError("Unable to evaluate availability and pricing right now.");
      })
      .finally(() => {
        if (!cancelled) setEngineLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEngineTour, cmsTourId, date, adults, children, infants, selectedExtras]);

  const activeEngineQuote = isEngineTour && date ? engineQuote : null;
  const activeEngineAvailable = isEngineTour && date ? engineAvailable : null;
  const displayCurrency = activeEngineQuote?.currencyCode ?? (pricedTour ? pricedTour.currency : "USD");

  const MOCK_ADULT_PRICE = 120;
  const MOCK_CHILD_PRICE = 85;
  const mockOutlineClass = "mock-unwired";

  const extras = useMemo<TourExtra[]>(() => {
    if (isEngineTour) {
      return engineExtrasConfig.map((e) => ({
        id: e.id,
        label: e.name,
        hint: e.description || "Optional tour extra",
        price: e.unitPriceMinor / 100,
      }));
    }
    const baseAdult = pricedTour ? pricedTour.priceAdult : MOCK_ADULT_PRICE;
    return [
      {
        id: "entry-ticket",
        label: "Entry Ticket",
        hint: "Attraction admission per adult",
        price: Math.max(25, Math.round(baseAdult * 0.18)),
      },
      {
        id: "hotel-pickup",
        label: "Hotel Pickup",
        hint: "Private transfer from hotel",
        price: Math.max(35, Math.round(baseAdult * 0.22)),
      },
      {
        id: "lunch",
        label: "Lunch Upgrade",
        hint: "Set menu lunch included",
        price: Math.max(18, Math.round(baseAdult * 0.12)),
      },
      {
        id: "photo-package",
        label: "Photo Package",
        hint: "Professional digital photos",
        price: Math.max(15, Math.round(baseAdult * 0.1)),
      },
    ];
  }, [isEngineTour, engineExtrasConfig, pricedTour]);

  const departureDates = useMemo(
    () => departures.map((d) => d.date),
    [departures],
  );
  const availableDates = isEngineTour ? engineSelectableDates : departureDates;
  const closedDates = isEngineTour ? engineClosedDates : [];
  const restrictCalendarDates = isEngineTour;

  const selected = useMemo(() => {
    if (!date) return undefined;
    return departures.find((d) => d.date === date);
  }, [departures, date]);

  const adultUnit = activeEngineQuote
    ? activeEngineQuote.adultUnitMinor / 100
    : pricedTour
      ? (selected?.priceAdult ?? pricedTour.priceAdult)
      : MOCK_ADULT_PRICE;
  const childUnit = activeEngineQuote
    ? activeEngineQuote.childUnitMinor / 100
    : pricedTour
      ? (selected?.priceChild ?? pricedTour.priceChild)
      : MOCK_CHILD_PRICE;
  const infantUnit = 0;
  const adultTotal = adultUnit * adults;
  const childTotal = childUnit * children;
  const infantTotal = infantUnit * infants;
  const extrasTotal = activeEngineQuote
    ? activeEngineQuote.extrasMinor / 100
    : extras
        .filter((extra) => selectedExtras.includes(extra.id))
        .reduce((sum, extra) => sum + extra.price, 0);
  const total = activeEngineQuote
    ? activeEngineQuote.totalMinor / 100
    : adultTotal + childTotal + infantTotal + extrasTotal;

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
    if (!pricedTour) return null;
    const chosenExtras = extras.filter((extra) => selectedExtras.includes(extra.id));
    return {
      id: `tour:${pricedTour.slug}:${date}`,
      category: "tour" as const,
      categoryLabel: "Tour",
      title: pricedTour.title,
      subtitle: pricedTour.location,
      slug: pricedTour.slug,
      href: `/tours/${pricedTour.slug}`,
      image: pricedTour.image,
      currency: pricedTour.currency,
      dateLabel: date,
      meta: [
        { icon: "schedule", label: "Duration", value: durationLabel(pricedTour) },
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
      unitNote: `${unitMoney(pricedTour.currency, adultUnit)} / adult`,
      details: {
        date,
        duration: durationLabel(pricedTour),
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
    if (isEngineTour) {
      if (!date) {
        setError("Please select a start date");
        return;
      }
      if (activeEngineAvailable === false || !activeEngineQuote) {
        setError("Please choose an available date with valid pricing.");
        return;
      }
      setError(null);
      setEngineConfirmed(null);
      setEngineIdempotencyKey(
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `tour-${cmsTourId}-${date}-${Date.now()}`,
      );
      setEngineCheckoutOpen(true);
      return;
    }
    if (!pricedTour) return;
    if (!validateDate()) return;
    const item = buildCartItem();
    if (!item) return;
    addItem(item);
    setMobileOpen(false);
    router.push("/cart");
  };

  const submitEngineBooking = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cmsTourId || !date || engineSubmitting) return;
    setError(null);
    setEngineSubmitting(true);
    try {
      const res = await createStorefrontTourBookingAction({
        tourId: cmsTourId,
        tourTitle: tour.title,
        tourSlug: tour.slug,
        serviceDate: date,
        adults,
        children,
        infants,
        selectedExtras: selectedExtras.map((extraId) => ({ extraId, quantity: 1 })),
        leadGuestName: engineLeadName,
        leadGuestEmail: engineLeadEmail,
        leadGuestPhone: engineLeadPhone,
        paymentMethod: enginePaymentMethod,
        idempotencyKey: engineIdempotencyKey,
      });
      if (!res.ok || !res.booking) {
        setError(res.error ?? "Unable to create booking.");
        return;
      }
      setEngineConfirmed({
        booking: res.booking,
        paymentMessage: res.paymentMessage ?? "Booking recorded.",
      });
      setEngineCheckoutOpen(false);
    } catch {
      setError("Unable to submit booking right now.");
    } finally {
      setEngineSubmitting(false);
    }
  };

  const addToCart = () => {
    if (!pricedTour) return;
    if (!validateDate()) return;
    const item = buildCartItem();
    if (!item) return;
    addItem(item);
    setCartAdded(true);
  };

  const renderPriceValue = (amount: number) => {
    if (pricedTour) {
      return unitMoney(pricedTour.currency, amount);
    }
    if (!canViewPrices) {
      return (
        <span className="inline-flex items-center gap-1">
          <span>{displayCurrency}</span>
          <SignInForPrices iconOnly nextPath={resolvedDetailPath} />
        </span>
      );
    }
    return (
      <span
        className={isMockPricing ? `px-1 ${mockOutlineClass}` : undefined}
        title={isMockPricing ? "Mock price — pricing engine not wired yet" : undefined}
      >
        {unitMoney(displayCurrency, amount)}
      </span>
    );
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
            <strong>
              {pricedTour
                ? formatMoney(pricedTour.currency, total)
                : !canViewPrices
                  ? `${displayCurrency} •••`
                  : `${displayCurrency} —`}
            </strong>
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
            <span>
              {pricedTour
                ? formatMoney(pricedTour.currency, total)
                : !canViewPrices
                  ? "Sign in for prices"
                  : `${displayCurrency} — (Not wired)`}{" "}
              · {partyLabel(adults, children)}
            </span>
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
            {priceBadgeText ? (
              <span className="td-best-value">
                <MaterialIcon name="local_fire_department" className="!text-[12px]" />
                {priceBadgeText}
              </span>
            ) : null}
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
                <span className="from">From</span> {renderPriceValue(adultUnit)}
              </div>
            </div>
            <div className="td-split-price">
              <span className="td-split-label">Child (2-17)</span>
              <div className="td-split-amount">
                <span className="from">From</span> {renderPriceValue(childUnit)}
              </div>
            </div>
          </div>
          {priceTooltip ? (
            <p className="mt-2 flex items-center gap-1 text-[11px] text-white/80">
              <MaterialIcon name="info" className="!text-[14px]" />
              <span>{priceTooltip}</span>
            </p>
          ) : null}
        </div>

        <div className="td-price-card-body">
          <div
            className={`td-field ${isMockPricing ? `p-1.5 ${mockOutlineClass}` : ""}`}
            title={isMockPricing ? "Mock availability — booking engine not wired yet" : undefined}
          >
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
              closedDates={closedDates}
              restrictToAvailableDates={restrictCalendarDates}
              onVisibleMonthChange={
                isEngineTour ? ensureEngineCalendarMonth : undefined
              }
              placeholder="Select date"
              hint={
                isEngineTour
                  ? "Closed and non-operating dates are disabled."
                  : undefined
              }
            />
            <p className="td-field-hint">
              {isEngineTour
                ? "Only dates when this tour operates can be chosen."
                : pricedTour
                  ? "Only available departure dates can be chosen."
                  : "Availability calendar is not wired yet."}
            </p>
          </div>

          <div className="td-pax-list">
            <div className="td-pax-card">
              <div className="td-pax-info">
                <div className="td-pax-name">
                  <MaterialIcon name="person" className="td-pax-icon !text-[16px]" />
                  Adults
                </div>
                <div className="td-pax-sub">
                  Age 18+ ·{" "}
                  <span
                    className={
                      canViewPrices && isMockPricing ? `px-1 ${mockOutlineClass}` : undefined
                    }
                    title={canViewPrices && isMockPricing ? "Mock price — not wired yet" : undefined}
                  >
                    {canViewPrices ? unitMoney(displayCurrency, adultUnit) : "Hidden"}
                  </span>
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
                  Age 2-17 ·{" "}
                  <span
                    className={
                      canViewPrices && isMockPricing ? `px-1 ${mockOutlineClass}` : undefined
                    }
                    title={canViewPrices && isMockPricing ? "Mock price — not wired yet" : undefined}
                  >
                    {canViewPrices ? unitMoney(displayCurrency, childUnit) : "Hidden"}
                  </span>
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
                        disabled={!pricedTour}
                        onChange={() => toggleExtra(extra.id)}
                      />
                      <span className="td-extra-copy">
                        <strong>{extra.label}</strong>
                        <small>{extra.hint}</small>
                      </span>
                      <span
                        className={`td-extra-price ${canViewPrices && isMockPricing ? `px-1 ${mockOutlineClass}` : ""}`}
                        title={canViewPrices && isMockPricing ? "Mock extra — not wired yet" : undefined}
                      >
                        {canViewPrices
                          ? `+${unitMoney(displayCurrency, extra.price)}`
                          : "Hidden"}
                      </span>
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
                {canViewPrices ? (
                  <>
                    <div className="td-breakdown-row">
                      <span>
                        Adults ({adults} × {formatMoney(displayCurrency, adultUnit)})
                      </span>
                      <strong className={isMockPricing ? `px-1 ${mockOutlineClass}` : undefined}>
                        {formatMoney(displayCurrency, adultTotal)}
                      </strong>
                    </div>
                    {children > 0 ? (
                      <div className="td-breakdown-row">
                        <span>
                          Children ({children} × {formatMoney(displayCurrency, childUnit)})
                        </span>
                        <strong className={isMockPricing ? `px-1 ${mockOutlineClass}` : undefined}>
                          {formatMoney(displayCurrency, childTotal)}
                        </strong>
                      </div>
                    ) : null}
                    {infants > 0 ? (
                      <div className="td-breakdown-row">
                        <span>Infants ({infants} × Free)</span>
                        <strong>{formatMoney(displayCurrency, 0)}</strong>
                      </div>
                    ) : null}
                    {extras
                      .filter((extra) => selectedExtras.includes(extra.id))
                      .map((extra) => (
                        <div key={extra.id} className="td-breakdown-row">
                          <span>{extra.label}</span>
                          <strong className={isMockPricing ? `px-1 ${mockOutlineClass}` : undefined}>
                            {formatMoney(displayCurrency, extra.price)}
                          </strong>
                        </div>
                      ))}
                    <div className="td-breakdown-row is-muted">
                      <span>Taxes &amp; Service Fees</span>
                      <em>Included</em>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">
                    Sign in with an approved B2B agent or staff account to view price breakdown.
                  </p>
                )}
              </div>
            ) : null}
          </div>

          <div className="td-total">
            <div>
              <span className="td-total-label">Total Amount</span>
              <span className="td-total-party">{partyLabel(adults, children, infants)}</span>
            </div>
            <div className="sum">
              {pricedTour ? (
                formatMoney(pricedTour.currency, total)
              ) : !canViewPrices ? (
                <span className="inline-flex items-center gap-1">
                  <span className="text-sm font-semibold text-slate-500">{displayCurrency}</span>
                  <SignInForPrices iconOnly nextPath={resolvedDetailPath} />
                </span>
              ) : (
                <span
                  className={isMockPricing ? `px-1 ${mockOutlineClass}` : undefined}
                  title={isMockPricing ? "Mock total — pricing engine not wired yet" : undefined}
                >
                  {formatMoney(displayCurrency, total)}
                </span>
              )}
            </div>
          </div>

          {error ? <p className="td-book-error">{error}</p> : null}
          {cartAdded ? (
            <div className="cta-cart-toast">
              <span>Added to cart</span>
              <Link href="/cart">View Cart</Link>
            </div>
          ) : null}

          {!canViewPrices ? (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <SignInForPrices compact nextPath={resolvedDetailPath} />
            </div>
          ) : (
            <>
              <div
                className={`td-actions ${isMockPricing ? `p-1 ${mockOutlineClass}` : ""}`}
                title={isMockPricing ? "Booking & cart actions are not wired yet" : undefined}
              >
                <button
                  type="button"
                  className="td-book disabled:cursor-not-allowed disabled:opacity-75"
                  disabled={
                    isEngineTour
                      ? engineLoading || !date || activeEngineAvailable === false || !activeEngineQuote
                      : !pricedTour
                  }
                  onClick={bookNow}
                  title={
                    !isEngineTour && !pricedTour
                      ? "Booking is not wired yet"
                      : isEngineTour && !date
                        ? "Select a travel date to calculate pricing and book"
                        : undefined
                  }
                >
                  <MaterialIcon name="event_available" className="!text-[18px]" />
                  <span>{engineLoading ? "Checking..." : "Book Now"}</span>
                </button>
                <button
                  type="button"
                  className="td-cart disabled:cursor-not-allowed disabled:opacity-75"
                  disabled={!pricedTour}
                  onClick={addToCart}
                  title={!pricedTour ? "Cart is not wired yet" : undefined}
                >
                  <MaterialIcon name="add_shopping_cart" className="!text-[18px]" />
                  <span>{cartAdded ? "Added" : "Add to Cart"}</span>
                </button>
              </div>

              {isEngineTour && engineCheckoutOpen ? (
                <form
                  onSubmit={submitEngineBooking}
                  className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <p className="font-semibold text-slate-900">Complete Tour Booking</p>
                  <label className="block">
                    <span className="text-slate-600">Lead Guest Full Name</span>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={160}
                      value={engineLeadName}
                      onChange={(e) => setEngineLeadName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-600">Lead Guest Email</span>
                    <input
                      type="email"
                      required
                      value={engineLeadEmail}
                      onChange={(e) => setEngineLeadEmail(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-600">Phone</span>
                    <input
                      type="tel"
                      maxLength={40}
                      value={engineLeadPhone}
                      onChange={(e) => setEngineLeadPhone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-600">Payment Method</span>
                    <select
                      value={enginePaymentMethod}
                      onChange={(e) =>
                        setEnginePaymentMethod(e.target.value as BookingPaymentMethod)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    >
                      <option value="bank_transfer">Bank Transfer (Staff Verification)</option>
                      <option value="bnpl">BNPL — Reserve Now, Pay Later</option>
                      <option value="gateway">Online Payment Gateway (Pending Verification)</option>
                    </select>
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={engineSubmitting}
                      className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {engineSubmitting ? "Creating Booking..." : "Confirm Booking Request"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEngineCheckoutOpen(false)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}

              {engineConfirmed ? (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-semibold">
                    Reference: {engineConfirmed.booking.bookingReference}
                  </p>
                  <p className="mt-1">
                    Booking Status: <strong>{engineConfirmed.booking.bookingStatus}</strong> ·
                    Payment Status: <strong>{engineConfirmed.booking.paymentStatus}</strong>
                  </p>
                  <p className="mt-1 text-emerald-800">{engineConfirmed.paymentMessage}</p>
                </div>
              ) : null}
            </>
          )}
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
