"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PrimaryGuest, TransferBooking, TransferBookingSession } from "@/types/transfers";

const STORAGE_KEY = "ngk.transfers.bookingDraft";

export type TransferBookingDraft = {
  session: TransferBookingSession | null;
  primaryGuest: PrimaryGuest | null;
  lastBooking: TransferBooking | null;
};

type TransferBookingStoreValue = {
  draft: TransferBookingDraft;
  setSession: (session: TransferBookingSession | null) => void;
  setPrimaryGuest: (guest: PrimaryGuest | null) => void;
  setLastBooking: (booking: TransferBooking | null) => void;
  clearDraft: () => void;
};

const emptyDraft: TransferBookingDraft = {
  session: null,
  primaryGuest: null,
  lastBooking: null,
};

const TransferBookingStoreContext = createContext<TransferBookingStoreValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStorage(): TransferBookingDraft {
  if (typeof window === "undefined") return emptyDraft;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDraft;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyDraft;
    return {
      session: isRecord(parsed.session) ? (parsed.session as TransferBookingSession) : null,
      primaryGuest: isRecord(parsed.primaryGuest) ? (parsed.primaryGuest as PrimaryGuest) : null,
      lastBooking: isRecord(parsed.lastBooking) ? (parsed.lastBooking as TransferBooking) : null,
    };
  } catch {
    return emptyDraft;
  }
}

function writeStorage(draft: TransferBookingDraft) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    /* ignore quota or storage access errors */
  }
}

let cachedDraft: TransferBookingDraft = emptyDraft;
let initialized = false;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function ensureInitialized(): TransferBookingDraft {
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

function getSnapshot(): TransferBookingDraft {
  return ensureInitialized();
}

function getServerSnapshot(): TransferBookingDraft {
  return emptyDraft;
}

export function TransfersBookingProvider({ children }: { children: ReactNode }) {
  const draft = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const update = useCallback((patch: Partial<TransferBookingDraft>) => {
    const prev = ensureInitialized();
    const next: TransferBookingDraft = { ...prev, ...patch };
    cachedDraft = next;
    initialized = true;
    writeStorage(next);
    emitChange();
  }, []);

  const setSession = useCallback(
    (session: TransferBookingSession | null) => update({ session }),
    [update],
  );
  const setPrimaryGuest = useCallback(
    (primaryGuest: PrimaryGuest | null) => update({ primaryGuest }),
    [update],
  );
  const setLastBooking = useCallback(
    (lastBooking: TransferBooking | null) => update({ lastBooking }),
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
    <TransferBookingStoreContext.Provider value={value}>
      {children}
    </TransferBookingStoreContext.Provider>
  );
}

export function useTransfersBookingStore(): TransferBookingStoreValue {
  const ctx = useContext(TransferBookingStoreContext);
  if (!ctx) throw new Error("useTransfersBookingStore must be used within TransfersBookingProvider");
  return ctx;
}
