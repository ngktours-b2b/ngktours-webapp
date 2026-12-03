"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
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

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const isClient = useIsClient();
  const [items, setItems] = useState<CartItem[]>([]);
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  if (isClient && !hydrated) {
    setHydrated(true);
    setItems(loadCartItems());
    setPromoCode(loadSavedPromo());
  }

  const persistItems = useCallback((next: CartItem[]) => {
    setItems(next);
    saveCartItems(next);
  }, []);

  const addItem = useCallback(
    (item: CartItem) => {
      setItems((prev) => {
        const idx = prev.findIndex((x) => x.id === item.id);
        const next = idx >= 0 ? prev.map((x, i) => (i === idx ? item : x)) : [...prev, item];
        saveCartItems(next);
        return next;
      });
    },
    []
  );

  const removeItem = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.filter((x) => x.id !== id);
        saveCartItems(next);
        return next;
      });
    },
    []
  );

  const updateItemGuests = useCallback((id: string, field: "adults" | "children", delta: number) => {
    setItems((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id || !item.editableGuests) return item;
        const min = field === "adults" ? 1 : 0;
        const nextVal = Math.max(min, Math.min(20, item[field] + delta));
        return { ...item, [field]: nextVal };
      });
      saveCartItems(next);
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    persistItems([]);
    setPromoCode(null);
    savePromo(null);
  }, [persistItems]);

  const applyPromo = useCallback((code: string) => {
    const res = validatePromoCode(code);
    if (res.valid) {
      setPromoCode(res.normalized);
      savePromo(res.normalized);
    }
    return { valid: res.valid, message: res.message };
  }, []);

  const removePromo = useCallback(() => {
    setPromoCode(null);
    savePromo(null);
  }, []);

  const totals = useMemo(() => calculateCartTotals(items, promoCode), [items, promoCode]);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      count: items.length,
      promoCode,
      totals,
      hydrated,
      addItem,
      removeItem,
      updateItemGuests,
      clearCart,
      applyPromo,
      removePromo,
    }),
    [items, promoCode, totals, hydrated, addItem, removeItem, updateItemGuests, clearCart, applyPromo, removePromo]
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
