"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { completePasswordLoginWithMfa } from "@/lib/auth/complete-password-login";
import { clearMfaVerifiedState, requestClientIp } from "@/lib/auth/login-mfa";
import { getVerifiedStaffContext } from "@/lib/auth/staff-auth";
import { authRateLimitMessage, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseEmail, parsePassword } from "@/lib/validation/cms";

export type LoginActionState = {
  error: string | null;
};

const GENERIC_LOGIN_ERROR = "Invalid email, password, or account permissions.";

export async function signInStaffAction(
  _prevState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const ip = await requestClientIp();
  const rate = await enforceRateLimit({
    key: `auth:admin-login:ip:${ip}`,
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
    key: `auth:admin-login:email:${emailRes.data}`,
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

  const staffContext = await getVerifiedStaffContext(supabase);
  if (!staffContext) {
    await supabase.auth.signOut();
    return { error: GENERIC_LOGIN_ERROR };
  }

  const mfa = await completePasswordLoginWithMfa({
    supabase,
    userId: staffContext.userId,
    email: staffContext.email,
    fullName: staffContext.fullName,
    accessToken: signInData.session.access_token,
    portal: "admin",
    nextPath: "/admin/login",
  });

  if (mfa.status === "mfa_email_failed") {
    return { error: mfa.error };
  }
  if (mfa.status === "mfa_required") {
    // Bootstrap admin login still lands here; OTP is completed via email + /login CMS flow,
    // or staff should use /cmsadmin which has inline OTP.
    redirect("/cmsadmin");
  }

  revalidatePath("/admin/login");
  redirect("/admin/login");
}

export async function signOutStaffAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  const verifiedUser = accessToken
    ? (await supabase.auth.getUser(accessToken)).data.user
    : null;
  await clearMfaVerifiedState(verifiedUser?.id, accessToken, {
    supabase,
  });
  await supabase.auth.signOut();
  revalidatePath("/admin/login");
  redirect("/admin/login");
}
