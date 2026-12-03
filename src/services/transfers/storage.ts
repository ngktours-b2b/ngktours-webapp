import type { TransferBooking, TransferBookingSession } from "@/types/transfers";

const SESSION_KEY = "ngk.transfers.sessions";
const BOOKING_KEY = "ngk.transfers.bookings";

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

export function saveSession(session: TransferBookingSession) {
  const all = readMap<TransferBookingSession>(SESSION_KEY);
  all[session.id] = session;
  writeMap(SESSION_KEY, all);
}

export function loadSession(id: string): TransferBookingSession | null {
  const all = readMap<TransferBookingSession>(SESSION_KEY);
  return all[id] ?? null;
}

export function saveBooking(booking: TransferBooking) {
  const all = readMap<TransferBooking>(BOOKING_KEY);
  all[booking.code] = booking;
  all[booking.id] = booking;
  writeMap(BOOKING_KEY, all);
}

export function loadBooking(code: string): TransferBooking | null {
  const all = readMap<TransferBooking>(BOOKING_KEY);
  return all[code] ?? all[code.toUpperCase()] ?? all[code.toLowerCase()] ?? null;
}
