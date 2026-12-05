"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { completePasswordLoginWithMfa } from "@/lib/auth/complete-password-login";
import { clearMfaVerifiedState } from "@/lib/auth/login-mfa";
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
import { sendEmail } from "@/lib/email/send-email";
import {
  authRateLimitMessage,
  enforceRateLimit,
} from "@/lib/security/rate-limit";
import { requestClientIp } from "@/lib/auth/login-mfa";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapSafeAdminError,
  parseEmail,
  parseFullName,
  parsePassword,
} from "@/lib/validation/cms";

export type StorefrontLoginActionState = {
  error: string | null;
};

export type StorefrontRegisterActionState = {
  error: string | null;
  message: string | null;
};

const GENERIC_LOGIN_ERROR =
  "Invalid email, password, or account permissions. TMS staff and B2B agent accounts only.";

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
    return { error: authRateLimitMessage(rate.retryAfterMs) };
  }

  const emailRes = parseEmail(formData.get("email"));
  const passwordRes = parsePassword(formData.get("password"));

  if (!emailRes.ok || !passwordRes.ok) {
    return { error: "Please enter a valid email address and password." };
  }

  const emailRate = await enforceRateLimit({
    key: `auth:storefront-login:email:${emailRes.data}`,
    limit: 8,
    windowMs: 60_000,
  });
  if (!emailRate.allowed) {
    return { error: authRateLimitMessage(emailRate.retryAfterMs) };
  }

  const supabase = await createSupabaseServerClient();

  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
    email: emailRes.data,
    password: passwordRes.data,
  });

  if (signInError || !signInData.session || !signInData.user) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  const storefrontUser = await getVerifiedStorefrontUserContext(supabase);
  if (!storefrontUser) {
    await supabase.auth.signOut();
    return { error: GENERIC_LOGIN_ERROR };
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
    return { error: mfa.error };
  }
  if (mfa.status === "mfa_required") {
    redirect("/auth/verify-otp/ensure");
  }

  revalidatePath("/", "layout");
  redirect(nextPath);
}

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
    return { error: authRateLimitMessage(rate.retryAfterMs), message: null };
  }

  const fullNameRes = parseFullName(formData.get("fullName"));
  if (!fullNameRes.ok) return { error: fullNameRes.error, message: null };

  const emailRes = parseEmail(formData.get("email"));
  if (!emailRes.ok) return { error: emailRes.error, message: null };

  const passwordRes = parsePassword(formData.get("password"), { requirePolicy: true });
  if (!passwordRes.ok) return { error: passwordRes.error, message: null };

  const confirmRaw = formData.get("confirmPassword");
  const confirmPassword = typeof confirmRaw === "string" ? confirmRaw : "";
  if (passwordRes.data !== confirmPassword) {
    return { error: "Passwords do not match.", message: null };
  }

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || "http://localhost:3000";

  const adminClient = createSupabaseAdminClient();
  const { data: createdAuth, error: authError } = await adminClient.auth.admin.createUser({
    email: emailRes.data,
    password: passwordRes.data,
    email_confirm: false,
    user_metadata: { full_name: fullNameRes.data },
  });

  if (authError || !createdAuth.user) {
    return {
      error: mapSafeAdminError(authError, "Unable to create your account. Please try again."),
      message: null,
    };
  }

  const newUserId = createdAuth.user.id;

  const { error: rpcError } = await adminClient.rpc("self_register_b2b_agent", {
    p_user_id: newUserId,
    p_full_name: fullNameRes.data,
  });

  if (rpcError) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return {
      error: mapSafeAdminError(
        rpcError,
        "Unable to complete registration. Please contact NGK support.",
      ),
      message: null,
    };
  }

  const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
    type: "signup",
    email: emailRes.data,
    password: passwordRes.data,
    options: {
      redirectTo: `${siteUrl}/auth/callback?next=/login`,
    },
  });

  if (linkError || !linkData.properties?.action_link) {
    return {
      error: null,
      message:
        "Account created in pending status. Check your email to verify your address, then wait for an NGK admin to activate your B2B access before signing in.",
    };
  }

  const actionLink = linkData.properties.action_link;
  const emailed = await sendEmail({
    category: "otp_security",
    to: emailRes.data,
    subject: "Verify your NGK Tours B2B agent account",
    html: `<p>Hi ${fullNameRes.data},</p>
<p>Thanks for registering as a B2B agent with NGK Tours.</p>
<p><a href="${actionLink}">Verify your email address</a> to continue.</p>
<p>After verification, an NGK administrator must activate your account before you can sign in.</p>`,
    text: `Hi ${fullNameRes.data},\n\nVerify your email: ${actionLink}\n\nAfter verification, an NGK admin must activate your B2B account before you can sign in.`,
  });

  if (!emailed.ok) {
    return {
      error: null,
      message:
        "Account created as invited. We could not send the verification email automatically — contact NGK support to verify and activate your access.",
    };
  }

  return {
    error: null,
    message:
      "Registration received. Verify your email, then wait for NGK admin activation before signing in.",
  };
}

export async function signOutStorefrontAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  await clearMfaVerifiedState(session?.user.id, session?.access_token);
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
