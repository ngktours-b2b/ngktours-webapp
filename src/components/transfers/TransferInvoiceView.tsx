"use client";

import Image from "next/image";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TRANSFER_EXTRAS } from "@/data/mock/transfers";
import { formatLongDate } from "@/lib/transfers/search-url";
import { formatMoney } from "@/lib/transfers/pricing";
import type { TransferBooking } from "@/types/transfers";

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

const DIAL_BY_ISO: Record<string, string> = {
  AE: "971",
  SA: "966",
  US: "1",
  GB: "44",
  IN: "91",
};

function formatGuestPhone(countryCode: string, phone: string): string {
  const dial = DIAL_BY_ISO[countryCode] ?? countryCode.replace(/^\+/, "");
  return `+${dial} ${phone}`.trim();
}

export function TransferInvoiceView({ booking }: { booking: TransferBooking }) {
  const onDownload = () => window.print();

  return (
    <div className="ti-shell">
      <nav className="ti-crumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <Link href="/transfers">Transfers</Link>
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
                      {booking.paymentStatus}
                    </span>
                    <div className="meta">
                      Booking Date: <strong>{formatBookingDate(booking.bookingDate)}</strong>
                      <span className="mx-1">·</span>
                      Booking Type: <strong>Transfers</strong>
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
                  {formatGuestPhone(booking.primaryGuest.countryCode, booking.primaryGuest.phone)}
                </span>
              </div>
            </div>
          </section>

          <section className="ti-card">
            <div className="ti-card-pad">
              <div className="flex gap-4 items-start">
                <Image
                  src={booking.vehicleImage}
                  alt=""
                  width={88}
                  height={88}
                  className="rounded-xl object-cover"
                />
                <div>
                  <h2 className="font-semibold text-lg">{booking.vehicleTitle}</h2>
                  <p className="text-sm text-slate-600">{booking.location}</p>
                  <p className="text-sm mt-2">
                    {booking.pickup} → {booking.dropoff}
                  </p>
                  <p className="text-sm">
                    {formatLongDate(booking.date)} · {booking.time}
                  </p>
                  <p className="text-sm mt-1">
                    Flight {booking.transferDetails.airline}
                    {booking.transferDetails.flightNumber} ·{" "}
                    {booking.transferDetails.passengers} passengers ·{" "}
                    {booking.transferDetails.bags} bags
                  </p>
                  {booking.transferDetails.extras.length ? (
                    <p className="text-sm text-slate-600 mt-1">
                      Extras:{" "}
                      {booking.transferDetails.extras
                        .map((id) => TRANSFER_EXTRAS.find((e) => e.id === id)?.label ?? id)
                        .join(", ")}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        </div>

        <aside className="ti-aside">
          <section className="ti-card">
            <div className="ti-card-pad space-y-2">
              <h3 className="font-semibold mb-2">Payment summary</h3>
              <div className="flex justify-between text-sm">
                <span>Transfer</span>
                <span>{formatMoney(booking.pricing.currency, booking.pricing.transferPrice)}</span>
              </div>
              {booking.pricing.extrasTotal > 0 ? (
                <div className="flex justify-between text-sm">
                  <span>Extras</span>
                  <span>{formatMoney(booking.pricing.currency, booking.pricing.extrasTotal)}</span>
                </div>
              ) : null}
              {booking.pricing.discountAmount > 0 ? (
                <div className="flex justify-between text-sm text-green-600">
                  <span>Promo</span>
                  <span>-{formatMoney(booking.pricing.currency, booking.pricing.discountAmount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between font-bold text-base pt-2 border-t">
                <span>Total</span>
                <span>{formatMoney(booking.pricing.currency, booking.pricing.total)}</span>
              </div>
              <button type="button" className="btn w-full mt-3" onClick={onDownload}>
                Download / Print
              </button>
              <Link href="/transfers" className="btn btn-secondary w-full mt-2 text-center block">
                Back to Transfers
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
