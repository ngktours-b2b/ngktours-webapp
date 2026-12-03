"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { CheckoutHero } from "@/components/checkout/CheckoutHero";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { CheckoutFunnelSkeleton } from "@/components/ui/PageSkeletons";
import { createCheckoutSession, formatCartMoney, getCartItemLineTotal } from "@/services/cart/checkout";
import type { CartItem, CartItemCategory } from "@/types/cart";

const HOLD_SECONDS = 15 * 60;

const CATEGORY_META: Record<CartItemCategory, { label: string; icon: string; href: string }> = {
  tour: { label: "Tours", icon: "tour", href: "/tours" },
  package: { label: "Packages", icon: "luggage", href: "/packages" },
  hotel: { label: "Hotels", icon: "apartment", href: "/NGK-hotels" },
  transfer: { label: "Transfers", icon: "airport_shuttle", href: "/transfers" },
  cruise: { label: "Cruises", icon: "directions_boat", href: "/tours" },
};

const CATEGORY_ORDER: CartItemCategory[] = ["tour", "package", "hotel", "transfer", "cruise"];

function groupCartByCategory(items: CartItem[]): { category: CartItemCategory; items: CartItem[] }[] {
  const map = new Map<CartItemCategory, CartItem[]>();
  for (const item of items) {
    const list = map.get(item.category) ?? [];
    list.push(item);
    map.set(item.category, list);
  }
  return CATEGORY_ORDER.filter((cat) => map.has(cat)).map((cat) => ({
    category: cat,
    items: map.get(cat)!,
  }));
}

export function CartPageClient() {
  const router = useRouter();
  const { items, promoCode, totals, hydrated, removeItem, updateItemGuests, clearCart, applyPromo, removePromo } =
    useCart();

  const [promoInput, setPromoInput] = useState("");
  const [promoMsg, setPromoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(HOLD_SECONDS);
  const [openAside, setOpenAside] = useState<"summary" | "breakdown" | null>("summary");

  const [syncedPromo, setSyncedPromo] = useState(promoCode);
  if (promoCode !== syncedPromo) {
    setSyncedPromo(promoCode);
    if (promoCode) setPromoInput(promoCode);
  }

  useEffect(() => {
    if (items.length === 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [items.length]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");
  const timerPct = Math.max(0, Math.min(100, (secondsLeft / HOLD_SECONDS) * 100));

  const handlePromoSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = applyPromo(promoInput);
    setPromoMsg({ ok: res.valid, text: res.message });
  };

  const handleProceed = () => {
    if (items.length === 0) return;
    createCheckoutSession(items, promoCode);
    router.push("/checkout/travellers");
  };

  if (!hydrated) {
    return <CheckoutFunnelSkeleton step="cart" />;
  }

  return (
    <main className="cart-page">
      <CheckoutHero
        activeStep="cart"
        title="Shopping Cart"
        subtitle={
          items.length === 0
            ? "Your travel cart is currently empty"
            : `${items.length} ${items.length === 1 ? "experience" : "experiences"} ready for checkout`
        }
        backHref="/tours"
        backLabel="Continue exploring"
      />

      <div className="container cart-body-wrap">
        <div className="cart-grid">
          {/* LEFT COLUMN */}
          <div>
            <div className="cart-card">
              <div className="cart-card-head">
                <h2>
                  <MaterialIcon name="shopping_bag" className="!text-[20px] text-blue-600" />
                  Selected Items ({items.length})
                </h2>
                {items.length > 0 ? (
                  <button type="button" className="clear-cart-btn" onClick={clearCart}>
                    <MaterialIcon name="delete_sweep" className="!text-[18px]" />
                    Clear cart
                  </button>
                ) : null}
              </div>

              {items.length > 0 ? (
                <div className="flex flex-col gap-5">
                  {groupCartByCategory(items).map(({ category, items: catItems }) => {
                    const meta = CATEGORY_META[category];
                    return (
                      <div key={category} className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5">
                        <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-slate-200/80">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                            <MaterialIcon name={meta.icon} className="!text-[17px] text-blue-600" />
                            {meta.label} ({catItems.length})
                          </span>
                          <Link
                            href={meta.href}
                            className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 transition-colors"
                          >
                            <MaterialIcon name="add" className="!text-[14px]" />
                            Add more
                          </Link>
                        </div>

                        <div className="cart-list">
                          {catItems.map((item) => {
                            const lineTotal = getCartItemLineTotal(item);
                            return (
                              <article key={item.id} className="cart-item">
                                <div className="cart-item-thumb">
                                  <Image
                                    src={item.image}
                                    alt={item.title}
                                    fill
                                    sizes="(max-width:639px) 100vw, 148px"
                                    className="object-cover"
                                  />
                                  <span className="cart-category-pill">{item.categoryLabel}</span>
                                </div>

                                <div className="cart-item-body">
                                  <div className="cart-item-top">
                                    <div>
                                      <Link href={item.href} className="cart-item-title">
                                        {item.title}
                                      </Link>
                                      <div className="cart-item-sub">
                                        <MaterialIcon name="location_on" className="!text-[15px]" />
                                        <span>{item.subtitle}</span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      className="cart-remove-btn"
                                      title="Remove item"
                                      aria-label={`Remove ${item.title}`}
                                      onClick={() => removeItem(item.id)}
                                    >
                                      <MaterialIcon name="close" className="!text-[18px]" />
                                    </button>
                                  </div>

                                  <div className="cart-meta-strip">
                                    <span className="cart-meta-item">
                                      <MaterialIcon name="calendar_today" className="!text-[15px] text-blue-600" />
                                      <strong>{item.dateLabel}</strong>
                                    </span>
                                    <span className="cart-meta-item">
                                      <MaterialIcon name="group" className="!text-[15px] text-blue-600" />
                                      Travellers:{" "}
                                      <strong>
                                        {item.adults} {item.adults === 1 ? "Adult" : "Adults"}
                                        {item.children > 0
                                          ? `, ${item.children} ${item.children === 1 ? "Child" : "Children"}`
                                          : ""}
                                      </strong>
                                    </span>
                                    {item.meta.map((m, idx) => (
                                      <span key={`${m.label}-${idx}`} className="cart-meta-item">
                                        <MaterialIcon name={m.icon} className="!text-[15px] text-blue-600" />
                                        {m.value ? (
                                          <>
                                            {m.label}: <strong>{m.value}</strong>
                                          </>
                                        ) : (
                                          <span>{m.label}</span>
                                        )}
                                      </span>
                                    ))}
                                  </div>

                                  <div className="cart-item-footer">
                                    {item.editableGuests ? (
                                      <div className="stepper-group">
                                        <div className="td-stepper">
                                          <span className="td-stepper-label">Adults</span>
                                          <button
                                            type="button"
                                            aria-label="Decrease adults"
                                            disabled={item.adults <= 1}
                                            onClick={() => updateItemGuests(item.id, "adults", -1)}
                                          >
                                            −
                                          </button>
                                          <span className="td-stepper-val">{item.adults}</span>
                                          <button
                                            type="button"
                                            aria-label="Increase adults"
                                            onClick={() => updateItemGuests(item.id, "adults", 1)}
                                          >
                                            +
                                          </button>
                                        </div>

                                        {item.childPrice > 0 || item.children > 0 ? (
                                          <div className="td-stepper">
                                            <span className="td-stepper-label">Children</span>
                                            <button
                                              type="button"
                                              aria-label="Decrease children"
                                              disabled={item.children <= 0}
                                              onClick={() => updateItemGuests(item.id, "children", -1)}
                                            >
                                              −
                                            </button>
                                            <span className="td-stepper-val">{item.children}</span>
                                            <button
                                              type="button"
                                              aria-label="Increase children"
                                              onClick={() => updateItemGuests(item.id, "children", 1)}
                                            >
                                              +
                                            </button>
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : (
                                      <span className="cart-meta-item">
                                        <MaterialIcon name="group" className="!text-[16px] text-slate-500" />
                                        {item.adults} {item.adults === 1 ? "Adult" : "Adults"}
                                        {item.children > 0 ? `, ${item.children} Children` : ""}
                                      </span>
                                    )}

                                    <div className="cart-item-price">
                                      <span className="unit-note">{item.unitNote}</span>
                                      <span className="amount">{formatCartMoney(item.currency, lineTotal)}</span>
                                    </div>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-cart-box">
                  <div className="empty-cart-icon">
                    <MaterialIcon name="shopping_bag" className="!text-[28px]" />
                  </div>
                  <h4>Your travel cart is empty</h4>
                  <p>Looks like you haven’t added any tours, packages, hotels, or transfers yet.</p>
                  <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
                    <Link href="/tours" className="btn">
                      Browse Tours
                    </Link>
                    <Link href="/NGK-hotels" className="btn btn-outline">
                      Browse Hotels
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Trust Badges Well */}
            <div className="tb-trust-well">
              <div className="trust-pill">
                <div className="trust-pill-icon">
                  <MaterialIcon name="verified_user" />
                </div>
                <div>
                  <strong>Best Price Guarantee</strong>
                  <span>Direct operator rates with zero hidden booking fees.</span>
                </div>
              </div>

              <div className="trust-pill">
                <div className="trust-pill-icon">
                  <MaterialIcon name="event_available" />
                </div>
                <div>
                  <strong>Flexible Rescheduling</strong>
                  <span>Free date changes up to 24 hours before departure.</span>
                </div>
              </div>

              <div className="trust-pill">
                <div className="trust-pill-icon">
                  <MaterialIcon name="support_agent" />
                </div>
                <div>
                  <strong>24/7 Local Concierge</strong>
                  <span>On-ground support via WhatsApp &amp; phone.</span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT SIDEBAR */}
          <aside className="tb-aside">
            <div className="tb-aside-card tb-timer-card">
              <div className="tb-timer-top">
                <span className="tb-timer-label">
                  <span className="tb-timer-dot" />
                  Rates reserved for
                </span>
                <span className="tb-timer-clock">
                  {mins}:{secs}
                </span>
              </div>
              <div className="tb-timer-bar">
                <span style={{ width: `${timerPct}%` }} />
              </div>
              <p className="tb-timer-note">
                Complete checkout before the timer expires to lock in live availability.
              </p>
            </div>

            {/* 1. Booking Summary (Collapsible — one open at a time with Price Breakdown) */}
            {items.length > 0 ? (
              <div className="tb-aside-card">
                <button
                  type="button"
                  onClick={() => setOpenAside((prev) => (prev === "summary" ? null : "summary"))}
                  className="flex w-full items-center justify-between gap-2 text-left"
                  aria-expanded={openAside === "summary"}
                >
                  <span className="inline-flex items-center gap-1.5 text-[0.95rem] font-bold text-slate-900">
                    <MaterialIcon name="summarize" className="!text-[18px] text-blue-600" />
                    Booking Summary
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    {totals.totalGuests} travellers
                    <MaterialIcon
                      name="expand_more"
                      className={`!text-[18px] transition-transform duration-200 ${openAside === "summary" ? "rotate-180" : ""}`}
                    />
                  </span>
                </button>

                {openAside === "summary" ? (
                  <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col gap-3">
                    {groupCartByCategory(items).map(({ category, items: catItems }) => {
                      const meta = CATEGORY_META[category];
                      return (
                        <div key={`bs-${category}`} className="flex flex-col gap-1.5">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            <MaterialIcon name={meta.icon} className="!text-[14px] text-blue-600" />
                            {meta.label} ({catItems.length})
                          </div>
                          {catItems.map((item) => (
                            <div
                              key={`bs-item-${item.id}`}
                              className="flex items-start justify-between gap-2 pl-1 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">{item.title}</div>
                                <div className="text-[11px] text-slate-500">
                                  {item.adults} {item.adults === 1 ? "Adult" : "Adults"}
                                  {item.children > 0
                                    ? `, ${item.children} ${item.children === 1 ? "Child" : "Children"}`
                                    : ""}
                                </div>
                              </div>
                              <span className="font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                {formatCartMoney(item.currency, getCartItemLineTotal(item))}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 2. Price Breakdown (Collapsible — one open at a time with Booking Summary) */}
            {items.length > 0 ? (
              <div className="tb-aside-card">
                <button
                  type="button"
                  onClick={() => setOpenAside((prev) => (prev === "breakdown" ? null : "breakdown"))}
                  className="flex w-full items-center justify-between gap-2 text-left"
                  aria-expanded={openAside === "breakdown"}
                >
                  <span className="inline-flex items-center gap-1.5 text-[0.95rem] font-bold text-slate-900">
                    <MaterialIcon name="receipt_long" className="!text-[18px] text-blue-600" />
                    Price Breakdown
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    {items.length} {items.length === 1 ? "item" : "items"}
                    <MaterialIcon
                      name="expand_more"
                      className={`!text-[18px] transition-transform duration-200 ${openAside === "breakdown" ? "rotate-180" : ""}`}
                    />
                  </span>
                </button>

                {openAside === "breakdown" ? (
                  <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col gap-3">
                    {groupCartByCategory(items).map(({ category, items: catItems }) => {
                      const meta = CATEGORY_META[category];
                      const catSubtotal = catItems.reduce((sum, it) => sum + getCartItemLineTotal(it), 0);
                      return (
                        <div key={`pb-${category}`} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                          <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-slate-200/70">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                              <MaterialIcon name={meta.icon} className="!text-[15px] text-blue-600" />
                              {meta.label} ({catItems.length})
                            </span>
                            <span className="text-xs font-bold text-slate-900 tabular-nums">
                              {formatCartMoney(catItems[0].currency, catSubtotal)}
                            </span>
                          </div>

                          <div className="flex flex-col gap-2">
                            {catItems.map((item) => {
                              const lineTotal = getCartItemLineTotal(item);
                              return (
                                <div
                                  key={`pb-item-${item.id}`}
                                  className="pb-2 border-b border-dashed border-slate-200 last:border-b-0 last:pb-0"
                                >
                                  <div className="flex justify-between gap-2 text-xs font-semibold text-slate-900 mb-1">
                                    <span className="min-w-0">{item.title}</span>
                                    <span className="whitespace-nowrap tabular-nums">
                                      {formatCartMoney(item.currency, lineTotal)}
                                    </span>
                                  </div>

                                  {item.editableGuests ? (
                                    <>
                                      <div className="tb-line" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>
                                        <span>
                                          Adults ({item.adults} × {formatCartMoney(item.currency, item.adultPrice)})
                                        </span>
                                        <span>{formatCartMoney(item.currency, item.adults * item.adultPrice)}</span>
                                      </div>
                                      {item.children > 0 ? (
                                        <div className="tb-line" style={{ fontSize: "0.75rem", marginBottom: 0 }}>
                                          <span>
                                            Children ({item.children} × {formatCartMoney(item.currency, item.childPrice)})
                                          </span>
                                          <span>{formatCartMoney(item.currency, item.children * item.childPrice)}</span>
                                        </div>
                                      ) : null}
                                    </>
                                  ) : (
                                    <div className="tb-line" style={{ fontSize: "0.75rem", marginBottom: 0 }}>
                                      <span>
                                        {item.adults} {item.adults === 1 ? "Adult" : "Adults"}
                                        {item.children > 0 ? `, ${item.children} Children` : ""} · {item.unitNote}
                                      </span>
                                      <span>{formatCartMoney(item.currency, lineTotal)}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 3. Order Summary (Always open) */}
            <div className="tb-aside-card">
              <div className="tb-summary-head">
                <h2>Order Summary</h2>
                <span className="total">{formatCartMoney(totals.currency, totals.total)}</span>
              </div>

              <div className="tb-line">
                <span>Subtotal ({totals.totalGuests} travellers)</span>
                <span>{formatCartMoney(totals.currency, totals.subtotal)}</span>
              </div>

              {totals.discount > 0 && promoCode ? (
                <div className="tb-line discount">
                  <span>Promo Discount ({promoCode})</span>
                  <span>− {formatCartMoney(totals.currency, totals.discount)}</span>
                </div>
              ) : null}

              <div className="tb-line">
                <span>VAT (5%)</span>
                <span>{formatCartMoney(totals.currency, totals.vat)}</span>
              </div>

              <div className="tb-line">
                <span>Booking &amp; Service Fee</span>
                <span style={{ color: "#059669" }}>FREE</span>
              </div>

              <div className="tb-line total">
                <span>Total Payable</span>
                <span>{formatCartMoney(totals.currency, totals.total)}</span>
              </div>

              <button
                type="button"
                className="tb-submit"
                disabled={items.length === 0}
                onClick={handleProceed}
              >
                Proceed to Traveller Info
                <MaterialIcon name="arrow_forward" className="!text-[18px]" />
              </button>

              <div className="tb-secure-note">
                <MaterialIcon name="lock" className="!text-[15px] text-emerald-500" />
                256-bit SSL encrypted checkout · Instant e-tickets
              </div>
            </div>

            <div className="tb-aside-card">
              <div className="tb-promo-title">
                <MaterialIcon name="sell" className="!text-[18px] text-blue-600" />
                Promo or Voucher Code
              </div>
              <form className="tb-promo" onSubmit={handlePromoSubmit}>
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="TRY: NGK10"
                  aria-label="Promo code"
                />
                <button type="submit" className="btn btn-outline">
                  Apply
                </button>
              </form>
              {promoMsg ? (
                <p className={`promo-feedback ${promoMsg.ok ? "is-success" : "is-error"}`}>
                  {promoMsg.text}{" "}
                  {promoCode ? (
                    <button
                      type="button"
                      onClick={() => {
                        removePromo();
                        setPromoInput("");
                        setPromoMsg(null);
                      }}
                      style={{ textDecoration: "underline", marginLeft: 6, color: "inherit" }}
                    >
                      Remove
                    </button>
                  ) : null}
                </p>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
