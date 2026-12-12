/**
 * Pure state-machine reconciler for `StorefrontAuthProvider` hydration.
 *
 * Eliminates the Suspense streaming race where Supabase's browser client emits
 * an initial `SIGNED_IN` event before `StorefrontAuthServerSync` finishes
 * streaming from the server, without blindly discarding real login, logout,
 * token-refresh, user-update, account-switching, or cross-tab events.
 *
 * Security note: `checkedAuthUserId` is NEVER used to authorize access. It only
 * identifies which cookie user the current SSR render already verified on the
 * server so mount-time `SIGNED_IN` does not fire a redundant POST.
 */

export type StorefrontSyncStatus = "pending" | "synced";

export type StorefrontPendingAuthEvent =
  | { type: "SIGNED_IN"; userId: string | null }
  | { type: "SIGNED_OUT" }
  | { type: "REFRESH" };

export type StorefrontSyncState = {
  status: StorefrontSyncStatus;
  /** Verified storefront-eligible user id (null for anonymous or CMS-only staff). */
  storefrontUserId: string | null;
  /** Verified Supabase Auth user id already checked during SSR (null for anonymous). */
  checkedAuthUserId: string | null;
  pendingEvent: StorefrontPendingAuthEvent | null;
};

export type ReconcileAction = "noop" | "clear_user" | "refresh";

export function createInitialStorefrontSyncState(
  initialUserId: string | null,
): StorefrontSyncState {
  if (initialUserId) {
    return {
      status: "synced",
      storefrontUserId: initialUserId,
      checkedAuthUserId: initialUserId,
      pendingEvent: null,
    };
  }
  return {
    status: "pending",
    storefrontUserId: null,
    checkedAuthUserId: null,
    pendingEvent: null,
  };
}

/**
 * Handles an incoming Supabase browser `onAuthStateChange` event.
 * - While `status === "pending"`, queues the event to reconcile once
 *   `StorefrontAuthServerSync` completes.
 * - Once `status === "synced"`, skips redundant `SIGNED_IN` only when the
 *   event user matches the user already checked by the server for this render.
 */
export function handleBrowserAuthEvent(
  state: StorefrontSyncState,
  event: string,
  sessionUserId: string | null,
): { nextState: StorefrontSyncState; action: ReconcileAction } {
  if (event === "SIGNED_OUT") {
    if (state.status === "pending") {
      return {
        nextState: {
          ...state,
          pendingEvent: { type: "SIGNED_OUT" },
        },
        action: "clear_user",
      };
    }
    return {
      nextState: {
        status: "synced",
        storefrontUserId: null,
        checkedAuthUserId: null,
        pendingEvent: null,
      },
      action: "clear_user",
    };
  }

  if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
    if (state.status === "pending") {
      return {
        nextState: {
          ...state,
          pendingEvent: { type: "REFRESH" },
        },
        action: "noop",
      };
    }
    return { nextState: state, action: "refresh" };
  }

  if (event === "SIGNED_IN") {
    if (state.status === "pending") {
      return {
        nextState: {
          ...state,
          pendingEvent: { type: "SIGNED_IN", userId: sessionUserId },
        },
        action: "noop",
      };
    }

    // Already server-synced: skip redundant POST only if this exact cookie user
    // was already checked by SSR (covers both approved storefront users AND
    // CMS-only staff whose SSR check legitimately yielded storefrontUser=null).
    if (sessionUserId !== null && sessionUserId === state.checkedAuthUserId) {
      return { nextState: state, action: "noop" };
    }

    return { nextState: state, action: "refresh" };
  }

  return { nextState: state, action: "noop" };
}

/**
 * Reconciles any browser auth event queued while SSR was streaming once
 * `StorefrontAuthServerSync` delivers the authoritative server result.
 */
export function applyServerSync(
  state: StorefrontSyncState,
  serverStorefrontUserId: string | null,
  serverCheckedAuthUserId: string | null,
): { nextState: StorefrontSyncState; action: ReconcileAction } {
  const pending = state.pendingEvent;
  const effectiveCheckedId = serverCheckedAuthUserId ?? serverStorefrontUserId;

  const syncedState: StorefrontSyncState = {
    status: "synced",
    storefrontUserId: serverStorefrontUserId,
    checkedAuthUserId: effectiveCheckedId,
    pendingEvent: null,
  };

  if (!pending) {
    return { nextState: syncedState, action: "noop" };
  }

  if (pending.type === "SIGNED_OUT") {
    return {
      nextState: {
        status: "synced",
        storefrontUserId: null,
        checkedAuthUserId: null,
        pendingEvent: null,
      },
      action: "clear_user",
    };
  }

  if (pending.type === "REFRESH") {
    return { nextState: syncedState, action: "refresh" };
  }

  // pending.type === "SIGNED_IN"
  if (pending.userId !== null && pending.userId === effectiveCheckedId) {
    return { nextState: syncedState, action: "noop" };
  }

  return { nextState: syncedState, action: "refresh" };
}
