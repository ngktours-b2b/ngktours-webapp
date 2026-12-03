import type { CartCheckoutSession, CartItem, UnifiedBookingRecord } from "@/types/cart";

const CART_KEY = "ngk_cart_v1";
const PROMO_KEY = "ngk_cart_promo_v1";
const SESSION_KEY = "ngk_checkout_session_v1";
const BOOKING_PREFIX = "ngk_unified_booking_";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function loadCartItems(): CartItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function saveCartItems(items: CartItem[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(CART_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSavedPromo(): string | null {
  if (!isBrowser()) return null;
  try {
    return window.localStorage.getItem(PROMO_KEY) || null;
  } catch {
    return null;
  }
}

export function savePromo(code: string | null): void {
  if (!isBrowser()) return;
  try {
    if (code) window.localStorage.setItem(PROMO_KEY, code);
    else window.localStorage.removeItem(PROMO_KEY);
  } catch {
    // ignore
  }
}

export function loadCheckoutSession(): CartCheckoutSession | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as CartCheckoutSession) : null;
  } catch {
    return null;
  }
}

export function saveCheckoutSession(session: CartCheckoutSession): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearCheckoutSession(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function saveUnifiedBooking(record: UnifiedBookingRecord): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(`${BOOKING_PREFIX}${record.bookingCode}`, JSON.stringify(record));
  } catch {
    // ignore
  }
}

export function loadUnifiedBooking(code: string): UnifiedBookingRecord | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(`${BOOKING_PREFIX}${code}`);
    return raw ? (JSON.parse(raw) as UnifiedBookingRecord) : null;
  } catch {
    return null;
  }
}
