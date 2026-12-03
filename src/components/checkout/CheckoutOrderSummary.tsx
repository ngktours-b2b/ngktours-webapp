"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { formatCartMoney, getCartItemLineTotal } from "@/services/cart/checkout";
import type { CartCheckoutSession, CartItem, CartItemCategory } from "@/types/cart";

const CATEGORY_META: Record<CartItemCategory, { label: string; icon: string; href: string }> = {
  tour: { label: "Tours", icon: "tour", href: "/tours" },
  package: { label: "Packages", icon: "luggage", href: "/packages" },
  hotel: { label: "Hotels", icon: "apartment", href: "/NGK-hotels" },
  transfer: { label: "Transfers", icon: "airport_shuttle", href: "/transfers" },
  cruise: { label: "Cruises", icon: "directions_boat", href: "/tours" },
};

const CATEGORY_ORDER: CartItemCategory[] = ["tour", "package", "hotel", "transfer", "cruise"];

function groupByCategory(items: CartItem[]): { category: CartItemCategory; items: CartItem[] }[] {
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

export function CheckoutOrderSummary({
  session,
  variant = "cart",
  submitLabel,
}: {
  session: CartCheckoutSession;
  variant?: "cart" | "booking";
  submitLabel?: string;
}) {
  const { items, totals, promoCode } = session;
  const groups = groupByCategory(items);
  const [openSection, setOpenSection] = useState<"summary" | "breakdown" | null>("summary");

  const cardClass = variant === "booking" ? "tb-card" : "tb-aside-card";

  const panels = (
    <div className="flex flex-col gap-4">
      {/* 1. Booking Summary (Collapsible — one open at a time) */}
      <div className={cardClass}>
        <div className={variant === "booking" ? "tb-card-header" : "pb-2"}>
          <button
            type="button"
            onClick={() => setOpenSection((prev) => (prev === "summary" ? null : "summary"))}
            className="flex w-full items-center justify-between gap-2 text-left"
            aria-expanded={openSection === "summary"}
          >
            <span className="inline-flex items-center gap-1.5 text-[0.95rem] font-bold text-slate-900">
              <MaterialIcon name="receipt_long" className="!text-[18px] text-blue-600" />
              Booking Summary
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600">
              {items.length} item(s)
              <MaterialIcon
                name="expand_more"
                className={`!text-[18px] text-slate-500 transition-transform duration-200 ${openSection === "summary" ? "rotate-180" : ""}`}
              />
            </span>
          </button>
        </div>

        {openSection === "summary" ? (
          <div className={variant === "booking" ? "tb-card-body" : "pt-2"}>
            <div className="flex flex-col gap-3">
              {groups.map(({ category, items: catItems }) => {
                const meta = CATEGORY_META[category];
                return (
                  <div key={category} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200/70">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                        <MaterialIcon name={meta.icon} className="!text-[16px] text-blue-600" />
                        {meta.label} ({catItems.length})
                      </span>
                      <Link
                        href={meta.href}
                        className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-100 transition-colors"
                      >
                        <MaterialIcon name="add" className="!text-[13px]" />
                        Add more
                      </Link>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      {catItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex gap-2.5 pb-2.5 border-b border-slate-200/60 last:border-b-0 last:pb-0"
                        >
                          <div className="relative h-12 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                            <Image src={item.image} alt={item.title} fill sizes="56px" className="object-cover" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{item.dateLabel}</div>
                            <div className="text-xs font-bold text-blue-600 mt-1">
                              {formatCartMoney(item.currency, getCartItemLineTotal(item))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* 2. Price Breakdown (Collapsible — one open at a time) */}
      <div className={cardClass}>
        <div className={variant === "booking" ? "tb-card-header" : "pb-2"}>
          <button
            type="button"
            onClick={() => setOpenSection((prev) => (prev === "breakdown" ? null : "breakdown"))}
            className="flex w-full items-center justify-between gap-2 text-left"
            aria-expanded={openSection === "breakdown"}
          >
            <span className="inline-flex items-center gap-1.5 text-[0.95rem] font-bold text-slate-900">
              <MaterialIcon name="payments" className="!text-[18px] text-blue-600" />
              Price Breakdown
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
              {totals.totalGuests} travellers
              <MaterialIcon
                name="expand_more"
                className={`!text-[18px] transition-transform duration-200 ${openSection === "breakdown" ? "rotate-180" : ""}`}
              />
            </span>
          </button>
        </div>

        {openSection === "breakdown" ? (
          <div className={variant === "booking" ? "tb-card-body" : "pt-2"}>
            <div className="flex flex-col gap-3">
              {groups.map(({ category, items: catItems }) => {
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
                              <div className="space-y-0.5 text-[11.5px] text-slate-600">
                                <div className="flex justify-between gap-2">
                                  <span>
                                    Adults ({item.adults} × {formatCartMoney(item.currency, item.adultPrice)})
                                  </span>
                                  <span className="font-semibold text-slate-900 tabular-nums">
                                    {formatCartMoney(item.currency, item.adults * item.adultPrice)}
                                  </span>
                                </div>
                                {item.children > 0 ? (
                                  <div className="flex justify-between gap-2">
                                    <span>
                                      Children ({item.children} × {formatCartMoney(item.currency, item.childPrice)})
                                    </span>
                                    <span className="font-semibold text-slate-900 tabular-nums">
                                      {formatCartMoney(item.currency, item.children * item.childPrice)}
                                    </span>
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <div className="flex justify-between gap-2 text-[11.5px] text-slate-600">
                                <span>
                                  {item.adults} {item.adults === 1 ? "Adult" : "Adults"}
                                  {item.children > 0 ? `, ${item.children} Children` : ""} · {item.unitNote}
                                </span>
                                <span className="font-semibold text-slate-900 tabular-nums">
                                  {formatCartMoney(item.currency, lineTotal)}
                                </span>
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
          </div>
        ) : null}
      </div>

      {/* 3. Order Summary (Always open) + Payment Button */}
      <div className={cardClass}>
        <div className={variant === "booking" ? "tb-card-header" : "tb-summary-head"}>
          {variant === "booking" ? (
            <>
              <h3>
                <MaterialIcon name="shopping_bag" /> Order Summary
              </h3>
              <span className="text-sm font-extrabold text-blue-600 tabular-nums">
                {formatCartMoney(totals.currency, totals.total)}
              </span>
            </>
          ) : (
            <>
              <h2>Order Summary</h2>
              <span className="total">{formatCartMoney(totals.currency, totals.total)}</span>
            </>
          )}
        </div>

        <div className={variant === "booking" ? "tb-card-body" : ""}>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal ({totals.totalGuests} travellers)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatCartMoney(totals.currency, totals.subtotal)}
              </span>
            </div>

            {totals.discount > 0 && promoCode ? (
              <div className="flex justify-between text-emerald-700">
                <span>Promo ({promoCode})</span>
                <span className="font-semibold tabular-nums">
                  − {formatCartMoney(totals.currency, totals.discount)}
                </span>
              </div>
            ) : null}

            <div className="flex justify-between text-slate-600">
              <span>VAT (5%)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatCartMoney(totals.currency, totals.vat)}
              </span>
            </div>

            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
              <span>Total Payable</span>
              <span className="text-blue-600 tabular-nums">
                {formatCartMoney(totals.currency, totals.total)}
              </span>
            </div>
          </div>

          {submitLabel ? (
            <button type="submit" className="btn w-full mt-4">
              {submitLabel}
              <MaterialIcon name="arrow_forward" className="!text-[18px]" />
            </button>
          ) : null}

          <div className="mt-3 flex items-center justify-center gap-1.5 text-[11.5px] text-slate-500">
            <MaterialIcon name="lock" className="!text-[15px] text-emerald-500" />
            256-bit SSL encrypted checkout
          </div>
        </div>
      </div>
    </div>
  );

  if (variant === "booking") {
    return panels;
  }

  return <aside className="tb-aside">{panels}</aside>;
}
