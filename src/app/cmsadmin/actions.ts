"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseEmail, parsePassword } from "@/lib/validation/cms";

export type CmsLoginActionState = {
  error: string | null;
};

const GENERIC_LOGIN_ERROR = "Invalid email, password, or account permissions.";

export async function signInCmsAction(
  _prevState: CmsLoginActionState,
  formData: FormData,
): Promise<CmsLoginActionState> {
  const emailRes = parseEmail(formData.get("email"));
  const passwordRes = parsePassword(formData.get("password"));

  if (!emailRes.ok || !passwordRes.ok) {
    return { error: "Please enter a valid email address and password." };
  }

  const supabase = await createSupabaseServerClient();

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: emailRes.data,
    password: passwordRes.data,
  });

  if (signInError) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  // Server-validated identity + active staff profile + active CMS role + dashboard.view
  const staffContext = await getVerifiedCmsContext(supabase);
  if (!staffContext) {
    await supabase.auth.signOut();
    return { error: GENERIC_LOGIN_ERROR };
  }

  revalidatePath("/cmsadmin/dashboard");
  redirect("/cmsadmin/dashboard");
}

export async function signOutCmsAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  revalidatePath("/cmsadmin");
  redirect("/cmsadmin");
}
