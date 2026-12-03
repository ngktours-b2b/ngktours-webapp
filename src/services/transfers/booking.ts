import { transfersCatalog } from "@/data/mock/transfers";
import { calculateTransferPricing } from "@/lib/transfers/pricing";
import { findTransferBySlugOrId } from "@/services/transfers/catalog";
import { loadBooking, loadSession, saveBooking, saveSession } from "@/services/transfers/storage";
import type {
  PaymentMethodId,
  PrimaryGuest,
  TransferBooking,
  TransferBookingSession,
  TransferDetails,
  TransferExtraId,
  TransferPassenger,
} from "@/types/transfers";

const HOLD_MS = 15 * 60 * 1000;

const sessionStore = new Map<string, TransferBookingSession>();
const bookingStore = new Map<string, TransferBooking>();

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

export async function createTransferBookingSession(input: {
  vehicleSlugOrId: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  selectedExtras?: TransferExtraId[];
}): Promise<TransferBookingSession> {
  await delay(150);
  const vehicle = findTransferBySlugOrId(input.vehicleSlugOrId);
  if (!vehicle) throw new Error("Transfer vehicle not found");

  const session: TransferBookingSession = {
    id: randomId(),
    vehicleId: vehicle.id,
    vehicleSlug: vehicle.slug,
    vehicleTitle: vehicle.title,
    vehicleImage: vehicle.image,
    location: vehicle.location,
    pickup: input.pickup,
    dropoff: input.dropoff,
    date: input.date,
    time: input.time,
    passengers: Math.max(1, input.passengers),
    currency: vehicle.currency,
    price: vehicle.price,
    selectedExtras: input.selectedExtras ?? [],
    holdExpiresAt: Date.now() + HOLD_MS,
    createdAt: Date.now(),
  };
  sessionStore.set(session.id, session);
  saveSession(session);
  return session;
}

export async function getTransferBookingSession(
  sessionId: string,
): Promise<TransferBookingSession | null> {
  await delay();
  const existing = sessionStore.get(sessionId) ?? loadSession(sessionId);
  if (existing) {
    sessionStore.set(existing.id, existing);
    return existing;
  }

  const vehicle = transfersCatalog[0];
  const fallback: TransferBookingSession = {
    id: sessionId,
    vehicleId: vehicle.id,
    vehicleSlug: vehicle.slug,
    vehicleTitle: vehicle.title,
    vehicleImage: vehicle.image,
    location: vehicle.location,
    pickup: "Dubai International Airport (DXB)",
    dropoff: "Downtown Dubai",
    date: "2026-11-08",
    time: "10:00",
    passengers: 2,
    currency: vehicle.currency,
    price: vehicle.price,
    selectedExtras: [],
    holdExpiresAt: Date.now() + HOLD_MS,
    createdAt: Date.now(),
  };
  sessionStore.set(sessionId, fallback);
  saveSession(fallback);
  return fallback;
}

export async function submitTransferBooking(input: {
  sessionId: string;
  primaryGuest: PrimaryGuest;
  travelers: TransferPassenger[];
  transferDetails: TransferDetails;
  specialRequests?: string;
  paymentMethod: PaymentMethodId;
  promoCode?: string;
}): Promise<TransferBooking> {
  await delay(400);
  const session = await getTransferBookingSession(input.sessionId);
  if (!session) throw new Error("Booking session expired");

  const extras = input.transferDetails.extras.length
    ? input.transferDetails.extras
    : session.selectedExtras;

  const pricing = calculateTransferPricing({
    currency: session.currency,
    transferPrice: session.price,
    selectedExtras: extras,
    promoCode: input.promoCode,
  });

  const code = invoiceCode();
  const booking: TransferBooking = {
    id: `tf-${code.toLowerCase()}`,
    code,
    sessionId: session.id,
    vehicleId: session.vehicleId,
    vehicleSlug: session.vehicleSlug,
    vehicleTitle: session.vehicleTitle,
    vehicleImage: session.vehicleImage,
    location: session.location,
    pickup: session.pickup,
    dropoff: session.dropoff,
    date: session.date,
    time: session.time,
    bookingDate: new Date().toISOString(),
    status: input.paymentMethod === "pay_later" ? "unpaid" : "pending_payment",
    paymentMethod: input.paymentMethod,
    paymentStatus: input.paymentMethod === "pay_later" ? "Unpaid" : "Pending",
    primaryGuest: input.primaryGuest,
    travelers: input.travelers,
    transferDetails: { ...input.transferDetails, extras },
    specialRequests: input.specialRequests,
    pricing,
  };

  bookingStore.set(code, booking);
  bookingStore.set(booking.id, booking);
  saveBooking(booking);
  return booking;
}

export async function getTransferInvoice(code: string): Promise<TransferBooking | null> {
  await delay();
  const found =
    bookingStore.get(code) ?? bookingStore.get(code.toUpperCase()) ?? loadBooking(code);
  if (found) {
    bookingStore.set(found.code, found);
    return found;
  }

  const vehicle = transfersCatalog[0];
  const pricing = calculateTransferPricing({
    currency: vehicle.currency,
    transferPrice: vehicle.price,
    selectedExtras: [],
  });
  const sample: TransferBooking = {
    id: `tf-${code.toLowerCase()}`,
    code: code.toUpperCase(),
    sessionId: "demo-session",
    vehicleId: vehicle.id,
    vehicleSlug: vehicle.slug,
    vehicleTitle: vehicle.title,
    vehicleImage: vehicle.image,
    location: vehicle.location,
    pickup: "Dubai International Airport (DXB)",
    dropoff: "Downtown Dubai",
    date: "2026-11-08",
    time: "10:00",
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
      {
        id: "a1",
        title: "Mr",
        firstName: "Guest",
        lastName: "Traveler",
        isLead: true,
      },
    ],
    transferDetails: {
      airline: "EK",
      flightNumber: "EK215",
      pickupTime: "10:00",
      passengers: 2,
      bags: 2,
      extras: [],
    },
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
