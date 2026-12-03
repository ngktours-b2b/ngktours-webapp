"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { HotelBookingSummary } from "@/components/hotels/HotelBookingSummary";
import { BRAND_LOGO, BRAND_NAME } from "@/lib/brand";
import { useHotelsBookingStore } from "@/lib/hotels/booking-store";
import { hotelInvoiceHref } from "@/lib/hotels/paths";
import { applyHotelPromo, calculateHotelPricing } from "@/lib/hotels/pricing";
import { PAYMENT_METHODS, submitHotelBooking } from "@/services/hotels/booking";
import type {
  HotelBookingSession,
  PassengerTitle,
  PaymentMethodId,
  PrimaryGuest,
  RoomGuest,
} from "@/types/hotels";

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

type Props = { session: HotelBookingSession };

export function HotelBookingForm({ session }: Props) {
  const router = useRouter();
  const { setLastBooking, setPrimaryGuest } = useHotelsBookingStore();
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

  const [roomGuests, setRoomGuests] = useState<RoomGuest[]>(() =>
    session.selectedRooms.flatMap((room, roomIndex) =>
      Array.from({ length: room.quantity }, (_, qi) => ({
        id: `room-${roomIndex}-${qi}`,
        roomIndex,
        title: "Mr" as PassengerTitle,
        firstName: "",
        lastName: "",
        isLead: roomIndex === 0 && qi === 0,
      })),
    ),
  );

  const pricing = useMemo(
    () =>
      calculateHotelPricing({
        currency: session.currency,
        nights: session.nights,
        selectedRooms: session.selectedRooms,
        promoCode: activePromo,
      }),
    [session, activePromo],
  );

  const syncLead = (nextGuest: PrimaryGuest, list: RoomGuest[]) => {
    if (bookingForSomeoneElse) return list;
    return list.map((g) =>
      g.isLead
        ? {
            ...g,
            title: (nextGuest.title || "Mr") as PassengerTitle,
            firstName: nextGuest.firstName,
            lastName: nextGuest.lastName,
          }
        : g,
    );
  };

  const updateGuest = (patch: Partial<PrimaryGuest>) => {
    setGuest((g) => {
      const next = { ...g, ...patch };
      setRoomGuests((list) => syncLead(next, list));
      return next;
    });
  };

  const onApplyPromo = async () => {
    setPromoLoading(true);
    setPromoError(null);
    await new Promise((r) => setTimeout(r, 350));
    const result = applyHotelPromo(pricing, session.selectedRooms, promoCode);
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
      next.login = "Account login is not available in this frontend-only build. Continue as guest.";
    }
    if (bookingType === "guest") {
      if (!guest.title) next.title = "Required";
      if (!guest.firstName.trim()) next.firstName = "Required";
      if (!guest.lastName.trim()) next.lastName = "Required";
      if (!guest.email.trim() || !guest.email.includes("@")) next.email = "Valid email required";
      if (!guest.phone.trim()) next.phone = "Required";
    }
    for (const g of roomGuests) {
      if (g.isLead && !bookingForSomeoneElse) continue;
      if (!g.firstName.trim() || !g.lastName.trim()) next[`guest-${g.id}`] = "Name required";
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
      const booking = await submitHotelBooking({
        sessionId: session.id,
        primaryGuest: guest,
        roomGuests: syncLead(guest, roomGuests),
        specialRequests: specialRequests.trim() || undefined,
        paymentMethod: payment,
        promoCode: activePromo,
      });
      setLastBooking(booking);
      router.push(hotelInvoiceHref(booking.code));
    });
  };

  return (
    <div className="tb-shell">
      <div className="tb-chrome">
        <Link href={`/NGK-hotels/${session.hotelSlug}`} className="tb-back">
          <MaterialIcon name="arrow_back" className="!text-[18px]" />
          Back
        </Link>
        <Image src={BRAND_LOGO} alt={BRAND_NAME} width={120} height={32} className="tb-logo" unoptimized />
      </div>

      <form className="tb-layout" onSubmit={onSubmit} noValidate>
        <div className="tb-main">
          <h1 className="text-[17px] sm:text-[18px] font-semibold tracking-[-0.01em] text-gray-900 mb-4">
            Hotel Booking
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
                    <p>Book as a guest — create an account later if you like.</p>
                  </button>
                  <button
                    type="button"
                    className={`tb-auth-option${bookingType === "login" ? " is-active" : ""}`}
                    onClick={() => setBookingType("login")}
                  >
                    <h4>
                      <MaterialIcon name="login" /> Login your Account
                    </h4>
                    <p>Login is simulated only in this frontend build.</p>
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
                <MaterialIcon name="bed" /> Room Guests
              </h3>
            </div>
            <div className="tb-card-body space-y-4">
              {roomGuests.map((g, idx) => (
                <div key={g.id} className="rounded-[14px] border border-gray-200 p-4">
                  <p className="font-bold text-sm mb-3">
                    Room {(session.selectedRooms[g.roomIndex]?.roomName ?? `Room ${g.roomIndex + 1}`)}
                    {g.isLead ? " · Lead guest" : ""}
                  </p>
                  <div className="tb-form-grid cols-3">
                    <div className="form-control">
                      <label>Title</label>
                      <select
                        className="select"
                        value={g.title}
                        disabled={g.isLead && !bookingForSomeoneElse}
                        onChange={(e) =>
                          setRoomGuests((list) =>
                            list.map((x) =>
                              x.id === g.id ? { ...x, title: e.target.value as PassengerTitle } : x,
                            ),
                          )
                        }
                      >
                        {TITLES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-control">
                      <label>First Name</label>
                      <input
                        className="input"
                        value={g.firstName}
                        disabled={g.isLead && !bookingForSomeoneElse}
                        onChange={(e) =>
                          setRoomGuests((list) =>
                            list.map((x) =>
                              x.id === g.id ? { ...x, firstName: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="form-control">
                      <label>Last Name</label>
                      <input
                        className="input"
                        value={g.lastName}
                        disabled={g.isLead && !bookingForSomeoneElse}
                        onChange={(e) =>
                          setRoomGuests((list) =>
                            list.map((x) =>
                              x.id === g.id ? { ...x, lastName: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      {errors[`guest-${g.id}`] ? (
                        <div className="field-error">{errors[`guest-${g.id}`]}</div>
                      ) : null}
                    </div>
                  </div>
                  {idx === 0 ? null : null}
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
                    name="payment"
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
                placeholder="Any Special Requests or Notes..."
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
              />
              <label className="flex items-start gap-2 text-sm mt-4">
                <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                <span>I accept the terms and cancellation policy for this hotel booking.</span>
              </label>
              {errors.terms ? <div className="field-error">{errors.terms}</div> : null}
              <button type="submit" className="btn w-full mt-4" disabled={pending}>
                {pending ? "Confirming…" : "Complete Booking"}
              </button>
            </div>
          </div>
        </div>

        <HotelBookingSummary
          session={session}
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
