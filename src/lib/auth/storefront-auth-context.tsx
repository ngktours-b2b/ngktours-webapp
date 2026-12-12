"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getStorefrontSessionUserAction } from "@/app/(public)/login/actions";
import {
  applyServerSync,
  createInitialStorefrontSyncState,
  handleBrowserAuthEvent,
  type StorefrontSyncState,
} from "@/lib/auth/storefront-auth-reconciler";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { VerifiedStorefrontUser } from "@/types/rbac";

type StorefrontAuthContextValue = {
  user: VerifiedStorefrontUser | null;
  loading: boolean;
  setUser: (user: VerifiedStorefrontUser | null) => void;
  syncServerUser: (
    user: VerifiedStorefrontUser | null,
    checkedAuthUserId?: string | null,
  ) => void;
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
  const [user, setUserState] = useState<VerifiedStorefrontUser | null>(initialUser);
  const [loading, setLoading] = useState(false);

  const syncStateRef = useRef<StorefrontSyncState>(
    createInitialStorefrontSyncState(initialUser?.userId ?? null),
  );
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const setUser = useCallback((next: VerifiedStorefrontUser | null) => {
    syncStateRef.current = {
      status: "synced",
      storefrontUserId: next?.userId ?? null,
      checkedAuthUserId: next?.userId ?? null,
      pendingEvent: null,
    };
    setUserState(next);
  }, []);

  const refresh = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const run = (async () => {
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
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = run;
    return run;
  }, [setUser]);

  const syncServerUser = useCallback(
    (next: VerifiedStorefrontUser | null, checkedAuthUserId?: string | null) => {
      const { nextState, action } = applyServerSync(
        syncStateRef.current,
        next?.userId ?? null,
        checkedAuthUserId ?? next?.userId ?? null,
      );
      syncStateRef.current = nextState;

      if (action === "clear_user") {
        setUserState(null);
        return;
      }

      setUserState(next);

      if (action === "refresh") {
        void refresh();
      }
    },
    [refresh],
  );

  useEffect(() => {
    if (!getOptionalSupabasePublicEnv()) {
      return;
    }

    let cancelled = false;
    let subscription: { unsubscribe: () => void } | null = null;

    try {
      const supabase = createSupabaseBrowserClient();
      const authState = supabase.auth.onAuthStateChange((event, session) => {
        if (cancelled) return;
        const { nextState, action } = handleBrowserAuthEvent(
          syncStateRef.current,
          event,
          session?.user?.id ?? null,
        );
        syncStateRef.current = nextState;

        if (action === "clear_user") {
          setUserState(null);
          return;
        }
        if (action === "refresh") {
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
      syncServerUser,
      refresh,
    }),
    [user, loading, setUser, syncServerUser, refresh],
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
