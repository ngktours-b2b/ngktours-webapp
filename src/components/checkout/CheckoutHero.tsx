"use client";

import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type StepKey = "cart" | "travellers" | "payment" | "invoice";

const STEPS: { key: StepKey; num: number; label: string; href?: string }[] = [
  { key: "cart", num: 1, label: "Cart", href: "/cart" },
  { key: "travellers", num: 2, label: "Traveller Information", href: "/checkout/travellers" },
  { key: "payment", num: 3, label: "Payment", href: "/checkout/payment" },
  { key: "invoice", num: 4, label: "Invoice" },
];

type Props = {
  activeStep: StepKey;
  title: string;
  subtitle: string;
  backHref?: string;
  backLabel?: string;
};

export function CheckoutHero({ activeStep, title, subtitle, backHref, backLabel }: Props) {
  const activeIndex = STEPS.findIndex((s) => s.key === activeStep);

  return (
    <section className="cart-hero">
      <div className="cart-hero-bg" aria-hidden />
      <div className="container cart-hero-inner">
        <nav className="cart-steps is-on-hero" aria-label="Checkout progress">
          {STEPS.map((step, idx) => {
            const isDone = idx < activeIndex;
            const isActive = idx === activeIndex;
            const cls = `cart-step${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}`;
            const content = (
              <>
                <span className="cart-step-num">{isDone ? "✓" : step.num}</span>
                {step.label}
              </>
            );
            return (
              <span key={step.key} className="inline-flex items-center gap-2">
                {idx > 0 ? <span className="cart-step-sep">/</span> : null}
                {isDone && step.href ? (
                  <Link href={step.href} className={cls}>
                    {content}
                  </Link>
                ) : (
                  <span className={cls}>{content}</span>
                )}
              </span>
            );
          })}
        </nav>

        <div className="cart-hero-row">
          <div>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          {backHref && backLabel ? (
            <Link href={backHref} className="cart-hero-link">
              <MaterialIcon name="arrow_back" className="!text-[18px]" />
              {backLabel}
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
