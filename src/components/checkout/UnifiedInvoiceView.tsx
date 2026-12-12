"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { CheckoutHero } from "@/components/checkout/CheckoutHero";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { InvoiceSkeleton } from "@/components/ui/PageSkeletons";
import { useGlobalCountries } from "@/lib/global-items/countries/global-countries-context";
import {
  getCountryByCode,
  resolveCountryCode,
  resolveCountryDisplayLabel,
} from "@/lib/global-items/countries/helpers";
import { useIsClient } from "@/lib/use-is-client";
import { formatCartMoney, getCartItemLineTotal, loadUnifiedBooking } from "@/services/cart/checkout";

const METHOD_LABELS: Record<string, string> = {
  card: "Credit / Debit Card",
  apple_pay: "Apple Pay / Wallet",
  bank_transfer: "Bank Transfer",
  pay_later: "Reserve Now, Pay Later",
};

export function UnifiedInvoiceView({ code }: { code: string }) {
  const isClient = useIsClient();
  const globalCountries = useGlobalCountries();
  const record = useMemo(
    () => (isClient ? loadUnifiedBooking(code) : null),
    [isClient, code],
  );
  const nationalityCountry = useMemo(() => {
    const resolved = resolveCountryCode(record?.leadGuest.nationality, globalCountries);
    return resolved ? getCountryByCode(globalCountries, resolved) : null;
  }, [record?.leadGuest.nationality, globalCountries]);
  const nationalityLabel = useMemo(
    () => resolveCountryDisplayLabel(record?.leadGuest.nationality, globalCountries),
    [record?.leadGuest.nationality, globalCountries],
  );

  if (!isClient) {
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
              <Link href="/tours" className="btn ck-cta-mt">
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

      <div className="container cart-body-wrap ck-invoice-wrap">
        {/* Confirmation Banner */}
        <section className="cart-card ck-confirm-banner">
          <div className="ck-confirm-row">
            <div className="ck-confirm-main">
              <div className="ck-confirm-icon">
                <MaterialIcon name="check_circle" className="!text-[28px]" />
              </div>
              <div>
                <h1 className="ck-confirm-title">Booking Confirmed</h1>
                <p className="ck-confirm-sub">
                  Reference: <strong>{record.bookingCode}</strong> · Payment:{" "}
                  <strong className="ck-status-upper">{record.paymentStatus}</strong>
                </p>
              </div>
            </div>

            <div className="ck-confirm-actions">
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
              <h2 className="ck-info-heading">Lead Guest</h2>
              <p className="ck-info-body">
                <strong>
                  {record.leadGuest.title} {record.leadGuest.firstName} {record.leadGuest.lastName}
                </strong>
                <br />
                {record.leadGuest.email}
                <br />
                {record.leadGuest.countryCode} {record.leadGuest.phone}
                <br />
                <span className="inline-flex items-center gap-1.5">
                  <span>Nationality:</span>
                  {nationalityCountry ? (
                    <CountryFlag
                      codeAlpha2={nationalityCountry.codeAlpha2}
                      flagAsset={nationalityCountry.flagAsset}
                      size="sm"
                    />
                  ) : null}
                  <span>{nationalityLabel || "—"}</span>
                </span>
              </p>
            </div>
            <div>
              <h2 className="ck-info-heading">Payment Summary</h2>
              <p className="ck-info-body">
                Method: <strong>{METHOD_LABELS[record.paymentMethod] ?? record.paymentMethod}</strong>
                <br />
                Status: <strong className="ck-status-cap">{record.paymentStatus}</strong>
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

          <div className="ck-invoice-totals">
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
