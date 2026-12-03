import type { Booking, BookingSession } from "@/types/tours";

const SESSION_KEY = "ngk.tours.sessions";
const BOOKING_KEY = "ngk.tours.bookings";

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

export function saveSession(session: BookingSession) {
  const all = readMap<BookingSession>(SESSION_KEY);
  all[session.id] = session;
  writeMap(SESSION_KEY, all);
}

export function loadSession(id: string): BookingSession | null {
  const all = readMap<BookingSession>(SESSION_KEY);
  return all[id] ?? null;
}

export function saveBooking(booking: Booking) {
  const all = readMap<Booking>(BOOKING_KEY);
  all[booking.code] = booking;
  all[booking.id] = booking;
  writeMap(BOOKING_KEY, all);
}

export function loadBooking(code: string): Booking | null {
  const all = readMap<Booking>(BOOKING_KEY);
  return all[code] ?? all[code.toUpperCase()] ?? all[code.toLowerCase()] ?? null;
}
