import { hotelsCatalog } from "@/data/mock/hotels";
import { calculateHotelPricing, nightsBetween } from "@/lib/hotels/pricing";
import { findHotelBySlugOrId } from "@/services/hotels/catalog";
import { loadBooking, loadSession, saveBooking, saveSession } from "@/services/hotels/storage";
import type {
  HotelBooking,
  HotelBookingSession,
  PaymentMethodId,
  PrimaryGuest,
  RoomGuest,
  SelectedHotelRoom,
} from "@/types/hotels";

const HOLD_MS = 15 * 60 * 1000;

const sessionStore = new Map<string, HotelBookingSession>();
const bookingStore = new Map<string, HotelBooking>();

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

export async function createHotelBookingSession(input: {
  hotelSlugOrId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  roomsCount: number;
  nationality?: string;
  selectedRooms: SelectedHotelRoom[];
}): Promise<HotelBookingSession> {
  await delay(150);
  const hotel = findHotelBySlugOrId(input.hotelSlugOrId);
  if (!hotel) throw new Error("Hotel not found");
  if (!input.selectedRooms.length) throw new Error("Select at least one room");

  const nights = nightsBetween(input.checkIn, input.checkOut);
  const session: HotelBookingSession = {
    id: randomId(),
    hotelId: hotel.id,
    hotelSlug: hotel.slug,
    hotelTitle: hotel.title,
    hotelImage: hotel.image,
    location: hotel.location,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    nights,
    adults: Math.max(1, input.adults),
    children: Math.max(0, input.children),
    roomsCount: Math.max(1, input.roomsCount),
    nationality: input.nationality,
    selectedRooms: input.selectedRooms,
    currency: hotel.currency,
    holdExpiresAt: Date.now() + HOLD_MS,
    createdAt: Date.now(),
  };
  sessionStore.set(session.id, session);
  saveSession(session);
  return session;
}

export async function getHotelBookingSession(
  sessionId: string,
): Promise<HotelBookingSession | null> {
  await delay();
  const existing = sessionStore.get(sessionId) ?? loadSession(sessionId);
  if (existing) {
    sessionStore.set(existing.id, existing);
    return existing;
  }

  const hotel = hotelsCatalog[0];
  const rate = hotel.rooms[0].rates[1] ?? hotel.rooms[0].rates[0];
  const fallback: HotelBookingSession = {
    id: sessionId,
    hotelId: hotel.id,
    hotelSlug: hotel.slug,
    hotelTitle: hotel.title,
    hotelImage: hotel.image,
    location: hotel.location,
    checkIn: "2026-11-08",
    checkOut: "2026-11-09",
    nights: 1,
    adults: 2,
    children: 0,
    roomsCount: 1,
    selectedRooms: [
      {
        roomId: hotel.rooms[0].id,
        roomName: hotel.rooms[0].name,
        rateId: rate.id,
        board: rate.board,
        refundable: rate.refundable,
        pricePerNight: rate.pricePerNight,
        quantity: 1,
      },
    ],
    currency: hotel.currency,
    holdExpiresAt: Date.now() + HOLD_MS,
    createdAt: Date.now(),
  };
  sessionStore.set(sessionId, fallback);
  saveSession(fallback);
  return fallback;
}

export async function submitHotelBooking(input: {
  sessionId: string;
  primaryGuest: PrimaryGuest;
  roomGuests: RoomGuest[];
  specialRequests?: string;
  paymentMethod: PaymentMethodId;
  promoCode?: string;
}): Promise<HotelBooking> {
  await delay(400);
  const session = await getHotelBookingSession(input.sessionId);
  if (!session) throw new Error("Booking session expired");

  const pricing = calculateHotelPricing({
    currency: session.currency,
    nights: session.nights,
    selectedRooms: session.selectedRooms,
    promoCode: input.promoCode,
  });

  const code = invoiceCode();
  const booking: HotelBooking = {
    id: `hk-${code.toLowerCase()}`,
    code,
    sessionId: session.id,
    hotelId: session.hotelId,
    hotelSlug: session.hotelSlug,
    hotelTitle: session.hotelTitle,
    hotelImage: session.hotelImage,
    location: session.location,
    checkIn: session.checkIn,
    checkOut: session.checkOut,
    nights: session.nights,
    bookingDate: new Date().toISOString(),
    status: input.paymentMethod === "pay_later" ? "unpaid" : "pending_payment",
    paymentMethod: input.paymentMethod,
    paymentStatus: input.paymentMethod === "pay_later" ? "Unpaid" : "Pending",
    primaryGuest: input.primaryGuest,
    roomGuests: input.roomGuests,
    specialRequests: input.specialRequests,
    selectedRooms: session.selectedRooms,
    pricing,
  };

  bookingStore.set(code, booking);
  bookingStore.set(booking.id, booking);
  saveBooking(booking);
  return booking;
}

export async function getHotelInvoice(code: string): Promise<HotelBooking | null> {
  await delay();
  const found =
    bookingStore.get(code) ?? bookingStore.get(code.toUpperCase()) ?? loadBooking(code);
  if (found) {
    bookingStore.set(found.code, found);
    return found;
  }

  const hotel = hotelsCatalog[0];
  const rate = hotel.rooms[0].rates[1] ?? hotel.rooms[0].rates[0];
  const selectedRooms: SelectedHotelRoom[] = [
    {
      roomId: hotel.rooms[0].id,
      roomName: hotel.rooms[0].name,
      rateId: rate.id,
      board: rate.board,
      refundable: rate.refundable,
      pricePerNight: rate.pricePerNight,
      quantity: 1,
    },
  ];
  const pricing = calculateHotelPricing({
    currency: hotel.currency,
    nights: 1,
    selectedRooms,
  });
  const sample: HotelBooking = {
    id: `hk-${code.toLowerCase()}`,
    code: code.toUpperCase(),
    sessionId: "demo-session",
    hotelId: hotel.id,
    hotelSlug: hotel.slug,
    hotelTitle: hotel.title,
    hotelImage: hotel.image,
    location: hotel.location,
    checkIn: "2026-11-08",
    checkOut: "2026-11-09",
    nights: 1,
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
    roomGuests: [
      {
        id: "r1",
        roomIndex: 0,
        title: "Mr",
        firstName: "Guest",
        lastName: "Traveler",
        isLead: true,
      },
    ],
    selectedRooms,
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
