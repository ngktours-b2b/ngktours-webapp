import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clampUsersDirectoryPage,
  clampUsersDirectoryPageSize,
  parseUsersDirectoryFilters,
  parseUsersDirectorySummary,
  type UsersDirectoryFilters,
  type UsersDirectorySummary,
} from "@/lib/cms/users-directory";
import type { Database } from "@/types/database.types";
import type { AccountStatus, AccountType, PortalType, RoleScope } from "@/types/rbac";

export type { UsersDirectoryFilters, UsersDirectorySummary };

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
  mfaEnabled: boolean;
  mfaBypass: boolean;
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

type RawRoleRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  scope: RoleScope;
  portal?: PortalType;
  is_system: boolean;
  is_active: boolean;
};

type RawPermissionRow = {
  id: string;
  code: string;
  module: string;
  portal?: PortalType;
  name: string;
  description: string;
};

/**
 * Loads roles, permissions, and role_permissions once, then splits by portal.
 * Avoids the previous pattern of scanning the same tables twice for cms+tms.
 */
export async function loadAllPortalRbacData(
  supabase: SupabaseClient<Database>,
): Promise<{
  cms: { roles: ManagedRole[]; permissions: ManagedPermission[] };
  tms: { roles: ManagedRole[]; permissions: ManagedPermission[] };
  migrationPending: boolean;
}> {
  let migrationPending = false;

  let rawRoles: RawRoleRow[] = [];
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

  let rawPermissions: RawPermissionRow[] = [];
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

  const allPermissions: ManagedPermission[] = rawPermissions.map((p) => ({
    id: p.id,
    code: p.code,
    module: p.module,
    portal: inferPermissionPortal(p.code, p.portal),
    name: p.name,
    description: p.description,
  }));

  const allRoles: ManagedRole[] = rawRoles.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    scope: r.scope,
    portal: inferRolePortal(r.slug, r.portal),
    isSystem: r.is_system,
    isActive: r.is_active,
    permissionIds: permsByRole.get(r.id) ?? [],
  }));

  return {
    cms: {
      roles: allRoles.filter((r) => r.portal === "cms"),
      permissions: allPermissions.filter((p) => p.portal === "cms"),
    },
    tms: {
      roles: allRoles.filter((r) => r.portal === "tms"),
      permissions: allPermissions.filter((p) => p.portal === "tms"),
    },
    migrationPending,
  };
}

export async function loadPortalRbacData(
  supabase: SupabaseClient<Database>,
  portal: PortalType,
): Promise<{ roles: ManagedRole[]; permissions: ManagedPermission[]; migrationPending: boolean }> {
  const all = await loadAllPortalRbacData(supabase);
  return {
    roles: all[portal].roles,
    permissions: all[portal].permissions,
    migrationPending: all.migrationPending,
  };
}

export type UsersDirectoryResult = {
  users: ManagedUser[];
  cmsRoles: ManagedRole[];
  tmsRoles: ManagedRole[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: UsersDirectorySummary;
  filters: UsersDirectoryFilters;
  migrationPending: boolean;
};

function mapPortalUserRow(entry: unknown): ManagedUser | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const u = entry as Record<string, unknown>;
  const id = typeof u.id === "string" ? u.id : "";
  const email = typeof u.email === "string" ? u.email : "";
  if (!id || !email) return null;

  const rolesRaw = Array.isArray(u.roles) ? u.roles : [];
  const roles: ManagedUser["roles"] = rolesRaw.flatMap((roleEntry) => {
    if (!roleEntry || typeof roleEntry !== "object" || Array.isArray(roleEntry)) return [];
    const r = roleEntry as Record<string, unknown>;
    const roleId = typeof r.id === "string" ? r.id : "";
    const slug = typeof r.slug === "string" ? r.slug : "";
    const name = typeof r.name === "string" ? r.name : "";
    if (!roleId || !slug) return [];
    return [
      {
        id: roleId,
        slug,
        name,
        portal: r.portal === "tms" ? "tms" : "cms",
        scope:
          r.scope === "agent" || r.scope === "system" || r.scope === "staff"
            ? r.scope
            : "staff",
      },
    ];
  });

  const statusRaw = typeof u.status === "string" ? u.status : "active";
  const status: AccountStatus =
    statusRaw === "invited" ||
    statusRaw === "suspended" ||
    statusRaw === "deactivated" ||
    statusRaw === "active"
      ? statusRaw
      : "active";

  return {
    id,
    email,
    fullName: typeof u.full_name === "string" ? u.full_name : "",
    accountType: u.account_type === "agent" ? "agent" : "staff",
    status,
    mfaEnabled: Boolean(u.mfa_enabled ?? true),
    mfaBypass: Boolean(u.mfa_bypass ?? false),
    lastLoginAt: typeof u.last_login_at === "string" ? u.last_login_at : null,
    createdAt: typeof u.created_at === "string" ? u.created_at : "",
    roles,
  };
}

/**
 * Loads one page of CMS/TMS portal users via `admin_list_portal_users`.
 * Roles for create/edit modals still come from `loadAllPortalRbacData`.
 */
export async function loadUsersDirectory(
  supabase: SupabaseClient<Database>,
  filterInput: {
    portal?: string;
    tmsSubFilter?: string;
    tmsSub?: string;
    status?: string;
    search?: string;
    q?: string;
    page?: string | number;
    pageSize?: string | number;
  } = {},
): Promise<UsersDirectoryResult> {
  const filters = parseUsersDirectoryFilters({
    portal: filterInput.portal,
    tmsSubFilter: filterInput.tmsSubFilter ?? filterInput.tmsSub,
    status: filterInput.status,
    search: filterInput.search ?? filterInput.q,
    page: filterInput.page,
    pageSize: filterInput.pageSize,
  });

  const emptySummary: UsersDirectorySummary = {
    cmsCount: 0,
    tmsOfficeCount: 0,
    tmsAgentCount: 0,
    tmsCount: 0,
  };

  const [rbac, listResult] = await Promise.all([
    loadAllPortalRbacData(supabase),
    supabase.rpc("admin_list_portal_users", {
      p_portal: filters.portal,
      p_tms_subfilter: filters.tmsSubFilter,
      p_status: filters.status,
      p_search: filters.search || null,
      p_page: filters.page,
      p_page_size: filters.pageSize,
    }),
  ]);

  if (listResult.error || listResult.data == null) {
    return {
      users: [],
      cmsRoles: rbac.cms.roles,
      tmsRoles: rbac.tms.roles,
      total: 0,
      page: filters.page,
      pageSize: filters.pageSize,
      totalPages: 0,
      summary: emptySummary,
      filters,
      migrationPending: true,
    };
  }

  const payload =
    typeof listResult.data === "object" && listResult.data !== null
      ? (listResult.data as Record<string, unknown>)
      : {};
  const users = (Array.isArray(payload.users) ? payload.users : [])
    .map(mapPortalUserRow)
    .filter((u): u is ManagedUser => u !== null);

  const totalCount =
    typeof payload.total === "number"
      ? Math.max(0, Math.floor(payload.total))
      : typeof payload.total === "string"
        ? Math.max(0, Math.floor(Number(payload.total)) || 0)
        : 0;
  const page = clampUsersDirectoryPage(payload.page ?? filters.page);
  const pageSize = clampUsersDirectoryPageSize(payload.page_size ?? filters.pageSize);
  const totalPages =
    typeof payload.total_pages === "number"
      ? Math.max(0, Math.floor(payload.total_pages))
      : totalCount === 0
        ? 0
        : Math.ceil(totalCount / pageSize);

  return {
    users,
    cmsRoles: rbac.cms.roles,
    tmsRoles: rbac.tms.roles,
    total: totalCount,
    page,
    pageSize,
    totalPages,
    summary: parseUsersDirectorySummary(payload.summary),
    filters: {
      ...filters,
      page,
      pageSize,
    },
    migrationPending: rbac.migrationPending,
  };
}
