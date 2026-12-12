"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CheckoutHero } from "@/components/checkout/CheckoutHero";
import { CheckoutOrderSummary } from "@/components/checkout/CheckoutOrderSummary";
import { BookingHoldTimer } from "@/components/tours/BookingHoldTimer";
import { CountryCodeSelect } from "@/components/ui/CountryCodeSelect";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { CheckoutFunnelSkeleton } from "@/components/ui/PageSkeletons";
import { useGlobalCountries } from "@/lib/global-items/countries/global-countries-context";
import { normalizeCountryValueForSave } from "@/lib/global-items/countries/helpers";
import { useIsClient } from "@/lib/use-is-client";
import { loadCheckoutSession, updateCheckoutTravellers } from "@/services/cart/checkout";
import type { CartCheckoutSession, CheckoutLeadGuest, CheckoutTraveler } from "@/types/cart";

const ADULT_TITLES = ["Mr", "Ms", "Mrs", "Dr"];
const CHILD_TITLES = ["Master", "Miss"];
const DEFAULT_NATIONALITY_CODE = "AE";

const DEFAULT_LEAD: CheckoutLeadGuest = {
  title: "",
  firstName: "",
  lastName: "",
  email: "",
  countryCode: "+971",
  phone: "",
  nationality: DEFAULT_NATIONALITY_CODE,
};

function buildInitialTravelers(session: CartCheckoutSession): CheckoutTraveler[] {
  if (session.travelers?.length) return session.travelers;
  const maxAdults = Math.max(1, ...session.items.map((i) => i.adults || 1));
  const maxChildren = Math.max(0, ...session.items.map((i) => i.children || 0));
  const list: CheckoutTraveler[] = [];
  for (let i = 0; i < maxAdults; i++) {
    list.push({
      id: `adult-${i + 1}`,
      type: "adult",
      title: "Mr",
      firstName: "",
      lastName: "",
      nationality: DEFAULT_NATIONALITY_CODE,
    });
  }
  for (let i = 0; i < maxChildren; i++) {
    list.push({
      id: `child-${i + 1}`,
      type: "child",
      title: "Master",
      firstName: "",
      lastName: "",
      nationality: DEFAULT_NATIONALITY_CODE,
    });
  }
  return list;
}

export function CheckoutTravellersClient() {
  const router = useRouter();
  const isClient = useIsClient();
  const globalCountries = useGlobalCountries();
  const [session, setSession] = useState<CartCheckoutSession | null>(null);
  const [loaded, setLoaded] = useState(false);

  const [bookingType, setBookingType] = useState<"guest" | "login">("guest");
  const [guest, setGuest] = useState<CheckoutLeadGuest>(DEFAULT_LEAD);
  const [bookingForSomeoneElse, setBookingForSomeoneElse] = useState(true);
  const [travelers, setTravelers] = useState<CheckoutTraveler[]>([]);
  const [otherTravelersOpen, setOtherTravelersOpen] = useState(false);
  const [specialRequest, setSpecialRequest] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (isClient && !loaded) {
    const s = loadCheckoutSession();
    setSession(s);
    if (s) {
      if (s.leadGuest) setGuest(s.leadGuest);
      setTravelers(buildInitialTravelers(s));
      setSpecialRequest(s.specialRequest ?? "");
    }
    setLoaded(true);
  }

  const syncLeadFromGuest = (nextGuest: CheckoutLeadGuest, list: CheckoutTraveler[]) => {
    if (bookingForSomeoneElse) return list;
    return list.map((t, idx) =>
      idx === 0
        ? {
            ...t,
            title: nextGuest.title || "Mr",
            firstName: nextGuest.firstName,
            lastName: nextGuest.lastName,
            nationality: nextGuest.nationality || t.nationality,
          }
        : t,
    );
  };

  const updateGuest = (patch: Partial<CheckoutLeadGuest>) => {
    setGuest((prev) => {
      const next = { ...prev, ...patch };
      setTravelers((list) => syncLeadFromGuest(next, list));
      return next;
    });
  };

  const updateTraveler = (id: string, patch: Partial<CheckoutTraveler>) => {
    setTravelers((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};

    if (bookingType === "login") {
      nextErr.login = "Switch to Guest Booking to continue this checkout.";
    }
    if (!guest.title) nextErr.title = "Select title";
    if (!guest.firstName.trim()) nextErr.firstName = "First name is required";
    if (!guest.lastName.trim()) nextErr.lastName = "Last name is required";
    if (!guest.email.trim() || !guest.email.includes("@")) nextErr.email = "Valid email is required";
    if (!guest.phone.trim()) nextErr.phone = "Phone number is required";

    const normalizedGuest: CheckoutLeadGuest = {
      ...guest,
      nationality: normalizeCountryValueForSave(
        guest.nationality || DEFAULT_NATIONALITY_CODE,
        globalCountries,
      ),
    };

    const finalTravelers = travelers.map((t, idx) => {
      const synced =
        idx === 0 && !bookingForSomeoneElse
          ? {
              ...t,
              title: normalizedGuest.title || "Mr",
              firstName: normalizedGuest.firstName,
              lastName: normalizedGuest.lastName,
              nationality: normalizedGuest.nationality || t.nationality,
            }
          : t;
      return {
        ...synced,
        nationality: normalizeCountryValueForSave(
          synced.nationality || DEFAULT_NATIONALITY_CODE,
          globalCountries,
        ),
      };
    });

    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    updateCheckoutTravellers({
      leadGuest: normalizedGuest,
      travelers: finalTravelers,
      specialRequest,
    });
    router.push("/checkout/payment");
  };

  if (!loaded) {
    return <CheckoutFunnelSkeleton step="travellers" />;
  }

  if (!session || session.items.length === 0) {
    return (
      <div className="tours-booking">
        <div className="tb-shell py-16 text-center text-slate-600">
          <p className="mb-4">No active checkout session found.</p>
          <Link href="/cart" className="btn">
            Return to Cart
          </Link>
        </div>
      </div>
    );
  }

  const adultsCount = travelers.filter((t) => t.type === "adult").length;
  const childrenCount = travelers.filter((t) => t.type === "child").length;
  const partyText = `${adultsCount} Adult${adultsCount === 1 ? "" : "s"}${
    childrenCount > 0 ? `, ${childrenCount} Child${childrenCount === 1 ? "" : "ren"}` : ""
  }`;

  return (
    <div className="tours-booking" style={{ paddingTop: 0 }}>
      <CheckoutHero
        activeStep="travellers"
        title="Traveller Information"
        subtitle={`Enter guest and passenger details for your ${session.items.length} selected ${session.items.length === 1 ? "experience" : "experiences"}.`}
        backHref="/cart"
        backLabel="Back to Cart"
      />
      <div className="tb-shell">
        <form className="tb-layout" onSubmit={handleSubmit} noValidate>
          <div className="tb-main">
            {/* Guest Details Card (matches Tours-Booking.html) */}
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
                      onClick={() => {
                        setBookingType("guest");
                        setErrors((prev) => ({ ...prev, login: "" }));
                      }}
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
                    Login is simulated only. Switch to Guest Booking to continue this checkout.
                    {errors.login ? <div className="field-error mt-1">{errors.login}</div> : null}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-4 mb-4">
                      <div className="form-control">
                        <label htmlFor="tb-title">Title</label>
                        <select
                          id="tb-title"
                          className="select"
                          value={guest.title}
                          onChange={(e) => {
                            updateGuest({ title: e.target.value });
                            setErrors((prev) => ({ ...prev, title: "" }));
                          }}
                          required
                        >
                          <option value="" disabled>
                            Select
                          </option>
                          {ADULT_TITLES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        {errors.title ? <div className="field-error">{errors.title}</div> : null}
                      </div>

                      <div className="form-control">
                        <label htmlFor="tb-first">First Name</label>
                        <input
                          id="tb-first"
                          className="input"
                          value={guest.firstName}
                          onChange={(e) => {
                            updateGuest({ firstName: e.target.value.replace(/[0-9]/g, "") });
                            setErrors((prev) => ({ ...prev, firstName: "" }));
                          }}
                          placeholder="Enter First Name"
                          required
                        />
                        {errors.firstName ? <div className="field-error">{errors.firstName}</div> : null}
                      </div>

                      <div className="form-control">
                        <label htmlFor="tb-last">Last Name</label>
                        <input
                          id="tb-last"
                          className="input"
                          value={guest.lastName}
                          onChange={(e) => {
                            updateGuest({ lastName: e.target.value.replace(/[0-9]/g, "") });
                            setErrors((prev) => ({ ...prev, lastName: "" }));
                          }}
                          placeholder="Enter Last Name"
                          required
                        />
                        {errors.lastName ? <div className="field-error">{errors.lastName}</div> : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-4">
                      <div className="form-control">
                        <label>Nationality</label>
                        <CountrySelect
                          value={guest.nationality || DEFAULT_NATIONALITY_CODE}
                          onChange={(val) => updateGuest({ nationality: val })}
                          placeholder="Select nationality"
                          searchPlaceholder="Search nationality or code..."
                        />
                      </div>

                      <div className="form-control">
                        <label htmlFor="tb-email">Email</label>
                        <input
                          id="tb-email"
                          type="email"
                          className="input"
                          value={guest.email}
                          onChange={(e) => {
                            updateGuest({ email: e.target.value });
                            setErrors((prev) => ({ ...prev, email: "" }));
                          }}
                          placeholder="Enter Email"
                          required
                        />
                        {errors.email ? <div className="field-error">{errors.email}</div> : null}
                      </div>

                      <div className="form-control">
                        <label htmlFor="tb-phone">Contact Number</label>
                        <div className="flex h-[42px] items-stretch rounded-[10px] border border-slate-200 bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100">
                          <CountryCodeSelect
                            compact
                            value={guest.countryCode}
                            onChange={(opt) => updateGuest({ countryCode: opt.code })}
                          />
                          <input
                            id="tb-phone"
                            type="tel"
                            className="min-w-0 flex-1 rounded-r-[10px] bg-transparent px-3 text-sm text-slate-900 outline-none"
                            value={guest.phone}
                            onChange={(e) => {
                              updateGuest({ phone: e.target.value.replace(/[^\d]/g, "") });
                              setErrors((prev) => ({ ...prev, phone: "" }));
                            }}
                            placeholder="50 123 4567"
                            maxLength={15}
                            required
                          />
                        </div>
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
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setBookingForSomeoneElse(checked);
                              if (!checked) {
                                setTravelers((list) =>
                                  list.map((t, idx) =>
                                    idx === 0
                                      ? {
                                          ...t,
                                          title: guest.title || "Mr",
                                          firstName: guest.firstName,
                                          lastName: guest.lastName,
                                          nationality: guest.nationality || t.nationality,
                                        }
                                      : t,
                                  ),
                                );
                                setOtherTravelersOpen(true);
                              } else {
                                setOtherTravelersOpen(false);
                              }
                            }}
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

            {/* Travelers Details Card (Lead Traveler focused + smart accordion for other guests) */}
            <div className="tb-card">
              <div className="tb-card-header">
                <h3>
                  <MaterialIcon name="group" /> Travelers Details
                </h3>
                <span className="text-sm text-slate-500">
                  {travelers.length} Travelers · {partyText}
                </span>
              </div>

              <div className="tb-card-body space-y-4">
                {/* Focused Lead Traveler */}
                {travelers[0] ? (() => {
                  const lead = travelers[0];
                  const locked = !bookingForSomeoneElse;
                  return (
                    <div
                      className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 ring-1 ring-blue-100"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <span className="text-[13.5px] font-extrabold text-gray-900">Adult 1</span>
                        <span className="lead-badge">Lead Traveler</span>
                        {locked ? (
                          <span className="text-[11px] font-medium text-blue-600">
                            Synced with guest details
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-blue-700">
                            Primary traveller details
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="form-control">
                          <label className="micro-label">Title *</label>
                          <select
                            className="select"
                            value={lead.title}
                            disabled={locked}
                            onChange={(e) => updateTraveler(lead.id, { title: e.target.value })}
                          >
                            {ADULT_TITLES.map((title) => (
                              <option key={title} value={title}>
                                {title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="form-control">
                          <label className="micro-label">First Name *</label>
                          <input
                            className="input"
                            value={lead.firstName}
                            disabled={locked}
                            placeholder="Enter First Name"
                            onChange={(e) =>
                              updateTraveler(lead.id, { firstName: e.target.value.replace(/[0-9]/g, "") })
                            }
                          />
                        </div>
                        <div className="form-control">
                          <label className="micro-label">Last Name *</label>
                          <input
                            className="input"
                            value={lead.lastName}
                            disabled={locked}
                            placeholder="Enter Last Name"
                            onChange={(e) =>
                              updateTraveler(lead.id, { lastName: e.target.value.replace(/[0-9]/g, "") })
                            }
                          />
                        </div>
                        <div className="form-control">
                          <label className="micro-label">Nationality *</label>
                          <CountrySelect
                            value={lead.nationality || DEFAULT_NATIONALITY_CODE}
                            disabled={locked}
                            onChange={(val) => updateTraveler(lead.id, { nationality: val })}
                            placeholder="Select nationality"
                            searchPlaceholder="Search nationality or code..."
                          />
                        </div>
                      </div>
                    </div>
                  );
                })() : null}

                {/* Smart Accordion for Other Guests */}
                {travelers.length > 1 ? (
                  <div className="traveler-shell">
                    <div className="traveler-shell-head">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                        onClick={() => setOtherTravelersOpen((v) => !v)}
                        aria-expanded={otherTravelersOpen}
                      >
                        <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-primary/25 bg-blue-50 text-blue-700">
                          <MaterialIcon name="group" className="!text-[16px]" />
                        </span>
                        <span className="min-w-0">
                          <strong>Other Guest Details ({travelers.length - 1})</strong>
                          <span className="sub">
                            {otherTravelersOpen ? "Click to collapse" : "Click to expand additional travellers"}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-400"
                        onClick={() => setOtherTravelersOpen((v) => !v)}
                        aria-label={otherTravelersOpen ? "Hide other guests" : "Show other guests"}
                      >
                        <MaterialIcon
                          name="expand_more"
                          className={`!text-[18px] transition-transform duration-300 ${otherTravelersOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateRows: otherTravelersOpen ? "1fr" : "0fr",
                        transition: "grid-template-rows 280ms ease",
                      }}
                    >
                      <div style={{ overflow: otherTravelersOpen ? "visible" : "hidden" }}>
                        <div className="traveler-rows">
                          {travelers.slice(1).map((t) => {
                            const label =
                              t.type === "adult"
                                ? `Adult ${travelers.filter((x) => x.type === "adult").indexOf(t) + 1}`
                                : `Child ${travelers.filter((x) => x.type === "child").indexOf(t) + 1}`;
                            return (
                              <div key={t.id} className="traveler-row">
                                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                                  <span className="text-[13px] font-extrabold text-gray-900">{label}</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                  <div className="form-control">
                                    <label className="micro-label">Title *</label>
                                    <select
                                      className="select"
                                      value={t.title}
                                      onChange={(e) => updateTraveler(t.id, { title: e.target.value })}
                                    >
                                      {(t.type === "child" ? CHILD_TITLES : ADULT_TITLES).map((title) => (
                                        <option key={title} value={title}>
                                          {title}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="form-control">
                                    <label className="micro-label">First Name *</label>
                                    <input
                                      className="input"
                                      value={t.firstName}
                                      placeholder="Enter First Name"
                                      onChange={(e) =>
                                        updateTraveler(t.id, { firstName: e.target.value.replace(/[0-9]/g, "") })
                                      }
                                    />
                                  </div>
                                  <div className="form-control">
                                    <label className="micro-label">Last Name *</label>
                                    <input
                                      className="input"
                                      value={t.lastName}
                                      placeholder="Enter Last Name"
                                      onChange={(e) =>
                                        updateTraveler(t.id, { lastName: e.target.value.replace(/[0-9]/g, "") })
                                      }
                                    />
                                  </div>
                                  <div className="form-control">
                                    <label className="micro-label">Nationality *</label>
                                    <CountrySelect
                                      value={t.nationality || DEFAULT_NATIONALITY_CODE}
                                      onChange={(val) => updateTraveler(t.id, { nationality: val })}
                                      placeholder="Select nationality"
                                      searchPlaceholder="Search nationality or code..."
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Special Requests + Continue to Payment */}
            <div className="tb-card">
              <div className="tb-card-header">
                <h3>
                  <MaterialIcon name="edit_note" /> Special Requests
                </h3>
                <span className="text-xs text-gray-500">Optional</span>
              </div>
              <div className="tb-card-body">
                <div className="form-control">
                  <textarea
                    className="textarea"
                    rows={3}
                    value={specialRequest}
                    onChange={(e) => setSpecialRequest(e.target.value)}
                    placeholder="Any dietary requirements, pickup instructions, flight number, or special requests..."
                  />
                </div>

                <button type="submit" className="btn w-full mt-5">
                  Continue to Payment
                  <MaterialIcon name="arrow_forward" className="!text-[18px]" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Sidebar (matches Tours-Booking.html .tb-aside) */}
          <aside className="tb-aside">
            <BookingHoldTimer expiresAt={new Date(session.expiresAt).getTime()} />
            <CheckoutOrderSummary session={session} variant="booking" submitLabel="Continue to Payment" />
          </aside>
        </form>
      </div>
    </div>
  );
}
