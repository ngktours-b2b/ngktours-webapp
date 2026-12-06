import { redirect } from "next/navigation";
import { clearMfaVerifiedState } from "@/lib/auth/login-mfa";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Clears an incomplete MFA half-session (password OK, OTP not finished).
 * Must run in a Route Handler so cookies().delete / signOut are allowed.
 * Used when /cmsadmin is refreshed during the OTP step.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  await clearMfaVerifiedState(session?.user.id, session?.access_token);
  await supabase.auth.signOut({ scope: "global" });
  await clearMfaVerifiedState();

  redirect("/cmsadmin");
}
