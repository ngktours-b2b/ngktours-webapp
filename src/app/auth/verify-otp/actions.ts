"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  consumeOtpSendBudget,
  createLoginOtpChallenge,
  deleteLoginOtpChallenge,
  loadLoginOtpChallenge,
  markLoginOtpDelivery,
  markMfaVerified,
  otpCodesEqual,
  readMfaChallengeCookie,
  requestClientIp,
  saveLoginOtpChallenge,
  sendLoginOtpEmail,
  setMfaChallengeCookie,
} from "@/lib/auth/login-mfa";
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import { authRateLimitMessage, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VerifyOtpActionState = {
  error: string | null;
  message: string | null;
};

const MAX_ATTEMPTS = 5;

function portalHome(portal: string): string {
  if (portal === "cms") return "/cmsadmin/dashboard";
  if (portal === "admin") return "/admin/login";
  return "/";
}

export async function verifyLoginOtpAction(
  _prevState: VerifyOtpActionState,
  formData: FormData,
): Promise<VerifyOtpActionState> {
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:otp-verify:ip:${ip}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return { error: authRateLimitMessage(rate.retryAfterMs), message: null };
  }

  const codeRaw = formData.get("otpCode");
  const code =
    typeof codeRaw === "string" ? codeRaw.replace(/\D/g, "").slice(0, 6) : "";
  if (!/^\d{6}$/.test(code)) {
    return { error: "Enter the 6-digit verification code.", message: null };
  }

  const challengeId = (await readMfaChallengeCookie()) ?? "";
  if (!challengeId) {
    return {
      error: "Verification session expired. Please sign in again.",
      message: null,
    };
  }

  const challenge = await loadLoginOtpChallenge(challengeId);
  if (!challenge) {
    return {
      error: "Verification code expired. Please sign in again.",
      message: null,
    };
  }

  if (challenge.attempts >= MAX_ATTEMPTS) {
    await deleteLoginOtpChallenge(challengeId);
    return {
      error: "Too many invalid codes. Please sign in again.",
      message: null,
    };
  }

  if (!otpCodesEqual(challenge.codeHash, code)) {
    challenge.attempts += 1;
    await saveLoginOtpChallenge(challengeId, challenge);
    return {
      error:
        "Invalid verification code. Use the newest email code, or click Resend code.",
      message: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const accessToken = session?.access_token ?? null;
  if (!accessToken) {
    await deleteLoginOtpChallenge(challengeId);
    return {
      error: "Your sign-in session expired. Please sign in again.",
      message: null,
    };
  }

  // Cryptographically verify the exact bearer token against Supabase Auth
  // before trusting its identity or session_id claim for database MFA persistence.
  const {
    data: { user: verifiedUser },
    error: userError,
  } = await supabase.auth.getUser(accessToken);

  if (userError || !verifiedUser || verifiedUser.id !== challenge.userId) {
    await deleteLoginOtpChallenge(challengeId);
    return {
      error: "Your sign-in session expired. Please sign in again.",
      message: null,
    };
  }

  const recorded = await markMfaVerified(challenge.userId, accessToken, {
    method: "email_otp",
  });
  if (!recorded.ok) {
    await deleteLoginOtpChallenge(challengeId);
    return {
      error: recorded.error,
      message: null,
    };
  }
  await deleteLoginOtpChallenge(challengeId);

  const nextPath =
    challenge.portal === "storefront"
      ? resolveSafeReturnPath(challenge.nextPath)
      : challenge.nextPath || portalHome(challenge.portal);

  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function resendLoginOtpAction(
  _prev: VerifyOtpActionState,
  _formData?: FormData,
): Promise<VerifyOtpActionState> {
  void _prev;
  void _formData;
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:otp-resend:ip:${ip}`,
    limit: 5,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return { error: authRateLimitMessage(rate.retryAfterMs), message: null };
  }

  const challengeId = (await readMfaChallengeCookie()) ?? "";
  const challenge = challengeId ? await loadLoginOtpChallenge(challengeId) : null;
  if (!challenge) {
    return {
      error: "Verification session expired. Please sign in again.",
      message: null,
    };
  }

  const allowed = await consumeOtpSendBudget(challenge.userId);
  if (!allowed) {
    return {
      error: "Please wait before requesting another code.",
      message: null,
    };
  }

  const refreshed = await createLoginOtpChallenge({
    userId: challenge.userId,
    email: challenge.email,
    fullName: challenge.fullName,
    portal: challenge.portal,
    nextPath: challenge.nextPath,
  });

  const emailed = await sendLoginOtpEmail({
    email: challenge.email,
    fullName: challenge.fullName,
    code: refreshed.code,
  });
  if (!emailed.ok) {
    return { error: emailed.error, message: null };
  }

  await markLoginOtpDelivery(refreshed.challengeId, {
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: emailed.emailDelivered ? undefined : refreshed.code,
  });

  await deleteLoginOtpChallenge(challengeId);
  await setMfaChallengeCookie(refreshed.challengeId);

  return {
    error: null,
    message: emailed.emailDelivered
      ? "A new verification code was sent to your email."
      : "Email is still not configured. Refresh this page to see the new setup code.",
  };
}
