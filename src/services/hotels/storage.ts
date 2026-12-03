import type { HotelBooking, HotelBookingSession } from "@/types/hotels";

const SESSION_KEY = "ngk.hotels.sessions";
const BOOKING_KEY = "ngk.hotels.bookings";

function readMap<T>(key: string): Record<string, T> {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeMap<T>(key: string, value: Record<string, T>) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function saveSession(session: HotelBookingSession) {
  const all = readMap<HotelBookingSession>(SESSION_KEY);
  all[session.id] = session;
  writeMap(SESSION_KEY, all);
}

export function loadSession(id: string): HotelBookingSession | null {
  const all = readMap<HotelBookingSession>(SESSION_KEY);
  return all[id] ?? null;
}

export function saveBooking(booking: HotelBooking) {
  const all = readMap<HotelBooking>(BOOKING_KEY);
  all[booking.code] = booking;
  all[booking.id] = booking;
  writeMap(BOOKING_KEY, all);
}

export function loadBooking(code: string): HotelBooking | null {
  const all = readMap<HotelBooking>(BOOKING_KEY);
  return all[code] ?? all[code.toUpperCase()] ?? all[code.toLowerCase()] ?? null;
}
