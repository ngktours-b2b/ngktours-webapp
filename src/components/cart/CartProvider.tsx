"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useIsClient } from "@/lib/use-is-client";
import { calculateCartTotals, validatePromoCode } from "@/services/cart/checkout";
import { loadCartItems, loadSavedPromo, saveCartItems, savePromo } from "@/services/cart/storage";
import type { CartItem, CartTotals } from "@/types/cart";

type CartContextValue = {
  items: CartItem[];
  count: number;
  promoCode: string | null;
  totals: CartTotals;
  hydrated: boolean;
  addItem: (item: CartItem) => void;
  removeItem: (id: string) => void;
  updateItemGuests: (id: string, field: "adults" | "children", delta: number) => void;
  clearCart: () => void;
  applyPromo: (code: string) => { valid: boolean; message: string };
  removePromo: () => void;
};

type CartStoreState = {
  items: CartItem[];
  promoCode: string | null;
};

const EMPTY_STATE: CartStoreState = {
  items: [],
  promoCode: null,
};

let cachedState: CartStoreState = EMPTY_STATE;
let initialized = false;
const listeners = new Set<() => void>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function ensureInitialized(): CartStoreState {
  if (typeof window === "undefined") return EMPTY_STATE;
  if (!initialized) {
    cachedState = {
      items: loadCartItems(),
      promoCode: loadSavedPromo(),
    };
    initialized = true;
  }
  return cachedState;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CartStoreState {
  return ensureInitialized();
}

function getServerSnapshot(): CartStoreState {
  return EMPTY_STATE;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const hydrated = useIsClient();
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setStoreItems = useCallback((updater: (prev: CartItem[]) => CartItem[]) => {
    const prev = ensureInitialized();
    const nextItems = updater(prev.items);
    cachedState = { ...prev, items: nextItems };
    initialized = true;
    saveCartItems(nextItems);
    emitChange();
  }, []);

  const addItem = useCallback(
    (item: CartItem) => {
      setStoreItems((prev) => {
        const idx = prev.findIndex((x) => x.id === item.id);
        return idx >= 0 ? prev.map((x, i) => (i === idx ? item : x)) : [...prev, item];
      });
    },
    [setStoreItems],
  );

  const removeItem = useCallback(
    (id: string) => {
      setStoreItems((prev) => prev.filter((x) => x.id !== id));
    },
    [setStoreItems],
  );

  const updateItemGuests = useCallback(
    (id: string, field: "adults" | "children", delta: number) => {
      setStoreItems((prev) =>
        prev.map((item) => {
          if (item.id !== id || !item.editableGuests) return item;
          const min = field === "adults" ? 1 : 0;
          const nextVal = Math.max(min, Math.min(20, item[field] + delta));
          return { ...item, [field]: nextVal };
        }),
      );
    },
    [setStoreItems],
  );

  const clearCart = useCallback(() => {
    cachedState = { items: [], promoCode: null };
    initialized = true;
    saveCartItems([]);
    savePromo(null);
    emitChange();
  }, []);

  const applyPromo = useCallback((code: string) => {
    const res = validatePromoCode(code);
    if (res.valid) {
      const prev = ensureInitialized();
      cachedState = { ...prev, promoCode: res.normalized };
      initialized = true;
      savePromo(res.normalized);
      emitChange();
    }
    return { valid: res.valid, message: res.message };
  }, []);

  const removePromo = useCallback(() => {
    const prev = ensureInitialized();
    cachedState = { ...prev, promoCode: null };
    initialized = true;
    savePromo(null);
    emitChange();
  }, []);

  const totals = useMemo(
    () => calculateCartTotals(state.items, state.promoCode),
    [state.items, state.promoCode],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items: state.items,
      count: state.items.length,
      promoCode: state.promoCode,
      totals,
      hydrated,
      addItem,
      removeItem,
      updateItemGuests,
      clearCart,
      applyPromo,
      removePromo,
    }),
    [
      state.items,
      state.promoCode,
      totals,
      hydrated,
      addItem,
      removeItem,
      updateItemGuests,
      clearCart,
      applyPromo,
      removePromo,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used inside CartProvider");
  }
  return ctx;
}
