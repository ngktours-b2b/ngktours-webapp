import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isMfaVerifiedForSession,
  requiresLoginOtp,
  type MfaProfileFlags,
} from "@/lib/auth/login-mfa";
import type { Database } from "@/types/database.types";

/**
 * Returns true when the current session may proceed past MFA.
 * Missing MFA columns (pre-patch DB) default to MFA required.
 */
export async function assertMfaSatisfied(
  supabase: SupabaseClient<Database>,
): Promise<{ ok: true } | { ok: false; reason: "unauthenticated" | "mfa_required" }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user || !session.access_token) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("mfa_enabled, mfa_bypass")
    .eq("id", session.user.id)
    .maybeSingle();

  const flags: MfaProfileFlags = {
    mfaEnabled: profile?.mfa_enabled ?? true,
    mfaBypass: profile?.mfa_bypass ?? false,
  };

  if (!requiresLoginOtp(flags)) {
    return { ok: true };
  }

  const verified = await isMfaVerifiedForSession(session.user.id, session.access_token);
  if (!verified) {
    return { ok: false, reason: "mfa_required" };
  }

  return { ok: true };
}
