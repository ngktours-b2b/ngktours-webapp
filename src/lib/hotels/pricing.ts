import type { HotelBookingPricing, SelectedHotelRoom } from "@/types/hotels";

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

export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 1;
  const a = new Date(`${checkIn}T12:00:00`);
  const b = new Date(`${checkOut}T12:00:00`);
  const diff = Math.round((b.getTime() - a.getTime()) / 86400000);
  return Math.max(1, diff);
}

export function calculateHotelPricing(input: {
  currency: string;
  nights: number;
  selectedRooms: SelectedHotelRoom[];
  promoCode?: string;
}): HotelBookingPricing {
  const nights = Math.max(1, input.nights);
  const roomsSubtotal = roundMoney(
    input.selectedRooms.reduce(
      (sum, r) => sum + r.pricePerNight * nights * Math.max(1, r.quantity),
      0,
    ),
  );
  const taxesFees = roundMoney(roomsSubtotal * 0.1);
  const code = input.promoCode?.trim().toUpperCase() || undefined;
  const rate = code ? MOCK_PROMO_CODES[code] : undefined;
  const discountAmount = rate ? roundMoney((roomsSubtotal + taxesFees) * rate) : 0;
  const total = roundMoney(roomsSubtotal + taxesFees - discountAmount);

  return {
    currency: input.currency,
    nights,
    roomsSubtotal,
    taxesFees,
    discountAmount,
    promoCode: rate ? code : undefined,
    total,
  };
}

export function applyHotelPromo(
  pricing: HotelBookingPricing,
  selectedRooms: SelectedHotelRoom[],
  rawCode: string,
): { ok: true; pricing: HotelBookingPricing } | { ok: false; error: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, error: "Enter a promo code" };
  if (!MOCK_PROMO_CODES[code]) return { ok: false, error: "Invalid promo code" };
  return {
    ok: true,
    pricing: calculateHotelPricing({
      currency: pricing.currency,
      nights: pricing.nights,
      selectedRooms,
      promoCode: code,
    }),
  };
}
