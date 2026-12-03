"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { CheckoutHero } from "@/components/checkout/CheckoutHero";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { InvoiceSkeleton } from "@/components/ui/PageSkeletons";
import { useIsClient } from "@/lib/use-is-client";
import { formatCartMoney, getCartItemLineTotal, loadUnifiedBooking } from "@/services/cart/checkout";
import type { UnifiedBookingRecord } from "@/types/cart";

const METHOD_LABELS: Record<string, string> = {
  card: "Credit / Debit Card",
  apple_pay: "Apple Pay / Wallet",
  bank_transfer: "Bank Transfer",
  pay_later: "Reserve Now, Pay Later",
};

export function UnifiedInvoiceView({ code }: { code: string }) {
  const isClient = useIsClient();
  const [record, setRecord] = useState<UnifiedBookingRecord | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadedCode, setLoadedCode] = useState<string | null>(null);
  if (isClient && loadedCode !== code) {
    setLoadedCode(code);
    setRecord(loadUnifiedBooking(code));
    setLoaded(true);
  }

  if (!loaded) {
    return <InvoiceSkeleton />;
  }

  if (!record) {
    return (
      <main className="cart-page">
        <div className="container">
          <div className="cart-card">
            <div className="empty-cart-box">
              <div className="empty-cart-icon">
                <MaterialIcon name="receipt_long" className="!text-[28px]" />
              </div>
              <h4>Invoice not found</h4>
              <p>We could not find booking reference {code} in this browser session.</p>
              <Link href="/tours" className="btn" style={{ marginTop: "0.5rem" }}>
                Browse Tours
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="cart-page">
      <CheckoutHero
        activeStep="invoice"
        title="Booking Invoice"
        subtitle={`Confirmation #${record.bookingCode} · ${record.items.length} booked ${record.items.length === 1 ? "item" : "items"}`}
        backHref="/"
        backLabel="Back to Home"
      />

      <div className="container cart-body-wrap" style={{ maxWidth: 960 }}>
        {/* Confirmation Banner */}
        <section
          className="cart-card"
          style={{
            background: "linear-gradient(135deg, #ecfdf5 0%, #eff6ff 100%)",
            borderColor: "#a7f3d0",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  background: "#10b981",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MaterialIcon name="check_circle" className="!text-[28px]" />
              </div>
              <div>
                <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800, color: "#065f46" }}>
                  Booking Confirmed
                </h1>
                <p style={{ margin: "0.2rem 0 0", fontSize: "0.875rem", color: "#374151" }}>
                  Reference: <strong>{record.bookingCode}</strong> · Payment:{" "}
                  <strong style={{ textTransform: "uppercase" }}>{record.paymentStatus}</strong>
                </p>
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button type="button" className="btn btn-outline" onClick={() => window.print()}>
                <MaterialIcon name="print" className="!text-[18px]" />
                Print Invoice
              </button>
              <Link href="/" className="btn">
                Back to Home
              </Link>
            </div>
          </div>
        </section>

        {/* Guest & Payment Info */}
        <section className="cart-card">
          <div className="ck-field-grid">
            <div>
              <h2 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem", fontWeight: 700 }}>Lead Guest</h2>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "#374151", lineHeight: 1.6 }}>
                <strong>
                  {record.leadGuest.title} {record.leadGuest.firstName} {record.leadGuest.lastName}
                </strong>
                <br />
                {record.leadGuest.email}
                <br />
                {record.leadGuest.countryCode} {record.leadGuest.phone}
                <br />
                Nationality: {record.leadGuest.nationality}
              </p>
            </div>
            <div>
              <h2 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem", fontWeight: 700 }}>Payment Summary</h2>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "#374151", lineHeight: 1.6 }}>
                Method: <strong>{METHOD_LABELS[record.paymentMethod] ?? record.paymentMethod}</strong>
                <br />
                Status: <strong style={{ textTransform: "capitalize" }}>{record.paymentStatus}</strong>
                <br />
                Booked on: {new Date(record.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
        </section>

        {/* Itemized Services */}
        <section className="cart-card">
          <div className="cart-card-head">
            <h2>
              <MaterialIcon name="receipt_long" className="!text-[20px] text-blue-600" />
              Booked Items ({record.items.length})
            </h2>
          </div>

          <div className="cart-list">
            {record.items.map((item) => (
              <div key={item.id} className="cart-item">
                <div className="cart-item-thumb">
                  <Image src={item.image} alt={item.title} fill sizes="148px" className="object-cover" />
                  <span className="cart-category-pill">{item.categoryLabel}</span>
                </div>
                <div className="cart-item-body">
                  <div className="cart-item-top">
                    <div>
                      <div className="cart-item-title">{item.title}</div>
                      <div className="cart-item-sub">{item.subtitle}</div>
                    </div>
                    <div className="cart-item-price">
                      <span className="unit-note">{item.unitNote}</span>
                      <span className="amount">{formatCartMoney(item.currency, getCartItemLineTotal(item))}</span>
                    </div>
                  </div>
                  <div className="cart-meta-strip">
                    <span className="cart-meta-item">
                      <MaterialIcon name="calendar_today" className="!text-[15px] text-blue-600" />
                      <strong>{item.dateLabel}</strong>
                    </span>
                    {item.meta.map((m, idx) => (
                      <span key={`${m.label}-${idx}`} className="cart-meta-item">
                        <MaterialIcon name={m.icon} className="!text-[15px] text-blue-600" />
                        {m.value ? `${m.label}: ${m.value}` : m.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: "1rem", paddingTop: "1rem", borderTop: "1px solid #e5e7eb", maxWidth: 360, marginLeft: "auto" }}>
            <div className="tb-line">
              <span>Subtotal</span>
              <span>{formatCartMoney(record.totals.currency, record.totals.subtotal)}</span>
            </div>
            {record.totals.discount > 0 && record.promoCode ? (
              <div className="tb-line discount">
                <span>Promo ({record.promoCode})</span>
                <span>− {formatCartMoney(record.totals.currency, record.totals.discount)}</span>
              </div>
            ) : null}
            <div className="tb-line">
              <span>VAT (5%)</span>
              <span>{formatCartMoney(record.totals.currency, record.totals.vat)}</span>
            </div>
            <div className="tb-line total">
              <span>Total</span>
              <span>{formatCartMoney(record.totals.currency, record.totals.total)}</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
