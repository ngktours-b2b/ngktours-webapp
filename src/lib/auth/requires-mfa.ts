import "server-only";

import { redirect } from "next/navigation";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Redirects authenticated users to login when MFA OTP is still outstanding. */
export async function enforceLoginMfaOrRedirect(
  loginPath = "/login",
): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (mfa.ok === false && mfa.reason === "mfa_required") {
    redirect(loginPath);
  }
}
