import { TRANSFER_EXTRAS } from "@/data/mock/transfers";
import type { TransferBookingPricing, TransferExtraId } from "@/types/transfers";

export const MOCK_PROMO_CODES: Record<string, number> = {
  DISCOUNT10: 0.1,
  SAVE15: 0.15,
  WELCOME5: 0.05,
};

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatMoney(currency: string, amount: number): string {
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function extrasTotal(extraIds: TransferExtraId[]): number {
  return roundMoney(
    extraIds.reduce((sum, id) => {
      const found = TRANSFER_EXTRAS.find((e) => e.id === id);
      return sum + (found?.price ?? 0);
    }, 0),
  );
}

export function calculateTransferPricing(input: {
  currency: string;
  transferPrice: number;
  selectedExtras: TransferExtraId[];
  promoCode?: string;
}): TransferBookingPricing {
  const transferPrice = roundMoney(input.transferPrice);
  const extras = extrasTotal(input.selectedExtras);
  const code = input.promoCode?.trim().toUpperCase() || undefined;
  const rate = code ? MOCK_PROMO_CODES[code] : undefined;
  const discountAmount = rate ? roundMoney((transferPrice + extras) * rate) : 0;
  const total = roundMoney(transferPrice + extras - discountAmount);

  return {
    currency: input.currency,
    transferPrice,
    extrasTotal: extras,
    discountAmount,
    promoCode: rate ? code : undefined,
    total,
  };
}

export function applyTransferPromo(
  pricing: TransferBookingPricing,
  selectedExtras: TransferExtraId[],
  rawCode: string,
): { ok: true; pricing: TransferBookingPricing } | { ok: false; error: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, error: "Enter a promo code" };
  if (!MOCK_PROMO_CODES[code]) return { ok: false, error: "Invalid promo code" };
  return {
    ok: true,
    pricing: calculateTransferPricing({
      currency: pricing.currency,
      transferPrice: pricing.transferPrice,
      selectedExtras,
      promoCode: code,
    }),
  };
}
