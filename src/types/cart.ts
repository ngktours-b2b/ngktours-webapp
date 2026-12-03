export type CartItemCategory = "tour" | "package" | "hotel" | "transfer" | "cruise";

export interface CartItemMeta {
  icon: string;
  label: string;
  value?: string;
}

export interface CartItem {
  id: string;
  category: CartItemCategory;
  categoryLabel: string;
  title: string;
  subtitle: string;
  slug: string;
  href: string;
  image: string;
  currency: string;
  dateLabel: string;
  meta: CartItemMeta[];
  /** Editable guest counts for tours, packages, transfers */
  adults: number;
  children: number;
  adultPrice: number;
  childPrice: number;
  /** When false (e.g., hotels with room rates), steppers are hidden and fixedTotal is used */
  editableGuests: boolean;
  /** Fixed subtotal for non-stepper items (e.g., hotels, private transfers) */
  fixedTotal?: number;
  unitNote: string;
  /** Category-specific metadata preserved for invoice display */
  details?: Record<string, string | number | boolean | undefined>;
}

export interface CheckoutLeadGuest {
  title: string;
  firstName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
  nationality: string;
}

export interface CheckoutTraveler {
  id: string;
  type: "adult" | "child";
  title: string;
  firstName: string;
  lastName: string;
  nationality?: string;
}

export type CheckoutPaymentMethod = "card" | "apple_pay" | "bank_transfer" | "pay_later";

export interface CartTotals {
  currency: string;
  subtotal: number;
  discount: number;
  vat: number;
  total: number;
  totalGuests: number;
}

export interface CartCheckoutSession {
  sessionId: string;
  items: CartItem[];
  promoCode: string | null;
  totals: CartTotals;
  expiresAt: string;
  leadGuest?: CheckoutLeadGuest;
  travelers?: CheckoutTraveler[];
  specialRequest?: string;
  paymentMethod?: CheckoutPaymentMethod;
  createdAt: string;
}

export interface UnifiedBookingRecord {
  bookingCode: string;
  sessionId: string;
  items: CartItem[];
  promoCode: string | null;
  totals: CartTotals;
  leadGuest: CheckoutLeadGuest;
  travelers: CheckoutTraveler[];
  specialRequest: string;
  paymentMethod: CheckoutPaymentMethod;
  paymentStatus: "paid" | "unpaid";
  bookingStatus: "confirmed";
  createdAt: string;
}
