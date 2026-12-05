import "server-only";

import { redirect } from "next/navigation";
import { assertMfaSatisfied } from "@/lib/auth/mfa-gate";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Redirects authenticated users to OTP verification when MFA is outstanding. */
export async function enforceLoginMfaOrRedirect(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const mfa = await assertMfaSatisfied(supabase);
  if (mfa.ok === false && mfa.reason === "mfa_required") {
    redirect("/auth/verify-otp/ensure");
  }
}
