"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapSafeAdminError,
  parseDescription,
  parsePortal,
  parseRoleName,
  parseRoleScope,
  parseRoleSlug,
  parseUuid,
  parseUuidList,
} from "@/lib/validation/cms";

export type RbacMutationState = {
  ok: boolean;
  message: string | null;
  error: string | null;
};

export async function createRoleAction(
  _prevState: RbacMutationState,
  formData: FormData,
): Promise<RbacMutationState> {
  const supabase = await createSupabaseServerClient();
  const actor = await getVerifiedCmsContext(supabase);
  if (!actor || !actor.permissions.includes("roles.manage")) {
    return { ok: false, message: null, error: "You do not have permission to manage roles." };
  }

  const portalRes = parsePortal(formData.get("portal"));
  if (!portalRes.ok) return { ok: false, message: null, error: portalRes.error };

  const nameRes = parseRoleName(formData.get("name"));
  if (!nameRes.ok) return { ok: false, message: null, error: nameRes.error };

  const slugRes = parseRoleSlug(formData.get("slug"));
  if (!slugRes.ok) return { ok: false, message: null, error: slugRes.error };

  const descriptionRes = parseDescription(formData.get("description"));
  if (!descriptionRes.ok) return { ok: false, message: null, error: descriptionRes.error };

  const scopeRes = parseRoleScope(formData.get("scope"), portalRes.data);
  if (!scopeRes.ok) return { ok: false, message: null, error: scopeRes.error };

  const permIdsRes = parseUuidList(formData.getAll("permissionIds"), {
    min: 0,
    max: 100,
    label: "Permissions",
  });
  if (!permIdsRes.ok) return { ok: false, message: null, error: permIdsRes.error };

  const { error: rpcError } = await supabase.rpc("admin_create_portal_role", {
    p_name: nameRes.data,
    p_slug: slugRes.data,
    p_description: descriptionRes.data,
    p_portal: portalRes.data,
    p_scope: scopeRes.data,
    p_permission_ids: permIdsRes.data,
  });

  if (rpcError) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(rpcError, "Failed to create role."),
    };
  }

  revalidatePath("/cmsadmin/dashboard/rbac");
  revalidatePath(`/cmsadmin/dashboard/rbac/${portalRes.data}`);
  revalidatePath("/cmsadmin/dashboard/users");
  return {
    ok: true,
    message: `Created ${portalRes.data.toUpperCase()} role "${nameRes.data}".`,
    error: null,
  };
}

export async function updateRolePermissionsAction(
  _prevState: RbacMutationState,
  formData: FormData,
): Promise<RbacMutationState> {
  const supabase = await createSupabaseServerClient();
  const actor = await getVerifiedCmsContext(supabase);
  if (!actor || !actor.permissions.includes("roles.manage")) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to update role permissions.",
    };
  }

  const roleIdRes = parseUuid(formData.get("roleId"), "Role ID");
  if (!roleIdRes.ok) return { ok: false, message: null, error: roleIdRes.error };

  const portalRes = parsePortal(formData.get("portal") ?? "cms");
  if (!portalRes.ok) return { ok: false, message: null, error: portalRes.error };

  const permIdsRes = parseUuidList(formData.getAll("permissionIds"), {
    min: 0,
    max: 100,
    label: "Permissions",
  });
  if (!permIdsRes.ok) return { ok: false, message: null, error: permIdsRes.error };

  const { error: rpcError } = await supabase.rpc("admin_replace_role_permissions", {
    p_role_id: roleIdRes.data,
    p_permission_ids: permIdsRes.data,
  });

  if (rpcError) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(rpcError, "Failed to update role permissions."),
    };
  }

  revalidatePath("/cmsadmin/dashboard/rbac");
  revalidatePath(`/cmsadmin/dashboard/rbac/${portalRes.data}`);
  return { ok: true, message: "Role permissions saved.", error: null };
}
