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
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import {
  getCachedMfaVerifiedStorefrontUser,
  getVerifiedStorefrontUserContext,
} from "@/lib/auth/staff-auth";
import {
  clearB2bRegistrationChallenge,
  generateTemporaryAgentPassword,
  readB2bRegistrationChallenge,
  resendB2bRegistrationOtp,
  startB2bRegistrationOtp,
  startSuppressedB2bRegistrationOtp,
  verifyB2bRegistrationOtp,
} from "@/lib/auth/b2b-registration-otp";
import {
  B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
  buildPublicB2bRegistrationOtpStart,
  resolveB2bRegistrationStartMode,
} from "@/lib/auth/b2b-registration-policy";
import { sendB2bAgentRegistrationCompleteEmails } from "@/lib/email/b2b-agent-emails";
import {
  authRateLimitMessage,
  enforceRateLimit,
} from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  parseCompanyName,
  parseEmail,
  parseFullName,
  parsePassword,
  parsePhoneCountryCode,
  parsePhoneNumber,
} from "@/lib/validation/cms";
import type { VerifiedStorefrontUser } from "@/types/rbac";

export type StorefrontLoginActionState = {
  error: string | null;
  step: "password" | "otp";
  email: string | null;
  setupRevealCode: string | null;
  emailDelivered: boolean;
};

export type StorefrontRegisterActionState = {
  error: string | null;
  message: string | null;
  step: "form" | "otp" | "done";
  email: string | null;
  fullName: string | null;
  companyName: string | null;
  phoneCountryCode: string | null;
  phoneNumber: string | null;
  setupRevealCode: string | null;
  emailDelivered: boolean;
};

const GENERIC_LOGIN_ERROR =
  "Invalid email, password, or account permissions. TMS staff and B2B agent accounts only.";

function passwordState(
  error: string | null = null,
): StorefrontLoginActionState {
  return {
    error,
    step: "password",
    email: null,
    setupRevealCode: null,
    emailDelivered: true,
  };
}

/**
 * MFA-verified storefront identity for header/client sync.
 * Half-sessions (password OK, OTP pending) return null so the UI stays signed out.
 */
export async function getStorefrontSessionUserAction(): Promise<VerifiedStorefrontUser | null> {
  try {
    // Reuses request-scoped verified session (1× getUser(access_token)) +
    // authoritative auth_is_current_mfa_verified() + get_storefront_auth_context().
    return await getCachedMfaVerifiedStorefrontUser();
  } catch {
    return null;
  }
}

export async function signInStorefrontAction(
  _prevState: StorefrontLoginActionState,
  formData: FormData,
): Promise<StorefrontLoginActionState> {
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:storefront-login:ip:${ip}`,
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
    key: `auth:storefront-login:email:${emailRes.data}`,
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

  const storefrontUser = await getVerifiedStorefrontUserContext(supabase);
  if (!storefrontUser) {
    await supabase.auth.signOut();
    return passwordState(GENERIC_LOGIN_ERROR);
  }

  const nextPath = resolveSafeReturnPath(formData.get("next"));
  const mfa = await completePasswordLoginWithMfa({
    supabase,
    userId: storefrontUser.userId,
    email: storefrontUser.email,
    fullName: storefrontUser.fullName,
    accessToken: signInData.session.access_token,
    portal: "storefront",
    nextPath,
  });

  if (mfa.status === "mfa_email_failed") {
    return passwordState(mfa.error);
  }
  if (mfa.status === "mfa_required") {
    // Stay on /login — swap password fields for OTP boxes (same as CMS).
    return {
      error: null,
      step: "otp",
      email: mfa.email,
      setupRevealCode: mfa.setupRevealCode ?? null,
      emailDelivered: mfa.emailDelivered,
    };
  }

  revalidatePath("/", "layout");
  redirect(nextPath);
}

function registerFormState(
  overrides: Partial<StorefrontRegisterActionState> = {},
): StorefrontRegisterActionState {
  return {
    error: null,
    message: null,
    step: "form",
    email: null,
    fullName: null,
    companyName: null,
    phoneCountryCode: null,
    phoneNumber: null,
    setupRevealCode: null,
    emailDelivered: true,
    ...overrides,
  };
}

/** Step 1: validate registration details and email an OTP. */
export async function registerStorefrontAgentAction(
  _prevState: StorefrontRegisterActionState,
  formData: FormData,
): Promise<StorefrontRegisterActionState> {
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:storefront-register:ip:${ip}`,
    limit: 5,
    windowMs: 60 * 60_000,
  });
  if (!rate.allowed) {
    return registerFormState({ error: authRateLimitMessage(rate.retryAfterMs) });
  }

  const fullNameRes = parseFullName(formData.get("fullName"));
  if (!fullNameRes.ok) return registerFormState({ error: fullNameRes.error });

  const companyRes = parseCompanyName(formData.get("companyName"));
  if (!companyRes.ok) return registerFormState({ error: companyRes.error });

  const phoneCodeRes = parsePhoneCountryCode(formData.get("phoneCountryCode"));
  if (!phoneCodeRes.ok) return registerFormState({ error: phoneCodeRes.error });

  const phoneRes = parsePhoneNumber(formData.get("phoneNumber"));
  if (!phoneRes.ok) return registerFormState({ error: phoneRes.error });

  const emailRes = parseEmail(formData.get("email"));
  if (!emailRes.ok) return registerFormState({ error: emailRes.error });

  const emailRate = await enforceRateLimit({
    key: `auth:storefront-register:email:${emailRes.data}`,
    limit: 5,
    windowMs: 60 * 60_000,
  });
  if (!emailRate.allowed) {
    return registerFormState({ error: authRateLimitMessage(emailRate.retryAfterMs) });
  }

  const draft = {
    fullName: fullNameRes.data,
    companyName: companyRes.data,
    phoneCountryCode: phoneCodeRes.data,
    phoneNumber: phoneRes.data,
    email: emailRes.data,
  };

  // Existence check is server-only. Public response must be identical for
  // new and existing emails (anti-enumeration).
  const adminClient = createSupabaseAdminClient();
  const { data: existingProfile } = await adminClient
    .from("profiles")
    .select("id")
    .eq("email", emailRes.data)
    .maybeSingle();

  const startMode = resolveB2bRegistrationStartMode(Boolean(existingProfile));
  const started =
    startMode === "suppress_existing"
      ? await startSuppressedB2bRegistrationOtp(draft)
      : await startB2bRegistrationOtp(draft);

  if (!started.ok) {
    return registerFormState({ error: started.error });
  }

  return registerFormState(
    buildPublicB2bRegistrationOtpStart({
      email: started.email,
      fullName: draft.fullName,
      companyName: draft.companyName,
      phoneCountryCode: draft.phoneCountryCode,
      phoneNumber: draft.phoneNumber,
      emailDelivered: started.emailDelivered,
      setupRevealCode: started.setupRevealCode,
    }),
  );
}

function otpStepFromChallenge(
  overrides: Partial<StorefrontRegisterActionState> = {},
): StorefrontRegisterActionState {
  return registerFormState({
    step: "otp",
    ...overrides,
  });
}

/** Step 2: verify OTP and create the invited B2B agent account. */
export async function verifyStorefrontRegisterOtpAction(
  _prevState: StorefrontRegisterActionState,
  formData: FormData,
): Promise<StorefrontRegisterActionState> {
  const challenge = await readB2bRegistrationChallenge();
  const challengeFields = challenge
    ? {
        email: challenge.email,
        fullName: challenge.fullName,
        companyName: challenge.companyName,
        phoneCountryCode: challenge.phoneCountryCode,
        phoneNumber: challenge.phoneNumber,
        emailDelivered: challenge.emailDelivered,
        setupRevealCode: challenge.setupRevealCode ?? null,
      }
    : {};

  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:storefront-register-otp:ip:${ip}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return otpStepFromChallenge({
      ...challengeFields,
      error: authRateLimitMessage(rate.retryAfterMs),
    });
  }

  const otpRaw = formData.get("otpCode");
  const otpCode = typeof otpRaw === "string" ? otpRaw : "";
  const verified = await verifyB2bRegistrationOtp(otpCode);
  if (!verified.ok) {
    const still = await readB2bRegistrationChallenge();
    return otpStepFromChallenge({
      email: still?.email ?? challengeFields.email ?? null,
      fullName: still?.fullName ?? challengeFields.fullName ?? null,
      companyName: still?.companyName ?? challengeFields.companyName ?? null,
      phoneCountryCode:
        still?.phoneCountryCode ?? challengeFields.phoneCountryCode ?? null,
      phoneNumber: still?.phoneNumber ?? challengeFields.phoneNumber ?? null,
      emailDelivered: still?.emailDelivered ?? challengeFields.emailDelivered ?? true,
      setupRevealCode: still?.setupRevealCode ?? challengeFields.setupRevealCode ?? null,
      error: verified.error,
    });
  }

  const draft = verified.draft;
  const adminClient = createSupabaseAdminClient();

  // Race / orphan-auth defense: never create a second account, and never
  // surface uniqueness errors that would confirm the email exists.
  const { data: existingAfterOtp } = await adminClient
    .from("profiles")
    .select("id")
    .eq("email", draft.email)
    .maybeSingle();
  if (existingAfterOtp) {
    return registerFormState({
      error: B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
    });
  }

  const temporaryPassword = generateTemporaryAgentPassword();

  const { data: createdAuth, error: authError } = await adminClient.auth.admin.createUser({
    email: draft.email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: {
      full_name: draft.fullName,
      company_name: draft.companyName,
      phone_country_code: draft.phoneCountryCode,
      phone_number: draft.phoneNumber,
    },
  });

  if (authError || !createdAuth.user) {
    return registerFormState({
      error: B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
    });
  }

  const newUserId = createdAuth.user.id;
  const { error: rpcError } = await adminClient.rpc("self_register_b2b_agent", {
    p_user_id: newUserId,
    p_full_name: draft.fullName,
    p_company_name: draft.companyName,
    p_phone_country_code: draft.phoneCountryCode,
    p_phone_number: draft.phoneNumber,
  });

  if (rpcError) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return registerFormState({
      error: B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
    });
  }

  await sendB2bAgentRegistrationCompleteEmails({
    agentName: draft.fullName,
    agentEmail: draft.email,
    companyName: draft.companyName,
    phoneCountryCode: draft.phoneCountryCode,
    phoneNumber: draft.phoneNumber,
  });

  return registerFormState({
    step: "done",
    email: draft.email,
    fullName: draft.fullName,
    companyName: draft.companyName,
    phoneCountryCode: draft.phoneCountryCode,
    phoneNumber: draft.phoneNumber,
    message:
      "Registration complete. Your email is verified and your B2B agent application is now waiting for NGK admin approval. You will be notified when your account is activated.",
  });
}

export async function resendStorefrontRegisterOtpAction(
  prevState: StorefrontRegisterActionState,
  formData: FormData,
): Promise<StorefrontRegisterActionState> {
  void prevState;
  void formData;
  const existing = await readB2bRegistrationChallenge();
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:storefront-register-resend:ip:${ip}`,
    limit: 5,
    windowMs: 60 * 60_000,
  });
  if (!rate.allowed) {
    return otpStepFromChallenge({
      email: existing?.email ?? null,
      fullName: existing?.fullName ?? null,
      companyName: existing?.companyName ?? null,
      phoneCountryCode: existing?.phoneCountryCode ?? null,
      phoneNumber: existing?.phoneNumber ?? null,
      error: authRateLimitMessage(rate.retryAfterMs),
    });
  }

  const resent = await resendB2bRegistrationOtp();
  if (!resent.ok) {
    return otpStepFromChallenge({
      email: existing?.email ?? null,
      fullName: existing?.fullName ?? null,
      companyName: existing?.companyName ?? null,
      phoneCountryCode: existing?.phoneCountryCode ?? null,
      phoneNumber: existing?.phoneNumber ?? null,
      error: resent.error,
    });
  }

  const refreshed = await readB2bRegistrationChallenge();
  const publicStart = buildPublicB2bRegistrationOtpStart({
    email: resent.email,
    fullName: refreshed?.fullName ?? existing?.fullName ?? "",
    companyName: refreshed?.companyName ?? existing?.companyName ?? "",
    phoneCountryCode:
      refreshed?.phoneCountryCode ?? existing?.phoneCountryCode ?? "",
    phoneNumber: refreshed?.phoneNumber ?? existing?.phoneNumber ?? "",
    emailDelivered: resent.emailDelivered,
    setupRevealCode: resent.setupRevealCode,
  });
  return otpStepFromChallenge({
    ...publicStart,
    message: resent.emailDelivered
      ? `A new code was sent to ${resent.email}.`
      : publicStart.message,
  });
}

export async function clearStorefrontRegisterChallengeAction(): Promise<void> {
  await clearB2bRegistrationChallenge();
}

export async function signOutStorefrontAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  const verifiedUser = accessToken
    ? (await supabase.auth.getUser(accessToken)).data.user
    : null;
  await clearMfaVerifiedState(verifiedUser?.id, accessToken, {
    revokeAllSessions: true,
    supabase,
  });
  await supabase.auth.signOut({ scope: "global" });
  await clearMfaVerifiedState();
  revalidatePath("/", "layout");
  redirect("/");
}

/**
 * Clears an incomplete MFA half-session (password OK, OTP not finished).
 * Called from the login client on a real browser refresh so OTP UI does not stick.
 */
export async function clearStorefrontHalfSessionAction(): Promise<void> {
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
