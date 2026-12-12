import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearMfaVerifiedState,
  createLoginOtpChallenge,
  loadProfileMfaPolicy,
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
 * (strictly for explicitly authorized staff with mfa_bypass = true and an active
 * staff/system role) or start an email OTP challenge (always mandatory for agents).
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
  // Cryptographically verify the exact access token against Supabase Auth
  // before relying on its session_id or issuing MFA state.
  const {
    data: { user: verifiedUser },
    error: userError,
  } = await options.supabase.auth.getUser(options.accessToken);

  if (userError || !verifiedUser || verifiedUser.id !== options.userId) {
    await clearMfaVerifiedState(options.userId, options.accessToken, {
      supabase: options.supabase,
    });
    await options.supabase.auth.signOut();
    return {
      status: "mfa_email_failed",
      error: "Unable to verify your sign-in session. Please sign in again.",
    };
  }

  const policy = await loadProfileMfaPolicy(options.supabase, options.userId);

  if (!requiresLoginOtp(policy)) {
    const recorded = await markMfaVerified(options.userId, options.accessToken, {
      method: "mfa_bypass",
    });
    if (!recorded.ok) {
      await clearMfaVerifiedState(options.userId, options.accessToken, {
        supabase: options.supabase,
      });
      await options.supabase.auth.signOut();
      return { status: "mfa_email_failed", error: recorded.error };
    }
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
    await clearMfaVerifiedState(options.userId, options.accessToken, {
      supabase: options.supabase,
    });
    await options.supabase.auth.signOut();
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
