import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { AccountStatus, AccountType, PortalType, RoleScope } from "@/types/rbac";

export type ManagedRole = {
  id: string;
  slug: string;
  name: string;
  description: string;
  scope: RoleScope;
  portal: PortalType;
  isSystem: boolean;
  isActive: boolean;
  permissionIds: string[];
};

export type ManagedPermission = {
  id: string;
  code: string;
  module: string;
  portal: PortalType;
  name: string;
  description: string;
};

export type ManagedUser = {
  id: string;
  email: string;
  fullName: string;
  accountType: AccountType;
  status: AccountStatus;
  lastLoginAt: string | null;
  createdAt: string;
  roles: {
    id: string;
    slug: string;
    name: string;
    portal: PortalType;
    scope: RoleScope;
  }[];
};

const TMS_ROLE_SLUGS = new Set([
  "tms_admin",
  "tms_accounts",
  "tms_reservation",
  "b2b_agent",
  "operations_staff",
  "finance_staff",
  "agent_manager",
]);

const TMS_PERMISSION_PREFIXES = ["tms.", "agents.", "erp."];

export function inferRolePortal(slug: string, portal?: string | null): PortalType {
  if (portal === "cms" || portal === "tms") return portal;
  return TMS_ROLE_SLUGS.has(slug) ? "tms" : "cms";
}

export function inferPermissionPortal(code: string, portal?: string | null): PortalType {
  if (portal === "cms" || portal === "tms") return portal;
  return TMS_PERMISSION_PREFIXES.some((prefix) => code.startsWith(prefix)) ? "tms" : "cms";
}

export async function loadPortalRbacData(
  supabase: SupabaseClient<Database>,
  portal: PortalType,
): Promise<{ roles: ManagedRole[]; permissions: ManagedPermission[]; migrationPending: boolean }> {
  let migrationPending = false;

  // Try selecting with `portal` column (Migration 05); fall back cleanly if not yet applied
  let rawRoles: Array<{
    id: string;
    slug: string;
    name: string;
    description: string;
    scope: RoleScope;
    portal?: PortalType;
    is_system: boolean;
    is_active: boolean;
  }> = [];

  const rolesWithPortal = await supabase
    .from("roles")
    .select("id, slug, name, description, scope, portal, is_system, is_active")
    .order("is_system", { ascending: false })
    .order("name", { ascending: true });

  if (rolesWithPortal.error) {
    migrationPending = true;
    const fallbackRoles = await supabase
      .from("roles")
      .select("id, slug, name, description, scope, is_system, is_active")
      .order("is_system", { ascending: false })
      .order("name", { ascending: true });
    rawRoles = fallbackRoles.data ?? [];
  } else {
    rawRoles = rolesWithPortal.data ?? [];
  }

  let rawPermissions: Array<{
    id: string;
    code: string;
    module: string;
    portal?: PortalType;
    name: string;
    description: string;
  }> = [];

  const permsWithPortal = await supabase
    .from("permissions")
    .select("id, code, module, portal, name, description")
    .order("module", { ascending: true })
    .order("code", { ascending: true });

  if (permsWithPortal.error) {
    migrationPending = true;
    const fallbackPerms = await supabase
      .from("permissions")
      .select("id, code, module, name, description")
      .order("module", { ascending: true })
      .order("code", { ascending: true });
    rawPermissions = fallbackPerms.data ?? [];
  } else {
    rawPermissions = permsWithPortal.data ?? [];
  }

  const { data: rolePermissions } = await supabase
    .from("role_permissions")
    .select("role_id, permission_id");

  const permsByRole = new Map<string, string[]>();
  for (const rp of rolePermissions ?? []) {
    const list = permsByRole.get(rp.role_id) ?? [];
    list.push(rp.permission_id);
    permsByRole.set(rp.role_id, list);
  }

  const permissions: ManagedPermission[] = rawPermissions
    .map((p) => ({
      id: p.id,
      code: p.code,
      module: p.module,
      portal: inferPermissionPortal(p.code, p.portal),
      name: p.name,
      description: p.description,
    }))
    .filter((p) => p.portal === portal);

  const roles: ManagedRole[] = rawRoles
    .map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      scope: r.scope,
      portal: inferRolePortal(r.slug, r.portal),
      isSystem: r.is_system,
      isActive: r.is_active,
      permissionIds: permsByRole.get(r.id) ?? [],
    }))
    .filter((r) => r.portal === portal);

  return { roles, permissions, migrationPending };
}

export async function loadUsersDirectory(
  supabase: SupabaseClient<Database>,
): Promise<{
  users: ManagedUser[];
  cmsRoles: ManagedRole[];
  tmsRoles: ManagedRole[];
  migrationPending: boolean;
}> {
  const [cmsRbac, tmsRbac] = await Promise.all([
    loadPortalRbacData(supabase, "cms"),
    loadPortalRbacData(supabase, "tms"),
  ]);

  const roleMap = new Map<string, ManagedRole>();
  for (const r of [...cmsRbac.roles, ...tmsRbac.roles]) {
    roleMap.set(r.id, r);
  }

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, email, full_name, account_type, status, last_login_at, created_at")
    .in("account_type", ["staff", "agent"])
    .order("created_at", { ascending: false });

  const { data: userRoles } = await supabase
    .from("user_roles")
    .select("user_id, role_id");

  const rolesByUser = new Map<string, ManagedUser["roles"]>();
  for (const ur of userRoles ?? []) {
    const role = roleMap.get(ur.role_id);
    if (!role) continue;
    const list = rolesByUser.get(ur.user_id) ?? [];
    list.push({
      id: role.id,
      slug: role.slug,
      name: role.name,
      portal: role.portal,
      scope: role.scope,
    });
    rolesByUser.set(ur.user_id, list);
  }

  const users: ManagedUser[] = (profiles ?? []).map((p) => ({
    id: p.id,
    email: p.email,
    fullName: p.full_name,
    accountType: p.account_type,
    status: p.status,
    lastLoginAt: p.last_login_at,
    createdAt: p.created_at,
    roles: rolesByUser.get(p.id) ?? [],
  }));

  return {
    users,
    cmsRoles: cmsRbac.roles,
    tmsRoles: tmsRbac.roles,
    migrationPending: cmsRbac.migrationPending || tmsRbac.migrationPending,
  };
}
