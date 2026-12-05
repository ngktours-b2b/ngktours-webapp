import { redirect } from "next/navigation";
import {
  createLoginOtpChallenge,
  loadLoginOtpChallenge,
  markLoginOtpDelivery,
  readMfaChallengeCookie,
  sendLoginOtpEmail,
  setMfaChallengeCookie,
} from "@/lib/auth/login-mfa";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Ensures a pending MFA challenge exists, then returns the user to /cmsadmin
 * where the login chrome shows inline OTP boxes (same styling as password login).
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);

  if (mfa.ok) {
    redirect("/cmsadmin/dashboard");
  }

  if (mfa.reason === "unauthenticated") {
    redirect("/cmsadmin");
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user || !session.access_token) {
    redirect("/cmsadmin");
  }

  const existingId = await readMfaChallengeCookie();
  if (existingId) {
    const existing = await loadLoginOtpChallenge(existingId);
    if (existing && existing.userId === session.user.id) {
      redirect("/cmsadmin");
    }
  }

  const staff = await getVerifiedCmsContext(supabase);
  const email = (staff?.email || session.user.email || "").trim().toLowerCase();
  if (!email) {
    await supabase.auth.signOut();
    redirect("/cmsadmin");
  }

  const { challengeId, code } = await createLoginOtpChallenge({
    userId: session.user.id,
    email,
    fullName: staff?.fullName || "there",
    portal: "cms",
    nextPath: "/cmsadmin/dashboard",
  });

  const emailed = await sendLoginOtpEmail({
    email,
    fullName: staff?.fullName || "there",
    code,
  });

  if (!emailed.ok) {
    await supabase.auth.signOut();
    redirect("/cmsadmin?error=otp_email_failed");
  }

  await markLoginOtpDelivery(challengeId, {
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: emailed.emailDelivered ? undefined : code,
  });
  await setMfaChallengeCookie(challengeId);

  redirect("/cmsadmin");
}
