"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Booking, BookingSession, PrimaryGuest } from "@/types/tours";

const STORAGE_KEY = "ngk.tours.bookingDraft";

export type BookingDraft = {
  session: BookingSession | null;
  primaryGuest: PrimaryGuest | null;
  lastBooking: Booking | null;
};

type BookingStoreValue = {
  draft: BookingDraft;
  setSession: (session: BookingSession | null) => void;
  setPrimaryGuest: (guest: PrimaryGuest | null) => void;
  setLastBooking: (booking: Booking | null) => void;
  clearDraft: () => void;
};

const emptyDraft: BookingDraft = {
  session: null,
  primaryGuest: null,
  lastBooking: null,
};

const BookingStoreContext = createContext<BookingStoreValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStorage(): BookingDraft {
  if (typeof window === "undefined") return emptyDraft;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDraft;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyDraft;
    return {
      session: isRecord(parsed.session) ? (parsed.session as BookingSession) : null,
      primaryGuest: isRecord(parsed.primaryGuest) ? (parsed.primaryGuest as PrimaryGuest) : null,
      lastBooking: isRecord(parsed.lastBooking) ? (parsed.lastBooking as Booking) : null,
    };
  } catch {
    return emptyDraft;
  }
}

function writeStorage(draft: BookingDraft) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    /* ignore quota or storage access errors */
  }
}

let cachedDraft: BookingDraft = emptyDraft;
let initialized = false;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function ensureInitialized(): BookingDraft {
  if (typeof window === "undefined") return emptyDraft;
  if (!initialized) {
    cachedDraft = readStorage();
    initialized = true;
  }
  return cachedDraft;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): BookingDraft {
  return ensureInitialized();
}

function getServerSnapshot(): BookingDraft {
  return emptyDraft;
}

export function ToursBookingProvider({ children }: { children: ReactNode }) {
  const draft = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const update = useCallback((patch: Partial<BookingDraft>) => {
    const prev = ensureInitialized();
    const next: BookingDraft = { ...prev, ...patch };
    cachedDraft = next;
    initialized = true;
    writeStorage(next);
    emitChange();
  }, []);

  const setSession = useCallback(
    (session: BookingSession | null) => update({ session }),
    [update],
  );
  const setPrimaryGuest = useCallback(
    (primaryGuest: PrimaryGuest | null) => update({ primaryGuest }),
    [update],
  );
  const setLastBooking = useCallback(
    (lastBooking: Booking | null) => update({ lastBooking }),
    [update],
  );
  const clearDraft = useCallback(() => {
    cachedDraft = emptyDraft;
    initialized = true;
    writeStorage(emptyDraft);
    emitChange();
  }, []);

  const value = useMemo(
    () => ({ draft, setSession, setPrimaryGuest, setLastBooking, clearDraft }),
    [draft, setSession, setPrimaryGuest, setLastBooking, clearDraft],
  );

  return (
    <BookingStoreContext.Provider value={value}>{children}</BookingStoreContext.Provider>
  );
}

export function useToursBookingStore(): BookingStoreValue {
  const ctx = useContext(BookingStoreContext);
  if (!ctx) {
    throw new Error("useToursBookingStore must be used within ToursBookingProvider");
  }
  return ctx;
}
