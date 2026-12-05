"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { resolveSafeReturnPath } from "@/lib/auth/safe-return-path";
import { getVerifiedStorefrontUserContext } from "@/lib/auth/staff-auth";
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
};

const GENERIC_LOGIN_ERROR =
  "Invalid email, password, or account permissions. TMS staff and B2B agent accounts only.";

export async function signInStorefrontAction(
  _prevState: StorefrontLoginActionState,
  formData: FormData,
): Promise<StorefrontLoginActionState> {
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

  const storefrontUser = await getVerifiedStorefrontUserContext(supabase);
  if (!storefrontUser) {
    await supabase.auth.signOut();
    return { error: GENERIC_LOGIN_ERROR };
  }

  const nextPath = resolveSafeReturnPath(formData.get("next"));
  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function registerStorefrontAgentAction(
  _prevState: StorefrontRegisterActionState,
  formData: FormData,
): Promise<StorefrontRegisterActionState> {
  const fullNameRes = parseFullName(formData.get("fullName"));
  if (!fullNameRes.ok) return { error: fullNameRes.error };

  const emailRes = parseEmail(formData.get("email"));
  if (!emailRes.ok) return { error: emailRes.error };

  const passwordRes = parsePassword(formData.get("password"), { requirePolicy: true });
  if (!passwordRes.ok) return { error: passwordRes.error };

  const confirmRaw = formData.get("confirmPassword");
  const confirmPassword = typeof confirmRaw === "string" ? confirmRaw : "";
  if (passwordRes.data !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const adminClient = createSupabaseAdminClient();
  const { data: createdAuth, error: authError } = await adminClient.auth.admin.createUser({
    email: emailRes.data,
    password: passwordRes.data,
    email_confirm: true,
    user_metadata: { full_name: fullNameRes.data },
  });

  if (authError || !createdAuth.user) {
    return {
      error: mapSafeAdminError(authError, "Unable to create your account. Please try again."),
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
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: emailRes.data,
    password: passwordRes.data,
  });

  if (signInError) {
    return {
      error:
        "Account created, but automatic sign-in failed. Please sign in with your new credentials.",
    };
  }

  const storefrontUser = await getVerifiedStorefrontUserContext(supabase);
  if (!storefrontUser) {
    await supabase.auth.signOut();
    return {
      error:
        "Account created, but TMS access could not be verified. Please sign in again or contact support.",
    };
  }

  const nextPath = resolveSafeReturnPath(formData.get("next"));
  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function signOutStorefrontAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
