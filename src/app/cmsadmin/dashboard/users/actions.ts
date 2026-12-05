"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapSafeAdminError,
  parseAccountStatus,
  parseEmail,
  parseFullName,
  parsePassword,
  parseUserGroup,
  parseUuid,
  parseUuidList,
} from "@/lib/validation/cms";
import type { AccountType } from "@/types/rbac";

export type UserMutationState = {
  ok: boolean;
  message: string | null;
  error: string | null;
};

export async function createPortalUserAction(
  _prevState: UserMutationState,
  formData: FormData,
): Promise<UserMutationState> {
  const supabase = await createSupabaseServerClient();
  const actor = await getVerifiedCmsContext(supabase);
  if (!actor || !actor.permissions.includes("users.manage")) {
    return { ok: false, message: null, error: "You do not have permission to create users." };
  }

  const emailRes = parseEmail(formData.get("email"));
  if (!emailRes.ok) return { ok: false, message: null, error: emailRes.error };

  const fullNameRes = parseFullName(formData.get("fullName"));
  if (!fullNameRes.ok) return { ok: false, message: null, error: fullNameRes.error };

  const passwordRes = parsePassword(formData.get("password"), { requirePolicy: true });
  if (!passwordRes.ok) return { ok: false, message: null, error: passwordRes.error };

  const groupRes = parseUserGroup(formData.get("userGroup"));
  if (!groupRes.ok) return { ok: false, message: null, error: groupRes.error };

  const statusRes = parseAccountStatus(formData.get("status") ?? "active");
  if (!statusRes.ok) return { ok: false, message: null, error: statusRes.error };

  const roleIdsRes = parseUuidList(formData.getAll("roleIds"), {
    min: 1,
    max: 25,
    label: "Roles",
  });
  if (!roleIdsRes.ok) {
    return { ok: false, message: null, error: "Please assign at least one valid role." };
  }

  const accountType: AccountType = groupRes.data === "tms_agent" ? "agent" : "staff";

  const adminClient = createSupabaseAdminClient();
  const { data: createdAuth, error: authError } = await adminClient.auth.admin.createUser({
    email: emailRes.data,
    password: passwordRes.data,
    email_confirm: true,
    user_metadata: { full_name: fullNameRes.data },
  });

  if (authError || !createdAuth.user) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(authError, "Failed to create authentication user."),
    };
  }

  const newUserId = createdAuth.user.id;

  // Atomic DB transaction: configures profile (full_name, account_type, status) and assigns roles
  const { error: rpcError } = await supabase.rpc("admin_provision_portal_user", {
    p_user_id: newUserId,
    p_full_name: fullNameRes.data,
    p_account_type: accountType,
    p_status: statusRes.data,
    p_role_ids: roleIdsRes.data,
  });

  if (rpcError) {
    // Roll back Auth user cleanly so no orphaned Auth user remains
    await adminClient.auth.admin.deleteUser(newUserId);
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(rpcError, "Unable to provision user profile and roles."),
    };
  }

  revalidatePath("/cmsadmin/dashboard/users");
  return {
    ok: true,
    message: `Created ${fullNameRes.data} (${emailRes.data}) successfully.`,
    error: null,
  };
}

export async function updatePortalUserAction(
  _prevState: UserMutationState,
  formData: FormData,
): Promise<UserMutationState> {
  const supabase = await createSupabaseServerClient();
  const actor = await getVerifiedCmsContext(supabase);
  if (!actor || !actor.permissions.includes("users.manage")) {
    return { ok: false, message: null, error: "You do not have permission to update users." };
  }

  const userIdRes = parseUuid(formData.get("userId"), "User ID");
  if (!userIdRes.ok) return { ok: false, message: null, error: userIdRes.error };

  const fullNameRes = parseFullName(formData.get("fullName"));
  if (!fullNameRes.ok) return { ok: false, message: null, error: fullNameRes.error };

  const statusRes = parseAccountStatus(formData.get("status"));
  if (!statusRes.ok) return { ok: false, message: null, error: statusRes.error };

  const roleIdsRes = parseUuidList(formData.getAll("roleIds"), {
    min: 0,
    max: 25,
    label: "Roles",
  });
  if (!roleIdsRes.ok) return { ok: false, message: null, error: roleIdsRes.error };

  const mfaEnabledRaw = formData.get("mfaEnabled");
  const mfaBypassRaw = formData.get("mfaBypass");
  const mfaEnabled = mfaEnabledRaw === "on" || mfaEnabledRaw === "true";
  const mfaBypass = mfaBypassRaw === "on" || mfaBypassRaw === "true";

  if (mfaBypass && !actor.roleSlugs.includes("super_admin")) {
    return {
      ok: false,
      message: null,
      error: "Only Super Admin may enable MFA bypass.",
    };
  }

  const { error: rpcError } = await supabase.rpc("admin_update_portal_user", {
    p_user_id: userIdRes.data,
    p_full_name: fullNameRes.data,
    p_status: statusRes.data,
    p_role_ids: roleIdsRes.data,
    p_mfa_enabled: mfaEnabled,
    p_mfa_bypass: mfaBypass,
  });

  if (rpcError) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(rpcError, "Unable to update user account."),
    };
  }

  revalidatePath("/cmsadmin/dashboard/users");
  return { ok: true, message: "User updated successfully.", error: null };
}
