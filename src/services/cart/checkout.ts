import type {
  CartCheckoutSession,
  CartItem,
  CartTotals,
  CheckoutLeadGuest,
  CheckoutPaymentMethod,
  CheckoutTraveler,
  UnifiedBookingRecord,
} from "@/types/cart";
import {
  clearCheckoutSession,
  loadCheckoutSession,
  loadUnifiedBooking,
  saveCheckoutSession,
  saveUnifiedBooking,
} from "@/services/cart/storage";

const PROMO_CODES: Record<string, { rate: number; label: string }> = {
  NGK10: { rate: 0.1, label: "10% off" },
  WELCOME15: { rate: 0.15, label: "15% off" },
};

const VAT_RATE = 0.05;

export function getCartItemLineTotal(item: CartItem): number {
  if (!item.editableGuests && typeof item.fixedTotal === "number") {
    return item.fixedTotal;
  }
  return item.adults * item.adultPrice + item.children * item.childPrice;
}

export function validatePromoCode(code: string): { valid: boolean; normalized: string; rate: number; message: string } {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: "", rate: 0, message: "Enter a promo code." };
  }
  const match = PROMO_CODES[normalized];
  if (!match) {
    return {
      valid: false,
      normalized,
      rate: 0,
      message: `Code "${normalized}" is not valid. Try NGK10.`,
    };
  }
  return {
    valid: true,
    normalized,
    rate: match.rate,
    message: `Promo "${normalized}" applied (${match.label}).`,
  };
}

export function calculateCartTotals(items: CartItem[], promoCode: string | null): CartTotals {
  const currency = items[0]?.currency || "USD";
  const subtotal = items.reduce((sum, item) => sum + getCartItemLineTotal(item), 0);
  const totalGuests = items.reduce((sum, item) => sum + Math.max(1, item.adults + item.children), 0);
  const promoRate = promoCode && PROMO_CODES[promoCode.toUpperCase()] ? PROMO_CODES[promoCode.toUpperCase()].rate : 0;
  const discount = Number((subtotal * promoRate).toFixed(2));
  const taxable = Math.max(0, subtotal - discount);
  const vat = Number((taxable * VAT_RATE).toFixed(2));
  const total = Number((taxable + vat).toFixed(2));

  return { currency, subtotal, discount, vat, total, totalGuests };
}

export function formatCartMoney(currency: string, amount: number): string {
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function createCheckoutSession(items: CartItem[], promoCode: string | null): CartCheckoutSession {
  const totals = calculateCartTotals(items, promoCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const sessionId = `CHK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const session: CartCheckoutSession = {
    sessionId,
    items,
    promoCode,
    totals,
    expiresAt,
    createdAt: now.toISOString(),
  };

  saveCheckoutSession(session);
  return session;
}

export function updateCheckoutTravellers(payload: {
  leadGuest: CheckoutLeadGuest;
  travelers: CheckoutTraveler[];
  specialRequest: string;
}): CartCheckoutSession | null {
  const current = loadCheckoutSession();
  if (!current) return null;
  const updated: CartCheckoutSession = {
    ...current,
    leadGuest: payload.leadGuest,
    travelers: payload.travelers,
    specialRequest: payload.specialRequest,
  };
  saveCheckoutSession(updated);
  return updated;
}

export function completeCheckoutPayment(paymentMethod: CheckoutPaymentMethod): UnifiedBookingRecord | null {
  const current = loadCheckoutSession();
  if (!current || !current.leadGuest) return null;

  const bookingCode = `NGK-${Math.floor(100000 + Math.random() * 900000)}`;
  const record: UnifiedBookingRecord = {
    bookingCode,
    sessionId: current.sessionId,
    items: current.items,
    promoCode: current.promoCode,
    totals: current.totals,
    leadGuest: current.leadGuest,
    travelers: current.travelers ?? [],
    specialRequest: current.specialRequest ?? "",
    paymentMethod,
    paymentStatus: paymentMethod === "pay_later" || paymentMethod === "bank_transfer" ? "unpaid" : "paid",
    bookingStatus: "confirmed",
    createdAt: new Date().toISOString(),
  };

  saveUnifiedBooking(record);
  clearCheckoutSession();
  return record;
}

export { loadCheckoutSession, loadUnifiedBooking };
