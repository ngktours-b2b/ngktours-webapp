"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  sendB2bAgentApprovedEmails,
  sendB2bAgentRejectedEmail,
} from "@/lib/email/b2b-agent-emails";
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
import type { AccountStatus, AccountType } from "@/types/rbac";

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

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("email, full_name, account_type, status")
    .eq("id", userIdRes.data)
    .maybeSingle();

  if (!existingProfile) {
    return {
      ok: false,
      message: null,
      error: "Target user account not found.",
    };
  }

  if (existingProfile.account_type === "agent") {
    if (!mfaEnabled) {
      return {
        ok: false,
        message: null,
        error: "Email OTP MFA is mandatory for agent accounts and cannot be disabled.",
      };
    }
    if (mfaBypass) {
      return {
        ok: false,
        message: null,
        error: "MFA bypass is not permitted for agent accounts.",
      };
    }
  }

  if (mfaBypass) {
    if (existingProfile.account_type !== "staff") {
      return {
        ok: false,
        message: null,
        error: "MFA bypass is permitted only for authorized staff accounts.",
      };
    }
    if (!actor.roleSlugs.includes("super_admin")) {
      return {
        ok: false,
        message: null,
        error: "Only Super Admin may enable MFA bypass.",
      };
    }
    if (roleIdsRes.data.length === 0) {
      return {
        ok: false,
        message: null,
        error: "MFA bypass requires at least one active authorized staff role.",
      };
    }
    const { data: assignedRoles } = await supabase
      .from("roles")
      .select("id, scope, is_active")
      .in("id", roleIdsRes.data);
    const hasActiveStaffRole = (assignedRoles ?? []).some(
      (role) =>
        role.is_active === true &&
        (role.scope === "system" || role.scope === "staff"),
    );
    if (!hasActiveStaffRole) {
      return {
        ok: false,
        message: null,
        error: "MFA bypass requires at least one active authorized staff role.",
      };
    }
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

  if (existingProfile?.account_type === "agent") {
    const previousStatus = existingProfile.status as AccountStatus;
    const nextStatus = statusRes.data;
    const agentEmail = existingProfile.email;
    const agentName = fullNameRes.data;

    if (previousStatus === "invited" && nextStatus === "active") {
      await sendB2bAgentApprovedEmails({
        agentName,
        agentEmail,
        approverName: actor.fullName,
        approverEmail: actor.email,
      });
    } else if (
      (previousStatus === "invited" || previousStatus === "active") &&
      (nextStatus === "suspended" || nextStatus === "deactivated")
    ) {
      await sendB2bAgentRejectedEmail({
        agentName,
        agentEmail,
        status: nextStatus,
      });
    }
  }

  revalidatePath("/cmsadmin/dashboard/users");
  return { ok: true, message: "User updated successfully.", error: null };
}

export async function deletePortalUserAction(
  _prevState: UserMutationState,
  formData: FormData,
): Promise<UserMutationState> {
  const supabase = await createSupabaseServerClient();
  const actor = await getVerifiedCmsContext(supabase);
  if (!actor || !actor.permissions.includes("users.delete")) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to permanently delete users.",
    };
  }

  const userIdRes = parseUuid(formData.get("userId"), "User ID");
  if (!userIdRes.ok) return { ok: false, message: null, error: userIdRes.error };

  if (userIdRes.data === actor.userId) {
    return { ok: false, message: null, error: "You cannot delete your own account." };
  }

  const confirmRaw = formData.get("confirmEmail");
  const confirmEmail =
    typeof confirmRaw === "string" ? confirmRaw.trim().toLowerCase() : "";

  const { data: target, error: loadError } = await supabase
    .from("profiles")
    .select("id, email, full_name, account_type")
    .eq("id", userIdRes.data)
    .maybeSingle();

  if (loadError || !target) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(loadError, "User was not found."),
    };
  }

  if (confirmEmail !== target.email.toLowerCase()) {
    return {
      ok: false,
      message: null,
      error: "Type the user's email exactly to confirm permanent deletion.",
    };
  }

  const { error: rpcError } = await supabase.rpc("admin_delete_portal_user", {
    p_user_id: userIdRes.data,
  });

  if (rpcError) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(rpcError, "Unable to authorize permanent deletion."),
    };
  }

  const adminClient = createSupabaseAdminClient();
  const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(
    userIdRes.data,
  );

  if (authDeleteError) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(
        authDeleteError,
        "Authorization succeeded but Auth user deletion failed. Contact support.",
      ),
    };
  }

  revalidatePath("/cmsadmin/dashboard/users");
  return {
    ok: true,
    message: `Permanently deleted ${target.full_name || target.email}.`,
    error: null,
  };
}
