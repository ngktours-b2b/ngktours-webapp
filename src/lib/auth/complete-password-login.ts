import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearMfaVerifiedState,
  createLoginOtpChallenge,
  markLoginOtpDelivery,
  markMfaVerified,
  requiresLoginOtp,
  sendLoginOtpEmail,
  setMfaChallengeCookie,
  type LoginPortal,
} from "@/lib/auth/login-mfa";
import type { Database } from "@/types/database.types";

export type PasswordLoginMfaResult =
  | { status: "authenticated" }
  | {
      status: "mfa_required";
      challengeId: string;
      email: string;
      emailDelivered: boolean;
      setupRevealCode?: string;
    }
  | { status: "mfa_email_failed"; error: string };

/**
 * After a successful password auth + role gate, either mark MFA satisfied
 * or start an email OTP challenge (default).
 */
export async function completePasswordLoginWithMfa(options: {
  supabase: SupabaseClient<Database>;
  userId: string;
  email: string;
  fullName: string;
  accessToken: string;
  portal: LoginPortal;
  nextPath: string;
}): Promise<PasswordLoginMfaResult> {
  const { data: profile } = await options.supabase
    .from("profiles")
    .select("mfa_enabled, mfa_bypass")
    .eq("id", options.userId)
    .maybeSingle();

  const mfaEnabled = profile?.mfa_enabled ?? true;
  const mfaBypass = profile?.mfa_bypass ?? false;

  if (!requiresLoginOtp({ mfaEnabled, mfaBypass })) {
    await markMfaVerified(options.userId, options.accessToken);
    return { status: "authenticated" };
  }

  const { challengeId, code } = await createLoginOtpChallenge({
    userId: options.userId,
    email: options.email,
    fullName: options.fullName,
    portal: options.portal,
    nextPath: options.nextPath,
  });

  const emailed = await sendLoginOtpEmail({
    email: options.email,
    fullName: options.fullName,
    code,
  });

  if (!emailed.ok) {
    await options.supabase.auth.signOut();
    await clearMfaVerifiedState(options.userId, options.accessToken);
    return { status: "mfa_email_failed", error: emailed.error };
  }

  await markLoginOtpDelivery(challengeId, {
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: emailed.emailDelivered ? undefined : code,
  });

  await setMfaChallengeCookie(challengeId);
  return {
    status: "mfa_required",
    challengeId,
    email: options.email,
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: emailed.emailDelivered ? undefined : code,
  };
}
