import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import {
  isMfaVerifiedForSession,
  isMissingMfaRpcError,
  loadProfileMfaPolicy,
  requiresLoginOtp,
} from "@/lib/auth/login-mfa";
import {
  getCachedSupabaseServerClient,
  getCachedVerifiedAuthSession,
} from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

export type MfaGateResult =
  | { ok: true }
  | { ok: false; reason: "unauthenticated" | "mfa_required" };

async function verifyMfaForVerifiedUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  accessToken: string,
): Promise<MfaGateResult> {
  // Authoritative DB check: cannot be forged by cookies, headers, or metadata
  const { data: dbMfaVerified, error: dbMfaError } = await supabase.rpc(
    "auth_is_current_mfa_verified",
  );

  if (!dbMfaError) {
    return dbMfaVerified === true
      ? { ok: true }
      : { ok: false, reason: "mfa_required" };
  }

  // Only fall back to cookie/KV verification if the DB patch RPC is not applied yet
  if (!isMissingMfaRpcError(dbMfaError)) {
    return { ok: false, reason: "mfa_required" };
  }

  const policy = await loadProfileMfaPolicy(supabase, userId);

  if (!requiresLoginOtp(policy)) {
    return { ok: true };
  }

  const verified = await isMfaVerifiedForSession(userId, accessToken);
  if (!verified) {
    return { ok: false, reason: "mfa_required" };
  }

  return { ok: true };
}

/**
 * Returns `{ ok: true }` when the authenticated session has satisfied MFA.
 *
 * Post-patch (authoritative): verifies the exact access token with Supabase Auth
 * (`supabase.auth.getUser(session.access_token)`) and checks PostgreSQL via
 * `auth_is_current_mfa_verified()` (accepting native Supabase `aal2` OR an
 * active, unrevoked, unexpired `public.user_mfa_sessions` row bound to the
 * verified JWT's `session_id` + `auth.uid()`).
 *
 * Pre-patch fallback: when `auth_is_current_mfa_verified()` is not yet present
 * in the database (`42883` / `PGRST202`), enforces the strict staff-only
 * `requiresLoginOtp(policy)` rule + session-bound cookie/KV verification.
 */
export async function assertMfaSatisfied(
  supabase: SupabaseClient<Database>,
): Promise<MfaGateResult> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return { ok: false, reason: "unauthenticated" };
  }

  // Verify the exact access token signature and identity against Supabase Auth
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(session.access_token);

  if (userError || !user) {
    return { ok: false, reason: "unauthenticated" };
  }

  return verifyMfaForVerifiedUser(supabase, user.id, session.access_token);
}

/**
 * Request-memoized MFA check for Server Components (layouts + pages).
 * Reuses `getCachedVerifiedAuthSession()` and `getCachedSupabaseServerClient()`
 * so a single server render never repeats `getUser()` or
 * `auth_is_current_mfa_verified()` across layout and child Server Components.
 *
 * Strictly request-scoped via React `cache()`. Independent Server Actions and
 * Route Handlers must continue calling `assertMfaSatisfied(supabase)`.
 */
export const getCachedMfaSatisfied = cache(async (): Promise<MfaGateResult> => {
  const { user, accessToken } = await getCachedVerifiedAuthSession();
  if (!user || !accessToken) {
    return { ok: false, reason: "unauthenticated" };
  }
  const supabase = await getCachedSupabaseServerClient();
  return verifyMfaForVerifiedUser(supabase, user.id, accessToken);
});
