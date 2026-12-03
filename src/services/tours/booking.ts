import { toursCatalog } from "@/data/mock/tours";
import { calculateBookingPricing, discountedAdultPrice } from "@/lib/tours/pricing";
import { findTourBySlugOrId } from "@/services/tours/catalog";
import { loadBooking, loadSession, saveBooking, saveSession } from "@/services/tours/storage";
import type {
  Booking,
  BookingSession,
  Passenger,
  PaymentMethodId,
  PrimaryGuest,
} from "@/types/tours";

const HOLD_MS = 15 * 60 * 1000;

const sessionStore = new Map<string, BookingSession>();
const bookingStore = new Map<string, Booking>();

function delay(ms = 80): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomId(len = 12): string {
  const chars = "abcdef0123456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function invoiceCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export async function createBookingSession(input: {
  tourSlugOrId: string;
  date: string;
  adults: number;
  children: number;
}): Promise<BookingSession> {
  await delay(150);
  const tour = findTourBySlugOrId(input.tourSlugOrId);
  if (!tour) throw new Error("Tour not found");

  const adults = Math.max(1, input.adults);
  const children = Math.max(0, input.children);
  const session: BookingSession = {
    id: randomId(),
    tourId: tour.id,
    tourSlug: tour.slug,
    tourTitle: tour.title,
    tourImage: tour.image,
    location: tour.location,
    date: input.date,
    adults,
    children,
    currency: tour.currency,
    priceAdult: discountedAdultPrice(tour),
    priceChild: tour.priceChild,
    holdExpiresAt: Date.now() + HOLD_MS,
    createdAt: Date.now(),
  };
  sessionStore.set(session.id, session);
  saveSession(session);
  return session;
}

export async function getBookingSession(sessionId: string): Promise<BookingSession | null> {
  await delay();
  const existing = sessionStore.get(sessionId) ?? loadSession(sessionId);
  if (existing) {
    sessionStore.set(existing.id, existing);
    return existing;
  }

  const tour = toursCatalog[0];
  const fallback: BookingSession = {
    id: sessionId,
    tourId: tour.id,
    tourSlug: tour.slug,
    tourTitle: tour.title,
    tourImage: tour.image,
    location: tour.location,
    date: "2026-11-08",
    adults: 2,
    children: 0,
    currency: tour.currency,
    priceAdult: discountedAdultPrice(tour),
    priceChild: tour.priceChild,
    holdExpiresAt: Date.now() + HOLD_MS,
    createdAt: Date.now(),
  };
  sessionStore.set(sessionId, fallback);
  saveSession(fallback);
  return fallback;
}

export async function submitBooking(input: {
  sessionId: string;
  primaryGuest: PrimaryGuest;
  travelers: Passenger[];
  specialRequests?: string;
  paymentMethod: PaymentMethodId;
  promoCode?: string;
}): Promise<Booking> {
  await delay(400);
  const session = await getBookingSession(input.sessionId);
  if (!session) throw new Error("Booking session expired");

  const pricing = calculateBookingPricing({
    currency: session.currency,
    adultUnit: session.priceAdult,
    childUnit: session.priceChild,
    adults: session.adults,
    children: session.children,
    promoCode: input.promoCode,
  });

  const code = invoiceCode();
  const booking: Booking = {
    id: `bk-${code.toLowerCase()}`,
    code,
    sessionId: session.id,
    tourId: session.tourId,
    tourSlug: session.tourSlug,
    tourTitle: session.tourTitle,
    tourImage: session.tourImage,
    location: session.location,
    date: session.date,
    bookingDate: new Date().toISOString(),
    status: input.paymentMethod === "pay_later" ? "unpaid" : "pending_payment",
    paymentMethod: input.paymentMethod,
    paymentStatus: input.paymentMethod === "pay_later" ? "Unpaid" : "Pending",
    primaryGuest: input.primaryGuest,
    travelers: input.travelers,
    specialRequests: input.specialRequests,
    pricing,
  };

  bookingStore.set(code, booking);
  bookingStore.set(booking.id, booking);
  saveBooking(booking);
  return booking;
}

export async function getInvoice(code: string): Promise<Booking | null> {
  await delay();
  const found =
    bookingStore.get(code) ?? bookingStore.get(code.toUpperCase()) ?? loadBooking(code);
  if (found) {
    bookingStore.set(found.code, found);
    return found;
  }

  const tour = findTourBySlugOrId("global-village-entry-ticket") ?? toursCatalog[0];
  const adults = 2;
  const children = 2;
  const pricing = calculateBookingPricing({
    currency: tour.currency,
    adultUnit: discountedAdultPrice(tour),
    childUnit: tour.priceChild,
    adults,
    children,
  });
  const sample: Booking = {
    id: `bk-${code.toLowerCase()}`,
    code: code.toUpperCase(),
    sessionId: "demo-session",
    tourId: tour.id,
    tourSlug: tour.slug,
    tourTitle: tour.title,
    tourImage: tour.image,
    location: tour.location,
    date: "2026-11-08",
    bookingDate: "2026-10-27T23:10:00.000Z",
    status: "unpaid",
    paymentMethod: "pay_later",
    paymentStatus: "Unpaid",
    primaryGuest: {
      title: "Mr",
      firstName: "Guest",
      lastName: "Traveler",
      email: "guest@example.com",
      countryCode: "AE",
      phone: "501234567",
    },
    travelers: [
      { id: "a1", type: "adult", title: "Mr", firstName: "Guest", lastName: "Traveler", isLead: true },
      { id: "a2", type: "adult", title: "Mrs", firstName: "Alex", lastName: "Traveler" },
      { id: "c1", type: "child", title: "Miss", firstName: "Sam", lastName: "Traveler" },
      { id: "c2", type: "child", title: "Miss", firstName: "Jamie", lastName: "Traveler" },
    ],
    pricing,
  };
  bookingStore.set(sample.code, sample);
  saveBooking(sample);
  return sample;
}

export const PAYMENT_METHODS = [
  { id: "stripe" as const, label: "Stripe", description: "Pay securely by card" },
  { id: "pay_later" as const, label: "Pay Later", description: "Reserve now, pay later" },
  { id: "paypal" as const, label: "PayPal", description: "Pay with PayPal" },
  { id: "bank_transfer" as const, label: "Bank Transfer", description: "Pay via bank transfer" },
  { id: "wallet" as const, label: "Digital Wallet", description: "Apple Pay / Google Pay (UI only)" },
];
