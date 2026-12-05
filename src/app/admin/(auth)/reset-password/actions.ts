"use server";

import { redirect } from "next/navigation";
import { getActiveStaffForPasswordReset } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parsePassword } from "@/lib/validation/cms";

export type ResetPasswordActionState = {
  error: string | null;
};

export async function updateStaffPasswordAction(
  _prevState: ResetPasswordActionState,
  formData: FormData,
): Promise<ResetPasswordActionState> {
  const passwordRes = parsePassword(formData.get("password"), { requirePolicy: true });
  if (!passwordRes.ok) {
    return { error: passwordRes.error };
  }

  const rawConfirm = formData.get("confirmPassword");
  const confirmPassword = typeof rawConfirm === "string" ? rawConfirm : "";

  if (passwordRes.data !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const supabase = await createSupabaseServerClient();

  // Re-verify server-validated session and active staff profile before password update.
  const staff = await getActiveStaffForPasswordReset(supabase);
  if (!staff) {
    await supabase.auth.signOut();
    return {
      error: "Your session is not authorized to set a staff password.",
    };
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: passwordRes.data });
  if (updateError) {
    return {
      error: "Unable to update password. Please request a fresh recovery link and try again.",
    };
  }

  // Require fresh authentication with the newly configured password.
  await supabase.auth.signOut();
  redirect("/admin/login?status=password_set");
}
