"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { completePasswordLoginWithMfa } from "@/lib/auth/complete-password-login";
import {
  clearMfaVerifiedState,
  isMfaVerifiedForSession,
  loadProfileMfaPolicy,
  requestClientIp,
  requiresLoginOtp,
} from "@/lib/auth/login-mfa";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { authRateLimitMessage, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseEmail, parsePassword } from "@/lib/validation/cms";

export type CmsLoginActionState = {
  error: string | null;
  step: "password" | "otp";
  email: string | null;
  setupRevealCode: string | null;
  emailDelivered: boolean;
};

const GENERIC_LOGIN_ERROR = "Invalid email, password, or account permissions.";

function passwordState(
  error: string | null = null,
): CmsLoginActionState {
  return {
    error,
    step: "password",
    email: null,
    setupRevealCode: null,
    emailDelivered: true,
  };
}

export async function signInCmsAction(
  _prevState: CmsLoginActionState,
  formData: FormData,
): Promise<CmsLoginActionState> {
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:cms-login:ip:${ip}`,
    limit: 10,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return passwordState(authRateLimitMessage(rate.retryAfterMs));
  }

  const emailRes = parseEmail(formData.get("email"));
  const passwordRes = parsePassword(formData.get("password"));

  if (!emailRes.ok || !passwordRes.ok) {
    return passwordState("Please enter a valid email address and password.");
  }

  const emailRate = await enforceRateLimit({
    key: `auth:cms-login:email:${emailRes.data}`,
    limit: 8,
    windowMs: 60_000,
  });
  if (!emailRate.allowed) {
    return passwordState(authRateLimitMessage(emailRate.retryAfterMs));
  }

  const supabase = await createSupabaseServerClient();

  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
    email: emailRes.data,
    password: passwordRes.data,
  });

  if (signInError || !signInData.session || !signInData.user) {
    return passwordState(GENERIC_LOGIN_ERROR);
  }

  const staffContext = await getVerifiedCmsContext(supabase);
  if (!staffContext) {
    await supabase.auth.signOut();
    return passwordState(GENERIC_LOGIN_ERROR);
  }

  const mfa = await completePasswordLoginWithMfa({
    supabase,
    userId: staffContext.userId,
    email: staffContext.email,
    fullName: staffContext.fullName,
    accessToken: signInData.session.access_token,
    portal: "cms",
    nextPath: "/cmsadmin/dashboard",
  });

  if (mfa.status === "mfa_email_failed") {
    return passwordState(mfa.error);
  }
  if (mfa.status === "mfa_required") {
    // Stay on /cmsadmin — swap password fields for OTP boxes in the same chrome.
    return {
      error: null,
      step: "otp",
      email: mfa.email,
      setupRevealCode: mfa.setupRevealCode ?? null,
      emailDelivered: mfa.emailDelivered,
    };
  }

  revalidatePath("/cmsadmin/dashboard");
  redirect("/cmsadmin/dashboard");
}

export async function signOutCmsAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  const verifiedUser = accessToken
    ? (await supabase.auth.getUser(accessToken)).data.user
    : null;
  // Clear MFA/challenge cookies and revoke DB MFA sessions first, then end the
  // Supabase session so the login page does not treat a lingering session as "OTP required".
  await clearMfaVerifiedState(verifiedUser?.id, accessToken, {
    revokeAllSessions: true,
    supabase,
  });
  await supabase.auth.signOut({ scope: "global" });
  await clearMfaVerifiedState();
  revalidatePath("/cmsadmin");
  revalidatePath("/cmsadmin/dashboard");
  redirect("/cmsadmin");
}

/**
 * Clears an incomplete MFA half-session (password OK, OTP not finished).
 * Called from the login client on a real browser refresh so OTP UI does not stick.
 */
export async function clearCmsHalfSessionAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  if (!accessToken) {
    await clearMfaVerifiedState();
    return;
  }

  const {
    data: { user: verifiedUser },
  } = await supabase.auth.getUser(accessToken);
  if (!verifiedUser) {
    await clearMfaVerifiedState();
    return;
  }

  const policy = await loadProfileMfaPolicy(supabase, verifiedUser.id);
  if (!requiresLoginOtp(policy)) {
    return;
  }

  // Only clear when MFA is still outstanding (do not sign out fully verified users).
  const verified = await isMfaVerifiedForSession(
    verifiedUser.id,
    accessToken,
  );
  if (verified) return;

  await clearMfaVerifiedState(verifiedUser.id, accessToken, {
    revokeAllSessions: true,
    supabase,
  });
  await supabase.auth.signOut({ scope: "global" });
  await clearMfaVerifiedState();
}
