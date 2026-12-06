"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getStorefrontSessionUserAction } from "@/app/(public)/login/actions";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { VerifiedStorefrontUser } from "@/types/rbac";

type StorefrontAuthContextValue = {
  user: VerifiedStorefrontUser | null;
  loading: boolean;
  setUser: (user: VerifiedStorefrontUser | null) => void;
  refresh: () => Promise<void>;
};

const StorefrontAuthContext = createContext<StorefrontAuthContextValue | null>(null);

type StorefrontAuthProviderProps = {
  initialUser: VerifiedStorefrontUser | null;
  children: ReactNode;
};

export function StorefrontAuthProvider({
  initialUser,
  children,
}: StorefrontAuthProviderProps) {
  const [user, setUser] = useState<VerifiedStorefrontUser | null>(initialUser);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      if (!getOptionalSupabasePublicEnv()) {
        setUser(null);
        return;
      }
      // Server action enforces MFA — password-only half-sessions stay signed out.
      const next = await getStorefrontSessionUserAction();
      setUser(next);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!getOptionalSupabasePublicEnv()) {
      return;
    }

    let cancelled = false;
    let subscription: { unsubscribe: () => void } | null = null;

    try {
      const supabase = createSupabaseBrowserClient();
      const authState = supabase.auth.onAuthStateChange((event) => {
        if (cancelled) return;
        if (event === "SIGNED_OUT") {
          setUser(null);
          return;
        }
        // SIGNED_IN can fire after password and before OTP — refresh via MFA gate.
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          void refresh();
        }
      });
      subscription = authState.data.subscription;
    } catch {
      // Missing/invalid public Supabase env — keep initialUser and skip live auth sync.
    }

    return () => {
      cancelled = true;
      subscription?.unsubscribe();
    };
  }, [refresh]);

  const value = useMemo(
    () => ({
      user,
      loading,
      setUser,
      refresh,
    }),
    [user, loading, refresh],
  );

  return (
    <StorefrontAuthContext.Provider value={value}>{children}</StorefrontAuthContext.Provider>
  );
}

export function useStorefrontAuth(): StorefrontAuthContextValue {
  const ctx = useContext(StorefrontAuthContext);
  if (!ctx) {
    throw new Error("useStorefrontAuth must be used within StorefrontAuthProvider");
  }
  return ctx;
}
