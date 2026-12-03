"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TourBookingSummary } from "@/components/tours/TourBookingSummary";
import { BRAND_LOGO, BRAND_NAME } from "@/lib/brand";
import { findTourBySlugOrId } from "@/lib/tours/catalog-query";
import { useToursBookingStore } from "@/lib/tours/booking-store";
import { applyPromoCode, calculateBookingPricing, partyLabel } from "@/lib/tours/pricing";
import { PAYMENT_METHODS, submitBooking } from "@/services/tours/booking";
import type {
  BookingSession,
  Passenger,
  PassengerTitle,
  PaymentMethodId,
  PrimaryGuest,
} from "@/types/tours";

const TITLES: PassengerTitle[] = ["Mr", "Mrs", "Ms", "Miss", "Dr"];

const COUNTRY_CODES = [
  { iso: "AE", name: "United Arab Emirates", code: "971" },
  { iso: "SA", name: "Saudi Arabia", code: "966" },
  { iso: "US", name: "United States", code: "1" },
  { iso: "GB", name: "United Kingdom", code: "44" },
  { iso: "TR", name: "Turkey", code: "90" },
  { iso: "EG", name: "Egypt", code: "20" },
  { iso: "IN", name: "India", code: "91" },
  { iso: "PK", name: "Pakistan", code: "92" },
];

const PAY_ICONS: Record<PaymentMethodId, string> = {
  stripe: "credit_card",
  pay_later: "event_available",
  paypal: "account_balance_wallet",
  bank_transfer: "account_balance",
  wallet: "wallet",
};

type Props = { session: BookingSession };

function emptyTraveler(type: "adult" | "child", index: number, isLead = false): Passenger {
  return {
    id: `${type}-${index}`,
    type,
    title: type === "child" ? "Miss" : "Mr",
    firstName: "",
    lastName: "",
    isLead,
  };
}

export function TourBookingForm({ session }: Props) {
  const router = useRouter();
  const { setLastBooking, setPrimaryGuest } = useToursBookingStore();
  const [pending, startTransition] = useTransition();
  const tour = findTourBySlugOrId(session.tourSlug);

  const [bookingType, setBookingType] = useState<"guest" | "login">("guest");
  const [guest, setGuest] = useState<PrimaryGuest>({
    title: "",
    firstName: "",
    lastName: "",
    email: "",
    countryCode: "AE",
    phone: "",
  });
  const [bookingForSomeoneElse, setBookingForSomeoneElse] = useState(false);
  const [specialRequests, setSpecialRequests] = useState("");
  const [payment, setPayment] = useState<PaymentMethodId>("pay_later");
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [travelersOpen, setTravelersOpen] = useState(true);

  const [promoCode, setPromoCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [activePromo, setActivePromo] = useState<string | undefined>();

  const [travelers, setTravelers] = useState<Passenger[]>(() => {
    const adults = Array.from({ length: session.adults }, (_, i) =>
      emptyTraveler("adult", i + 1, i === 0),
    );
    const children = Array.from({ length: session.children }, (_, i) =>
      emptyTraveler("child", i + 1),
    );
    return [...adults, ...children];
  });

  const pricing = useMemo(
    () =>
      calculateBookingPricing({
        currency: session.currency,
        adultUnit: session.priceAdult,
        childUnit: session.priceChild,
        adults: session.adults,
        children: session.children,
        promoCode: activePromo,
      }),
    [session, activePromo],
  );

  const durationLabel = tour
    ? `${tour.durationDays} Day${tour.durationDays === 1 ? "" : "s"}${
        tour.durationNights
          ? ` / ${tour.durationNights} Night${tour.durationNights === 1 ? "" : "s"}`
          : ""
      }`
    : "—";

  const syncLeadFromGuest = (nextGuest: PrimaryGuest, list: Passenger[]) => {
    if (bookingForSomeoneElse) return list;
    return list.map((t) =>
      t.isLead
        ? {
            ...t,
            title: (nextGuest.title || "Mr") as PassengerTitle,
            firstName: nextGuest.firstName,
            lastName: nextGuest.lastName,
          }
        : t,
    );
  };

  const updateGuest = (patch: Partial<PrimaryGuest>) => {
    setGuest((g) => {
      const next = { ...g, ...patch };
      setTravelers((list) => syncLeadFromGuest(next, list));
      return next;
    });
  };

  const updateTraveler = (id: string, patch: Partial<Passenger>) => {
    setTravelers((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const onApplyPromo = async () => {
    setPromoLoading(true);
    setPromoError(null);
    await new Promise((r) => setTimeout(r, 350));
    const result = applyPromoCode(pricing, promoCode);
    setPromoLoading(false);
    if (!result.ok) {
      setPromoError(result.error);
      return;
    }
    setActivePromo(result.pricing.promoCode);
    setPromoApplied(true);
  };

  const onClearPromo = () => {
    setActivePromo(undefined);
    setPromoApplied(false);
    setPromoCode("");
    setPromoError(null);
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (bookingType === "login") {
      next.login = "Account login is not available in this frontend-only build. Continue as guest.";
    }
    if (bookingType === "guest") {
      if (!guest.title) next.title = "Required";
      if (!guest.firstName.trim()) next.firstName = "Required";
      if (!guest.lastName.trim()) next.lastName = "Required";
      if (!guest.email.trim() || !guest.email.includes("@")) next.email = "Valid email required";
      if (!guest.phone.trim()) next.phone = "Required";
    }
    for (const t of travelers) {
      if (t.isLead && !bookingForSomeoneElse) continue;
      if (!t.firstName.trim() || !t.lastName.trim()) next[`traveler-${t.id}`] = "Name required";
    }
    if (!terms) next.terms = "Please accept the terms to continue";
    if (!payment) next.payment = "Select a payment method";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    startTransition(async () => {
      setPrimaryGuest(guest);
      const booking = await submitBooking({
        sessionId: session.id,
        primaryGuest: guest,
        travelers: syncLeadFromGuest(guest, travelers),
        specialRequests: specialRequests.trim() || undefined,
        paymentMethod: payment,
        promoCode: activePromo,
      });
      setLastBooking(booking);
      router.push(`/invoice/tours/${booking.code}`);
    });
  };

  return (
    <div className="tb-shell">
      <div className="tb-chrome">
        <Link href={`/tours/${session.tourSlug}`} className="tb-back">
          <MaterialIcon name="arrow_back" className="!text-[18px]" />
          Back
        </Link>
        <Image
          src={BRAND_LOGO}
          alt={BRAND_NAME}
          width={120}
          height={32}
          className="tb-logo"
          unoptimized
        />
      </div>

      <form className="tb-layout" onSubmit={onSubmit} noValidate>
        <div className="tb-main">
          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="person" />
                Guest Details
              </h3>
              <span className="text-xs text-gray-500">
                Booking as:{" "}
                <span className="font-semibold text-blue-600">
                  {bookingType === "guest" ? "Guest" : "Member"}
                </span>
              </span>
            </div>
            <div className="tb-card-body">
              <div className="tb-auth-well">
                <div className="tb-auth-grid">
                  <button
                    type="button"
                    className={`tb-auth-option${bookingType === "guest" ? " is-active" : ""}`}
                    onClick={() => setBookingType("guest")}
                  >
                    <h4>
                      <MaterialIcon name="person_outline" /> Guest Booking
                    </h4>
                    <p>You are booking as a guest. You can create an account after completing your booking.</p>
                  </button>
                  <button
                    type="button"
                    className={`tb-auth-option${bookingType === "login" ? " is-active" : ""}`}
                    onClick={() => setBookingType("login")}
                  >
                    <h4>
                      <MaterialIcon name="login" /> Login your Account
                    </h4>
                    <p>If you have an account, please log in to access your saved details.</p>
                  </button>
                </div>
              </div>

              {bookingType === "login" ? (
                <div className="tb-login-stub">
                  Login is simulated only. Switch to Guest Booking to continue this frontend funnel.
                  {errors.login ? <div className="field-error mt-1">{errors.login}</div> : null}
                </div>
              ) : (
                <>
                  <div className="tb-form-grid cols-3 mb-4">
                    <div className="form-control">
                      <label>Title</label>
                      <select
                        className="select"
                        value={guest.title}
                        onChange={(e) => updateGuest({ title: e.target.value as PassengerTitle | "" })}
                        required
                      >
                        <option value="" disabled>
                          Select
                        </option>
                        {TITLES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      {errors.title ? <div className="field-error">{errors.title}</div> : null}
                    </div>
                    <div className="form-control">
                      <label>First Name</label>
                      <input
                        className="input"
                        value={guest.firstName}
                        onChange={(e) => updateGuest({ firstName: e.target.value.replace(/[0-9]/g, "") })}
                        placeholder="Enter First Name"
                        required
                      />
                      {errors.firstName ? <div className="field-error">{errors.firstName}</div> : null}
                    </div>
                    <div className="form-control">
                      <label>Last Name</label>
                      <input
                        className="input"
                        value={guest.lastName}
                        onChange={(e) => updateGuest({ lastName: e.target.value.replace(/[0-9]/g, "") })}
                        placeholder="Enter Last Name"
                        required
                      />
                      {errors.lastName ? <div className="field-error">{errors.lastName}</div> : null}
                    </div>
                  </div>
                  <div className="tb-form-grid cols-3">
                    <div className="form-control">
                      <label>Email</label>
                      <input
                        type="email"
                        className="input"
                        value={guest.email}
                        onChange={(e) => updateGuest({ email: e.target.value })}
                        placeholder="Enter Email"
                        required
                      />
                      {errors.email ? <div className="field-error">{errors.email}</div> : null}
                    </div>
                    <div className="form-control">
                      <label>Country Code</label>
                      <select
                        className="select"
                        value={guest.countryCode}
                        onChange={(e) => updateGuest({ countryCode: e.target.value })}
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.iso} value={c.iso}>
                            {c.iso} (+{c.code}) — {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-control">
                      <label>Phone</label>
                      <input
                        type="tel"
                        className="input"
                        value={guest.phone}
                        onChange={(e) => updateGuest({ phone: e.target.value.replace(/[^\d]/g, "") })}
                        placeholder="Enter Phone Number"
                        maxLength={15}
                        required
                      />
                      {errors.phone ? <div className="field-error">{errors.phone}</div> : null}
                    </div>
                  </div>

                  <label className="flex items-start gap-2 mt-5 pt-3 border-t border-slate-200 cursor-pointer">
                    <div className="checkbox-item mt-0.5">
                      <div className="checkbox-container">
                        <input
                          type="checkbox"
                          id="booking_for_someone_else"
                          className="checkbox-input"
                          checked={bookingForSomeoneElse}
                          onChange={(e) => setBookingForSomeoneElse(e.target.checked)}
                        />
                        <div className="checkbox-custom">
                          <span className="material-symbols-outlined text-white text-xs checkbox-icon">check</span>
                        </div>
                      </div>
                    </div>
                    <span>
                      <span className="block text-sm font-medium">I’m booking for someone else!</span>
                      <span className="text-xs text-gray-600">
                        Fill in the traveler’s details below if you are booking on behalf of someone else.
                      </span>
                    </span>
                  </label>
                </>
              )}
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="group" /> Travelers Details
              </h3>
              <span className="text-sm text-slate-500">
                {session.adults + session.children} Travelers
              </span>
            </div>
            <div className="tb-card-body">
              <div className="traveler-shell">
                <div className="traveler-shell-head">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                    onClick={() => setTravelersOpen((v) => !v)}
                    aria-expanded={travelersOpen}
                  >
                    <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-primary/25 bg-blue-50 text-blue-700">
                      <MaterialIcon name="group" className="!text-[16px]" />
                    </span>
                    <span className="min-w-0">
                      <strong>Travelers</strong>
                      <span className="sub">{partyLabel(session.adults, session.children)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-400"
                    onClick={() => setTravelersOpen((v) => !v)}
                    aria-label={travelersOpen ? "Hide details" : "Show details"}
                  >
                    <MaterialIcon
                      name="expand_more"
                      className={`!text-[18px] transition-transform ${travelersOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                </div>
                {travelersOpen ? (
                  <div className="traveler-rows">
                    {travelers.map((t) => {
                      const label =
                        t.type === "adult"
                          ? `Adult ${travelers.filter((x) => x.type === "adult").indexOf(t) + 1}`
                          : `Child ${travelers.filter((x) => x.type === "child").indexOf(t) + 1}`;
                      const locked = Boolean(t.isLead && !bookingForSomeoneElse);
                      return (
                        <div key={t.id} className="traveler-row">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-extrabold text-gray-900">{label}</span>
                            {t.isLead ? <span className="lead-badge">Lead Traveler</span> : null}
                            {locked ? (
                              <span className="text-[11px] font-medium text-gray-400">
                                Synced with guest details
                              </span>
                            ) : null}
                          </div>
                          <div
                            className={`traveler-fields${t.type === "child" ? " child-only" : ""}`}
                          >
                            {t.type === "adult" ? (
                              <div className="form-control">
                                <label className="micro-label">Title *</label>
                                <select
                                  className="select"
                                  value={t.title}
                                  disabled={locked}
                                  onChange={(e) =>
                                    updateTraveler(t.id, { title: e.target.value as PassengerTitle })
                                  }
                                >
                                  {TITLES.map((title) => (
                                    <option key={title} value={title}>
                                      {title}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ) : null}
                            <div className="form-control">
                              <label className="micro-label">First Name *</label>
                              <input
                                className="input"
                                value={t.firstName}
                                disabled={locked}
                                onChange={(e) =>
                                  updateTraveler(t.id, {
                                    firstName: e.target.value.replace(/[0-9]/g, ""),
                                  })
                                }
                                required={!locked}
                              />
                            </div>
                            <div className="form-control">
                              <label className="micro-label">Last Name *</label>
                              <input
                                className="input"
                                value={t.lastName}
                                disabled={locked}
                                onChange={(e) =>
                                  updateTraveler(t.id, {
                                    lastName: e.target.value.replace(/[0-9]/g, ""),
                                  })
                                }
                                required={!locked}
                              />
                            </div>
                          </div>
                          {errors[`traveler-${t.id}`] ? (
                            <div className="field-error">{errors[`traveler-${t.id}`]}</div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="payments" /> Payment Methods
              </h3>
            </div>
            <div className="tb-card-body">
              <p className="text-xs text-slate-500 mb-3">
                Selection is simulated. No real payment is processed in this frontend build.
              </p>
              <div className="pay-grid">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    className={`pay-option${payment === method.id ? " is-active" : ""}`}
                    onClick={() => setPayment(method.id)}
                  >
                    <span className="pay-logo">
                      <MaterialIcon name={PAY_ICONS[method.id]} className="!text-[22px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong>{method.label}</strong>
                      <span className="desc">{method.description}</span>
                    </span>
                    <span className="pay-radio" aria-hidden />
                  </button>
                ))}
              </div>
              {errors.payment ? <div className="field-error mt-2">{errors.payment}</div> : null}
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="tune" /> Booking Options
              </h3>
            </div>
            <div className="tb-card-body">
              <div className="form-control">
                <label className="micro-label">Special requests</label>
                <textarea
                  rows={3}
                  className="input"
                  placeholder="Optional notes for the supplier (frontend only)"
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                />
              </div>

              <label className="tb-terms">
                <div className="checkbox-item">
                  <div className="checkbox-container">
                    <input
                      type="checkbox"
                      className="checkbox-input"
                      checked={terms}
                      onChange={(e) => setTerms(e.target.checked)}
                    />
                    <div className="checkbox-custom">
                      <span className="material-symbols-outlined text-white text-xs checkbox-icon">check</span>
                    </div>
                  </div>
                </div>
                <span>
                  I accept the{" "}
                  <a href="/help" className="text-blue-600 underline">
                    booking terms
                  </a>{" "}
                  and cancellation policy.
                </span>
              </label>
              {errors.terms ? <div className="field-error">{errors.terms}</div> : null}

              <button type="submit" className="btn tb-submit" disabled={pending || bookingType === "login"}>
                <MaterialIcon name="lock" className="!text-[18px]" />
                {pending ? "Processing......" : "Confirm Booking"}
              </button>
              {!terms ? (
                <div className="tb-hint">
                  <MaterialIcon name="info" className="!text-[16px]" />
                  Accept the terms to continue
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <TourBookingSummary
          session={session}
          pricing={pricing}
          durationLabel={durationLabel}
          promoCode={promoCode}
          promoError={promoError}
          promoApplied={promoApplied}
          promoLoading={promoLoading}
          onPromoCodeChange={setPromoCode}
          onApplyPromo={onApplyPromo}
          onClearPromo={onClearPromo}
        />
      </form>
    </div>
  );
}
