"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TransferBookingSummary } from "@/components/transfers/TransferBookingSummary";
import { TRANSFER_EXTRAS } from "@/data/mock/transfers";
import { BRAND_LOGO, BRAND_NAME } from "@/lib/brand";
import { useTransfersBookingStore } from "@/lib/transfers/booking-store";
import { transferInvoiceHref } from "@/lib/transfers/paths";
import { applyTransferPromo, calculateTransferPricing } from "@/lib/transfers/pricing";
import { PAYMENT_METHODS, submitTransferBooking } from "@/services/transfers/booking";
import type {
  PassengerTitle,
  PaymentMethodId,
  PrimaryGuest,
  TransferBookingSession,
  TransferDetails,
  TransferExtraId,
  TransferPassenger,
} from "@/types/transfers";

const TITLES: PassengerTitle[] = ["Mr", "Mrs", "Ms", "Miss", "Dr"];

const COUNTRY_CODES = [
  { iso: "AE", name: "United Arab Emirates", code: "971" },
  { iso: "SA", name: "Saudi Arabia", code: "966" },
  { iso: "US", name: "United States", code: "1" },
  { iso: "GB", name: "United Kingdom", code: "44" },
  { iso: "IN", name: "India", code: "91" },
];

const PAY_ICONS: Record<PaymentMethodId, string> = {
  stripe: "credit_card",
  pay_later: "event_available",
  paypal: "account_balance_wallet",
  bank_transfer: "account_balance",
  wallet: "wallet",
};

type Props = { session: TransferBookingSession };

export function TransferBookingForm({ session }: Props) {
  const router = useRouter();
  const { setLastBooking, setPrimaryGuest } = useTransfersBookingStore();
  const [pending, startTransition] = useTransition();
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
  const [promoCode, setPromoCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [activePromo, setActivePromo] = useState<string | undefined>();

  const [details, setDetails] = useState<TransferDetails>({
    airline: "",
    flightNumber: "",
    pickupTime: session.time,
    passengers: session.passengers,
    pickupAddress: "",
    dropoffAddress: "",
    bags: 2,
    extras: session.selectedExtras,
  });

  const [travelers, setTravelers] = useState<TransferPassenger[]>(() =>
    Array.from({ length: Math.max(1, session.passengers) }, (_, i) => ({
      id: `pax-${i}`,
      title: "Mr",
      firstName: "",
      lastName: "",
      isLead: i === 0,
    })),
  );

  const [syncedPassengers, setSyncedPassengers] = useState(details.passengers);
  if (details.passengers !== syncedPassengers) {
    setSyncedPassengers(details.passengers);
    setTravelers((list) => {
      const count = Math.max(1, details.passengers);
      if (list.length === count) return list;
      if (list.length > count) return list.slice(0, count);
      return [
        ...list,
        ...Array.from({ length: count - list.length }, (_, i) => ({
          id: `pax-${list.length + i}`,
          title: "Mr" as PassengerTitle,
          firstName: "",
          lastName: "",
          isLead: false,
        })),
      ];
    });
  }

  const pricing = useMemo(
    () =>
      calculateTransferPricing({
        currency: session.currency,
        transferPrice: session.price,
        selectedExtras: details.extras,
        promoCode: activePromo,
      }),
    [session, details.extras, activePromo],
  );

  const syncLead = (nextGuest: PrimaryGuest, list: TransferPassenger[]) => {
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
      setTravelers((list) => syncLead(next, list));
      return next;
    });
  };

  const toggleExtra = (id: TransferExtraId) => {
    setDetails((d) => ({
      ...d,
      extras: d.extras.includes(id) ? d.extras.filter((x) => x !== id) : [...d.extras, id],
    }));
  };

  const onApplyPromo = async () => {
    setPromoLoading(true);
    setPromoError(null);
    await new Promise((r) => setTimeout(r, 350));
    const result = applyTransferPromo(pricing, details.extras, promoCode);
    setPromoLoading(false);
    if (!result.ok) {
      setPromoError(result.error);
      return;
    }
    setActivePromo(result.pricing.promoCode);
    setPromoApplied(true);
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (bookingType === "login") {
      next.login = "Continue as guest in this frontend build.";
    }
    if (bookingType === "guest") {
      if (!guest.title) next.title = "Required";
      if (!guest.firstName.trim()) next.firstName = "Required";
      if (!guest.lastName.trim()) next.lastName = "Required";
      if (!guest.email.trim() || !guest.email.includes("@")) next.email = "Valid email required";
      if (!guest.phone.trim()) next.phone = "Required";
    }
    if (!details.airline.trim() || details.airline.length !== 2) next.airline = "2-letter airline code";
    if (!details.flightNumber.trim()) next.flightNumber = "Required";
    for (const t of travelers) {
      if (t.isLead && !bookingForSomeoneElse) continue;
      if (!t.firstName.trim() || !t.lastName.trim()) next[`traveler-${t.id}`] = "Name required";
    }
    if (!terms) next.terms = "Please accept the terms to continue";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    startTransition(async () => {
      setPrimaryGuest(guest);
      const booking = await submitTransferBooking({
        sessionId: session.id,
        primaryGuest: guest,
        travelers: syncLead(guest, travelers),
        transferDetails: details,
        specialRequests: specialRequests.trim() || undefined,
        paymentMethod: payment,
        promoCode: activePromo,
      });
      setLastBooking(booking);
      router.push(transferInvoiceHref(booking.code));
    });
  };

  const summarySession = useMemo(
    () => ({ ...session, selectedExtras: details.extras }),
    [session, details.extras],
  );

  return (
    <div className="tb-shell">
      <div className="tb-chrome">
        <Link href={`/transfers/${session.vehicleSlug}`} className="tb-back">
          <MaterialIcon name="arrow_back" className="!text-[18px]" />
          Back
        </Link>
        <Image src={BRAND_LOGO} alt={BRAND_NAME} width={120} height={32} className="tb-logo" unoptimized />
      </div>

      <form className="tb-layout" onSubmit={onSubmit} noValidate>
        <div className="tb-main">
          <h1 className="text-[17px] sm:text-[18px] font-semibold tracking-[-0.01em] text-gray-900 mb-4">
            Your transfer
          </h1>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="person" /> Guest Details
              </h3>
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
                    <p>Continue without an account.</p>
                  </button>
                  <button
                    type="button"
                    className={`tb-auth-option${bookingType === "login" ? " is-active" : ""}`}
                    onClick={() => setBookingType("login")}
                  >
                    <h4>
                      <MaterialIcon name="login" /> Login your Account
                    </h4>
                    <p>Login is simulated only.</p>
                  </button>
                </div>
              </div>

              {bookingType === "login" ? (
                <div className="tb-login-stub">
                  Switch to Guest Booking to continue.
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
                      />
                      {errors.firstName ? <div className="field-error">{errors.firstName}</div> : null}
                    </div>
                    <div className="form-control">
                      <label>Last Name</label>
                      <input
                        className="input"
                        value={guest.lastName}
                        onChange={(e) => updateGuest({ lastName: e.target.value.replace(/[0-9]/g, "") })}
                      />
                      {errors.lastName ? <div className="field-error">{errors.lastName}</div> : null}
                    </div>
                  </div>
                  <div className="tb-form-grid cols-3 mb-4">
                    <div className="form-control">
                      <label>Email</label>
                      <input
                        type="email"
                        className="input"
                        value={guest.email}
                        onChange={(e) => updateGuest({ email: e.target.value })}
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
                            {c.name} (+{c.code})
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
                        onChange={(e) => updateGuest({ phone: e.target.value.replace(/\D/g, "") })}
                      />
                      {errors.phone ? <div className="field-error">{errors.phone}</div> : null}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={bookingForSomeoneElse}
                      onChange={(e) => setBookingForSomeoneElse(e.target.checked)}
                    />
                    Booking for someone else
                  </label>
                </>
              )}
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="flight" /> Transfer Details
              </h3>
            </div>
            <div className="tb-card-body">
              <div className="tb-form-grid cols-3 mb-4">
                <div className="form-control">
                  <label>Airline (IATA) *</label>
                  <input
                    className="input uppercase"
                    maxLength={2}
                    placeholder="e.g. EK"
                    value={details.airline}
                    onChange={(e) =>
                      setDetails((d) => ({
                        ...d,
                        airline: e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
                      }))
                    }
                  />
                  {errors.airline ? <div className="field-error">{errors.airline}</div> : null}
                </div>
                <div className="form-control">
                  <label>Flight Number *</label>
                  <input
                    className="input uppercase"
                    placeholder="e.g. EK4053"
                    value={details.flightNumber}
                    onChange={(e) =>
                      setDetails((d) => ({
                        ...d,
                        flightNumber: e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
                      }))
                    }
                  />
                  {errors.flightNumber ? <div className="field-error">{errors.flightNumber}</div> : null}
                </div>
                <div className="form-control">
                  <label>Pickup Time</label>
                  <input
                    className="input"
                    value={details.pickupTime}
                    onChange={(e) => setDetails((d) => ({ ...d, pickupTime: e.target.value }))}
                  />
                </div>
              </div>
              <div className="tb-form-grid cols-3 mb-4">
                <div className="form-control">
                  <label>Number of passengers *</label>
                  <select
                    className="select"
                    value={details.passengers}
                    onChange={(e) => setDetails((d) => ({ ...d, passengers: Number(e.target.value) }))}
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-control">
                  <label>Bags</label>
                  <select
                    className="select"
                    value={details.bags}
                    onChange={(e) => setDetails((d) => ({ ...d, bags: Number(e.target.value) }))}
                  >
                    {Array.from({ length: 10 }, (_, i) => i).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="tb-form-grid cols-2 mb-4">
                <div className="form-control">
                  <label>Pick-up address (Optional)</label>
                  <input
                    className="input"
                    placeholder="Hotel Name, terminal, Address..."
                    value={details.pickupAddress}
                    onChange={(e) => setDetails((d) => ({ ...d, pickupAddress: e.target.value }))}
                  />
                </div>
                <div className="form-control">
                  <label>Drop-off address (Optional)</label>
                  <input
                    className="input"
                    placeholder="Hotel Name, Address..."
                    value={details.dropoffAddress}
                    onChange={(e) => setDetails((d) => ({ ...d, dropoffAddress: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-2">
                {TRANSFER_EXTRAS.map((extra) => (
                  <label key={extra.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={details.extras.includes(extra.id)}
                      onChange={() => toggleExtra(extra.id)}
                    />
                    {extra.label} (+{session.currency} {extra.price.toFixed(2)})
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="groups" /> Passengers
              </h3>
            </div>
            <div className="tb-card-body space-y-4">
              {travelers.map((t) => (
                <div key={t.id} className="rounded-[14px] border border-gray-200 p-4">
                  <p className="font-bold text-sm mb-3">{t.isLead ? "Lead passenger" : "Passenger"}</p>
                  <div className="tb-form-grid cols-3">
                    <div className="form-control">
                      <label>Title</label>
                      <select
                        className="select"
                        value={t.title}
                        disabled={t.isLead && !bookingForSomeoneElse}
                        onChange={(e) =>
                          setTravelers((list) =>
                            list.map((x) =>
                              x.id === t.id ? { ...x, title: e.target.value as PassengerTitle } : x,
                            ),
                          )
                        }
                      >
                        {TITLES.map((title) => (
                          <option key={title} value={title}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-control">
                      <label>First Name</label>
                      <input
                        className="input"
                        value={t.firstName}
                        disabled={t.isLead && !bookingForSomeoneElse}
                        onChange={(e) =>
                          setTravelers((list) =>
                            list.map((x) => (x.id === t.id ? { ...x, firstName: e.target.value } : x)),
                          )
                        }
                      />
                    </div>
                    <div className="form-control">
                      <label>Last Name</label>
                      <input
                        className="input"
                        value={t.lastName}
                        disabled={t.isLead && !bookingForSomeoneElse}
                        onChange={(e) =>
                          setTravelers((list) =>
                            list.map((x) => (x.id === t.id ? { ...x, lastName: e.target.value } : x)),
                          )
                        }
                      />
                      {errors[`traveler-${t.id}`] ? (
                        <div className="field-error">{errors[`traveler-${t.id}`]}</div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-header">
              <h3>
                <MaterialIcon name="payments" /> Payment Method
              </h3>
            </div>
            <div className="tb-card-body space-y-2">
              {PAYMENT_METHODS.map((m) => (
                <label
                  key={m.id}
                  className={`relative flex items-center gap-3 rounded-[14px] border-[1.5px] p-3 cursor-pointer ${
                    payment === m.id
                      ? "border-primary bg-primary-50/40"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    checked={payment === m.id}
                    onChange={() => setPayment(m.id)}
                  />
                  <MaterialIcon name={PAY_ICONS[m.id]} className="!text-[22px] text-primary" />
                  <div>
                    <div className="font-semibold text-sm">{m.label}</div>
                    <div className="text-xs text-slate-500">{m.description}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="tb-card">
            <div className="tb-card-body">
              <label className="block mb-[6px] text-[10px] font-bold uppercase tracking-[0.06em] text-gray-400">
                Special Requests (Optional)
              </label>
              <textarea
                className="textarea"
                rows={3}
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
              />
              <label className="flex items-start gap-2 text-sm mt-4">
                <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                <span>I accept the terms for this transfer booking.</span>
              </label>
              {errors.terms ? <div className="field-error">{errors.terms}</div> : null}
              <button type="submit" className="btn w-full mt-4" disabled={pending}>
                {pending ? "Confirming…" : "Complete Booking"}
              </button>
            </div>
          </div>
        </div>

        <TransferBookingSummary
          session={summarySession}
          pricing={pricing}
          promoCode={promoCode}
          promoError={promoError}
          promoApplied={promoApplied}
          promoLoading={promoLoading}
          onPromoCodeChange={setPromoCode}
          onApplyPromo={onApplyPromo}
          onClearPromo={() => {
            setActivePromo(undefined);
            setPromoApplied(false);
            setPromoCode("");
            setPromoError(null);
          }}
        />
      </form>
    </div>
  );
}
