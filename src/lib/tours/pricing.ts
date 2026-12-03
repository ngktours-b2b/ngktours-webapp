import type { BookingPricing, Tour } from "@/types/tours";

export const MOCK_PROMO_CODES: Record<string, number> = {
  DISCOUNT10: 0.1,
  SAVE15: 0.15,
  WELCOME5: 0.05,
};

export function discountedAdultPrice(tour: Pick<Tour, "priceAdult" | "discount">): number {
  if (!tour.discount) return tour.priceAdult;
  return roundMoney(tour.priceAdult * (1 - tour.discount / 100));
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatMoney(currency: string, amount: number): string {
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function partyLabel(adults: number, children: number, infants = 0): string {
  const parts: string[] = [];
  if (adults > 0) parts.push(`${adults} Adult${adults === 1 ? "" : "s"}`);
  if (children > 0) parts.push(`${children} Child${children === 1 ? "" : "ren"}`);
  if (infants > 0) parts.push(`${infants} Infant${infants === 1 ? "" : "s"}`);
  return parts.join(", ") || "0 Travelers";
}

export function calculateBookingPricing(input: {
  currency: string;
  adultUnit: number;
  childUnit: number;
  adults: number;
  children: number;
  promoCode?: string;
}): BookingPricing {
  const adults = Math.max(0, input.adults);
  const children = Math.max(0, input.children);
  const subtotal = roundMoney(input.adultUnit * adults + input.childUnit * children);
  const code = input.promoCode?.trim().toUpperCase() || undefined;
  const rate = code ? MOCK_PROMO_CODES[code] : undefined;
  const discountAmount = rate ? roundMoney(subtotal * rate) : 0;
  const total = roundMoney(subtotal - discountAmount);

  return {
    currency: input.currency,
    adultUnit: input.adultUnit,
    childUnit: input.childUnit,
    adults,
    children,
    subtotal,
    discountAmount,
    promoCode: rate ? code : undefined,
    total,
  };
}

export function applyPromoCode(
  pricing: BookingPricing,
  rawCode: string,
): { ok: true; pricing: BookingPricing } | { ok: false; error: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, error: "Enter a promo code" };
  if (!MOCK_PROMO_CODES[code]) return { ok: false, error: "Invalid promo code" };
  return {
    ok: true,
    pricing: calculateBookingPricing({
      currency: pricing.currency,
      adultUnit: pricing.adultUnit,
      childUnit: pricing.childUnit,
      adults: pricing.adults,
      children: pricing.children,
      promoCode: code,
    }),
  };
}
