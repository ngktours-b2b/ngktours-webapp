"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { CheckoutHero } from "@/components/checkout/CheckoutHero";
import { CheckoutOrderSummary } from "@/components/checkout/CheckoutOrderSummary";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { CheckoutFunnelSkeleton } from "@/components/ui/PageSkeletons";
import { useIsClient } from "@/lib/use-is-client";
import { completeCheckoutPayment, formatCartMoney, loadCheckoutSession } from "@/services/cart/checkout";
import type { CheckoutPaymentMethod } from "@/types/cart";

const PAYMENT_OPTIONS: { id: CheckoutPaymentMethod; label: string; desc: string; icon: string }[] = [
  { id: "card", label: "Credit / Debit Card", desc: "Visa, Mastercard, Amex — instant confirmation", icon: "credit_card" },
  { id: "apple_pay", label: "Apple Pay / Wallet", desc: "Fast one-tap express checkout", icon: "account_balance_wallet" },
  { id: "bank_transfer", label: "Bank Transfer", desc: "Pay via wire transfer within 24 hours", icon: "account_balance" },
  { id: "pay_later", label: "Reserve Now, Pay Later", desc: "Lock availability and pay on arrival", icon: "schedule" },
];

export function CheckoutPaymentClient() {
  const router = useRouter();
  const { clearCart } = useCart();
  const isClient = useIsClient();

  const session = useMemo(
    () => (isClient ? loadCheckoutSession() : null),
    [isClient],
  );

  const defaultCardName = session?.leadGuest
    ? `${session.leadGuest.firstName} ${session.leadGuest.lastName}`.trim()
    : "";

  const [method, setMethod] = useState<CheckoutPaymentMethod>("card");
  const [cardNameInput, setCardNameInput] = useState<string | null>(null);
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [agreed, setAgreed] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cardName = cardNameInput ?? defaultCardName;

  const handlePay = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!agreed) {
      setError("Please accept the terms and conditions to complete your booking.");
      return;
    }
    if (method === "card" && (!cardNumber.trim() || !cardExpiry.trim() || !cardCvc.trim())) {
      setError("Please fill in your card number, expiry, and CVC.");
      return;
    }
    const record = completeCheckoutPayment(method);
    if (!record) {
      setError("Your checkout session expired. Please return to the cart.");
      return;
    }
    clearCart();
    router.push(`/invoice/${record.bookingCode}`);
  };

  if (!isClient) {
    return <CheckoutFunnelSkeleton step="payment" />;
  }

  if (!session || !session.leadGuest) {
    return (
      <main className="cart-page">
        <div className="container">
          <div className="cart-card">
            <div className="empty-cart-box">
              <div className="empty-cart-icon">
                <MaterialIcon name="person" className="!text-[28px]" />
              </div>
              <h4>Traveller information required</h4>
              <p>Please complete traveller details before proceeding to payment.</p>
              <Link href="/checkout/travellers" className="btn ck-cta-mt">
                Go to Traveller Information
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
        activeStep="payment"
        title="Payment"
        subtitle="Choose your payment method to confirm your booking and receive instant vouchers."
        backHref="/checkout/travellers"
        backLabel="Edit Traveller Info"
      />

      <div className="container cart-body-wrap">
        <form className="cart-grid" onSubmit={handlePay} noValidate>
          <div>
            {/* Lead guest recap */}
            <section className="cart-card">
              <div className="cart-card-head">
                <h2>
                  <MaterialIcon name="badge" className="!text-[20px] text-blue-600" />
                  Lead Guest
                </h2>
                <Link href="/checkout/travellers" className="cart-continue-link">
                  Edit
                </Link>
              </div>
              <p className="ck-recap-text">
                <strong>
                  {session.leadGuest.title} {session.leadGuest.firstName} {session.leadGuest.lastName}
                </strong>{" "}
                · {session.leadGuest.email} · {session.leadGuest.countryCode} {session.leadGuest.phone}
              </p>
            </section>

            {/* Payment Method */}
            <section className="cart-card">
              <div className="cart-card-head">
                <h2>
                  <MaterialIcon name="payments" className="!text-[20px] text-blue-600" />
                  Select Payment Method
                </h2>
              </div>

              <div className="ck-pay-methods">
                {PAYMENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`ck-pay-option${method === opt.id ? " is-active" : ""}`}
                    onClick={() => setMethod(opt.id)}
                  >
                    <MaterialIcon name={opt.icon} className="!text-[22px] text-blue-600" />
                    <div>
                      <strong>{opt.label}</strong>
                      <span>{opt.desc}</span>
                    </div>
                  </button>
                ))}
              </div>

              {method === "card" ? (
                <div className="ck-field-grid ck-card-grid">
                  <div className="ck-field is-full">
                    <label htmlFor="card-name">Cardholder Name</label>
                    <input
                      id="card-name"
                      value={cardName}
                      onChange={(e) => setCardNameInput(e.target.value)}
                      placeholder="Name on card"
                    />
                  </div>
                  <div className="ck-field is-full">
                    <label htmlFor="card-num">Card Number</label>
                    <input
                      id="card-num"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      placeholder="4242 •••• •••• 4242"
                    />
                  </div>
                  <div className="ck-field">
                    <label htmlFor="card-exp">Expiry (MM/YY)</label>
                    <input
                      id="card-exp"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      placeholder="12/28"
                    />
                  </div>
                  <div className="ck-field">
                    <label htmlFor="card-cvc">CVC</label>
                    <input
                      id="card-cvc"
                      value={cardCvc}
                      onChange={(e) => setCardCvc(e.target.value)}
                      placeholder="123"
                    />
                  </div>
                </div>
              ) : null}

              <label className="ck-terms-label">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="ck-terms-checkbox"
                />
                <span>I agree to the booking terms, cancellation policy, and privacy policy.</span>
              </label>

              {error ? (
                <p className="ck-field-err ck-field-err-spaced">
                  {error}
                </p>
              ) : null}

              <button type="submit" className="tb-submit ck-pay-submit">
                <MaterialIcon name="lock" className="!text-[18px]" />
                Confirm &amp; Pay {formatCartMoney(session.totals.currency, session.totals.total)}
              </button>
            </section>
          </div>

          <CheckoutOrderSummary session={session} />
        </form>
      </div>
    </main>
  );
}
