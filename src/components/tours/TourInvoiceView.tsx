"use client";

import Image from "next/image";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { findTourBySlugOrId } from "@/lib/tours/catalog-query";
import { formatLongDate } from "@/lib/tours/search-url";
import { formatMoney, partyLabel } from "@/lib/tours/pricing";
import type { Booking } from "@/types/tours";

function formatBookingDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TourInvoiceView({ booking }: { booking: Booking }) {
  const tour = findTourBySlugOrId(booking.tourSlug);
  const duration = tour
    ? `${tour.durationDays} Day${tour.durationDays === 1 ? "" : "s"}${
        tour.durationNights
          ? ` / ${tour.durationNights} Night${tour.durationNights === 1 ? "" : "s"}`
          : ""
      }`
    : "—";

  const onDownload = () => window.print();
  const onResend = () => {
    window.alert(
      `Invoice ${booking.code} would be emailed to ${booking.primaryGuest.email} (frontend simulation only).`,
    );
  };

  return (
    <div className="ti-shell">
      <nav className="ti-crumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <Link href="/tours">Tours</Link>
        <span>/</span>
        <span>Invoice #{booking.code}</span>
      </nav>

      <div className="ti-grid">
        <div className="ti-main">
          <section className="ti-card">
            <div className="ti-card-pad">
              <div className="ti-top">
                <div className="ti-top-left">
                  <span className="ti-icon">
                    <MaterialIcon name="receipt_long" className="!text-[24px]" />
                  </span>
                  <div>
                    <h1>Invoice #{booking.code}</h1>
                    <span className="ti-pending">
                      <MaterialIcon name="schedule" className="!text-[14px]" />
                      Pending
                    </span>
                    <div className="meta">
                      Booking Date: <strong>{formatBookingDate(booking.bookingDate)}</strong>
                      <span className="mx-1">·</span>
                      Booking Type: <strong>Tours</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="ti-contact">
                <span>
                  <MaterialIcon name="person" className="!text-[16px] text-primary" />
                  {booking.primaryGuest.title} {booking.primaryGuest.firstName}{" "}
                  {booking.primaryGuest.lastName}
                </span>
                <span>
                  <MaterialIcon name="mail" className="!text-[16px] text-primary" />
                  {booking.primaryGuest.email}
                </span>
                <span>
                  <MaterialIcon name="call" className="!text-[16px] text-primary" />
                  +{booking.primaryGuest.countryCode} {booking.primaryGuest.phone}
                </span>
              </div>

              <div className="ti-deadline">
                <span className="badge">
                  <MaterialIcon name="timer" className="!text-[14px]" />
                  Booking expires soon · mock hold
                </span>
              </div>
            </div>
          </section>

          <section className="ti-card">
            <div className="ti-card-pad">
              <div className="ti-tour">
                <Image
                  src={booking.tourImage}
                  alt=""
                  width={56}
                  height={56}
                  className="object-cover rounded-[12px]"
                />
                <div>
                  <h2>{booking.tourTitle}</h2>
                  <p>
                    {booking.location} · Tours
                  </p>
                </div>
              </div>

              <div className="ti-facts">
                <div className="ti-fact">
                  <MaterialIcon name="event" className="!text-[18px] text-primary" />
                  <div>
                    <strong>Tour date</strong>
                    <span>{formatLongDate(booking.date)}</span>
                  </div>
                </div>
                <div className="ti-fact">
                  <MaterialIcon name="schedule" className="!text-[18px] text-primary" />
                  <div>
                    <strong>Duration</strong>
                    <span>{duration}</span>
                  </div>
                </div>
                <div className="ti-fact">
                  <MaterialIcon name="group" className="!text-[18px] text-primary" />
                  <div>
                    <strong>Travelers</strong>
                    <span>{partyLabel(booking.pricing.adults, booking.pricing.children)}</span>
                  </div>
                </div>
                <div className="ti-fact">
                  <MaterialIcon name="location_on" className="!text-[18px] text-primary" />
                  <div>
                    <strong>Meeting point</strong>
                    <span>{booking.location}</span>
                  </div>
                </div>
              </div>

              <div className="ti-pricing">
                <div className="ti-pricing-head">
                  <span className="inline-flex items-center gap-1.5">
                    <MaterialIcon name="payments" className="!text-[18px]" />
                    Pricing Details
                  </span>
                  <span className="text-xs font-semibold text-slate-500">Subtotal</span>
                </div>
                <div className="ti-pricing-body">
                  <div className="ti-price-cell">
                    <div className="lbl">Adult Price × {booking.pricing.adults}</div>
                    <div className="val">
                      {formatMoney(
                        booking.pricing.currency,
                        booking.pricing.adultUnit * booking.pricing.adults,
                      )}
                    </div>
                  </div>
                  <div className="ti-price-cell">
                    <div className="lbl">Child Price × {booking.pricing.children}</div>
                    <div className="val">
                      {formatMoney(
                        booking.pricing.currency,
                        booking.pricing.childUnit * booking.pricing.children,
                      )}
                    </div>
                  </div>
                  <div className="ti-price-cell">
                    <div className="lbl">Tour Price</div>
                    <div className="val">
                      {formatMoney(booking.pricing.currency, booking.pricing.total)}
                    </div>
                  </div>
                </div>
              </div>

              {tour?.cancellationPolicy ? (
                <div className="ti-cancel">{tour.cancellationPolicy}</div>
              ) : null}
            </div>
          </section>

          <section className="ti-card">
            <div className="ti-card-pad">
              <h3 className="ti-travelers-head">
                <MaterialIcon name="group" />
                Travelers
              </h3>

              <div className="ti-primary">
                <div className="name">
                  {booking.primaryGuest.title} {booking.primaryGuest.firstName}{" "}
                  {booking.primaryGuest.lastName}
                  <span className="lead-chip">Primary Guest</span>
                </div>
                <div className="grid">
                  <span>{booking.primaryGuest.email}</span>
                  <span>
                    +{booking.primaryGuest.countryCode} {booking.primaryGuest.phone}
                  </span>
                </div>
              </div>

              <div className="ti-traveler-grid">
                {booking.travelers.map((t, i) => {
                  const role =
                    t.type === "adult"
                      ? `Adult ${booking.travelers.filter((x) => x.type === "adult").indexOf(t) + 1}`
                      : `Child ${booking.travelers.filter((x) => x.type === "child").indexOf(t) + 1}`;
                  return (
                    <div key={t.id} className="ti-traveler">
                      <span className="ti-num">{i + 1}</span>
                      <div>
                        <div className="name">
                          {t.title} {t.firstName} {t.lastName}
                          {t.isLead ? <span className="lead-chip">Lead Traveler</span> : null}
                        </div>
                        <div className="role">{role}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <aside>
          <div className="ti-side-card">
            <div className="ti-side-head">
              <MaterialIcon name="receipt" className="!text-[20px] text-gray-600" />
              Payments Summary
            </div>
            <div className="ti-side-body">
              <div className="ti-status-row unpaid">
                <span className="left">
                  <MaterialIcon name="schedule" className="!text-[16px] text-yellow-600" />
                  Payment Status:
                </span>
                <span className="right">{booking.paymentStatus}</span>
              </div>
              <div className="ti-status-row pending">
                <span className="left">
                  <MaterialIcon name="pending" className="!text-[16px]" />
                  Booking Status:
                </span>
                <span className="right">Pending</span>
              </div>

              <div className="ti-side-lines">
                <div className="row">
                  <span>Subtotal</span>
                  <span>{formatMoney(booking.pricing.currency, booking.pricing.subtotal)}</span>
                </div>
                {booking.pricing.discountAmount > 0 ? (
                  <div className="row" style={{ color: "#059669" }}>
                    <span>Promo</span>
                    <span>
                      -{formatMoney(booking.pricing.currency, booking.pricing.discountAmount)}
                    </span>
                  </div>
                ) : null}
                <div className="row total">
                  <span>Total</span>
                  <span>{formatMoney(booking.pricing.currency, booking.pricing.total)}</span>
                </div>
              </div>

              <div className="ti-actions">
                <button type="button" className="btn light w-full" onClick={onDownload}>
                  <MaterialIcon name="download" />
                  Download Invoice
                </button>
                <button type="button" className="btn light w-full" onClick={onResend}>
                  <MaterialIcon name="email" />
                  Resend Invoice to Email
                </button>
                <button
                  type="button"
                  className="btn light w-full"
                  onClick={() =>
                    window.alert("Cancellation request is simulated in this frontend build.")
                  }
                >
                  <MaterialIcon name="cancel" />
                  Request Cancellation
                </button>
                <Link href="/" className="btn light w-full">
                  <MaterialIcon name="home" />
                  Back to Homepage
                </Link>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <p className="ti-note">
        This is a frontend mock invoice. No supplier reservation or payment has been completed.
      </p>
    </div>
  );
}
