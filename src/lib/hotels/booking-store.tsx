"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { HotelBooking, HotelBookingSession, PrimaryGuest } from "@/types/hotels";

const STORAGE_KEY = "ngk.hotels.bookingDraft";

export type HotelBookingDraft = {
  session: HotelBookingSession | null;
  primaryGuest: PrimaryGuest | null;
  lastBooking: HotelBooking | null;
};

type HotelBookingStoreValue = {
  draft: HotelBookingDraft;
  setSession: (session: HotelBookingSession | null) => void;
  setPrimaryGuest: (guest: PrimaryGuest | null) => void;
  setLastBooking: (booking: HotelBooking | null) => void;
  clearDraft: () => void;
};

const emptyDraft: HotelBookingDraft = {
  session: null,
  primaryGuest: null,
  lastBooking: null,
};

const HotelBookingStoreContext = createContext<HotelBookingStoreValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStorage(): HotelBookingDraft {
  if (typeof window === "undefined") return emptyDraft;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDraft;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyDraft;
    return {
      session: isRecord(parsed.session) ? (parsed.session as HotelBookingSession) : null,
      primaryGuest: isRecord(parsed.primaryGuest) ? (parsed.primaryGuest as PrimaryGuest) : null,
      lastBooking: isRecord(parsed.lastBooking) ? (parsed.lastBooking as HotelBooking) : null,
    };
  } catch {
    return emptyDraft;
  }
}

function writeStorage(draft: HotelBookingDraft) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    /* ignore quota or storage access errors */
  }
}

let cachedDraft: HotelBookingDraft = emptyDraft;
let initialized = false;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function ensureInitialized(): HotelBookingDraft {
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

function getSnapshot(): HotelBookingDraft {
  return ensureInitialized();
}

function getServerSnapshot(): HotelBookingDraft {
  return emptyDraft;
}

export function HotelsBookingProvider({ children }: { children: ReactNode }) {
  const draft = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const update = useCallback((patch: Partial<HotelBookingDraft>) => {
    const prev = ensureInitialized();
    const next: HotelBookingDraft = { ...prev, ...patch };
    cachedDraft = next;
    initialized = true;
    writeStorage(next);
    emitChange();
  }, []);

  const setSession = useCallback(
    (session: HotelBookingSession | null) => update({ session }),
    [update],
  );
  const setPrimaryGuest = useCallback(
    (primaryGuest: PrimaryGuest | null) => update({ primaryGuest }),
    [update],
  );
  const setLastBooking = useCallback(
    (lastBooking: HotelBooking | null) => update({ lastBooking }),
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
    <HotelBookingStoreContext.Provider value={value}>{children}</HotelBookingStoreContext.Provider>
  );
}

export function useHotelsBookingStore(): HotelBookingStoreValue {
  const ctx = useContext(HotelBookingStoreContext);
  if (!ctx) throw new Error("useHotelsBookingStore must be used within HotelsBookingProvider");
  return ctx;
}
