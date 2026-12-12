import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cache } from "react";
import { getCachedMfaSatisfied } from "@/lib/auth/mfa-gate";
import {
  getCachedSupabaseServerClient,
  getCachedVerifiedAuthSession,
} from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";
import type { VerifiedStaffContext, VerifiedStorefrontUser } from "@/types/rbac";

type ActiveStaffResetIdentity = {
  userId: string;
  email: string;
  fullName: string;
};

/**
 * Verifies the caller's Supabase session using server-validated getUser()
 * and checks active staff status, active assigned roles, and effective
 * permissions under PostgreSQL RLS.
 *
 * Never uses service_role credentials.
 */
export async function getVerifiedStaffContext(
  supabase: SupabaseClient<Database>,
): Promise<VerifiedStaffContext | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const [profileResult, userRolesResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, full_name, account_type, status")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("user_roles")
      .select("role_id, roles(slug, is_active)")
      .eq("user_id", user.id),
  ]);

  const { data: profile, error: profileError } = profileResult;
  const { data: userRoles, error: userRolesError } = userRolesResult;

  if (
    profileError ||
    !profile ||
    profile.account_type !== "staff" ||
    profile.status !== "active"
  ) {
    return null;
  }

  if (userRolesError || !userRoles) {
    return null;
  }

  const roleSlugs: string[] = [];
  for (const row of userRoles) {
    const role = row.roles;
    if (role && !Array.isArray(role) && role.is_active) {
      roleSlugs.push(role.slug);
    }
  }

  if (roleSlugs.length === 0) {
    return null;
  }

  const { data: permissions, error: permissionsError } = await supabase.rpc(
    "get_current_user_permissions",
  );

  if (permissionsError || !Array.isArray(permissions)) {
    return null;
  }

  if (!permissions.includes("dashboard.view")) {
    return null;
  }

  return {
    userId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    status: "active",
    accountType: "staff",
    roleSlugs,
    permissions,
  };
}

/**
 * CMS gate: a verified active staff context that is ALSO confirmed as super_admin.
 *
 * Double-checks with the database helper public.current_user_is_super_admin()
 * (SECURITY DEFINER, evaluated under the caller's session) so the decision is not
 * based solely on the client-readable role list.
 */
export async function getVerifiedSuperAdminContext(
  supabase: SupabaseClient<Database>,
): Promise<VerifiedStaffContext | null> {
  const staff = await getVerifiedStaffContext(supabase);
  if (!staff || !staff.roleSlugs.includes("super_admin")) {
    return null;
  }

  const { data: isSuperAdmin, error } = await supabase.rpc("current_user_is_super_admin");
  if (error || isSuperAdmin !== true) {
    return null;
  }

  return staff;
}

function isNonEmptyStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseAuthContextPayload(
  raw: unknown,
  allowedAccountTypes: ReadonlyArray<"staff" | "agent">,
): VerifiedStorefrontUser | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const data = raw as Record<string, unknown>;
  const userId = typeof data.userId === "string" ? data.userId : "";
  const email = typeof data.email === "string" ? data.email : "";
  const fullName = typeof data.fullName === "string" ? data.fullName : "";
  const status = data.status;
  const accountType = data.accountType;
  const roleSlugs = data.roleSlugs;
  const permissions = data.permissions;

  if (!userId || !email) {
    return null;
  }
  if (status !== "active") {
    return null;
  }
  if (accountType !== "staff" && accountType !== "agent") {
    return null;
  }
  if (!allowedAccountTypes.includes(accountType)) {
    return null;
  }
  if (!isNonEmptyStringArray(roleSlugs) || roleSlugs.length === 0) {
    return null;
  }
  if (!isNonEmptyStringArray(permissions)) {
    return null;
  }

  return {
    userId,
    email,
    fullName,
    status: "active",
    accountType,
    roleSlugs,
    permissions,
  };
}

function parseStorefrontAuthContext(raw: unknown): VerifiedStorefrontUser | null {
  return parseAuthContextPayload(raw, ["staff", "agent"]);
}

function parseCmsAuthContext(raw: unknown): VerifiedStaffContext | null {
  const parsed = parseAuthContextPayload(raw, ["staff"]);
  if (!parsed || parsed.accountType !== "staff") {
    return null;
  }
  return {
    userId: parsed.userId,
    email: parsed.email,
    fullName: parsed.fullName,
    status: "active",
    accountType: "staff",
    roleSlugs: parsed.roleSlugs,
    permissions: parsed.permissions,
  };
}

/**
 * Legacy multi-query CMS gate (used only when Migration 13 RPC is unavailable).
 */
async function getVerifiedCmsContextLegacy(
  supabase: SupabaseClient<Database>,
): Promise<VerifiedStaffContext | null> {
  const staff = await getVerifiedStaffContext(supabase);
  if (!staff) {
    return null;
  }

  const { data: hasCmsAccess, error } = await supabase.rpc("current_user_has_cms_access");
  if (!error) {
    return hasCmsAccess === true ? staff : null;
  }

  // Safe fallback if migration 05 is not yet applied on the target DB
  if (staff.roleSlugs.includes("super_admin")) {
    const { data: isSuperAdmin, error: saError } = await supabase.rpc(
      "current_user_is_super_admin",
    );
    return !saError && isSuperAdmin === true ? staff : null;
  }

  return null;
}

/**
 * CMS Portal gate: allows Super Admin and active CMS staff users (those with
 * an active `portal = 'cms'` role and `dashboard.view`). Rejects TMS-only
 * office staff, B2B agents, and customers.
 *
 * Prefers single-roundtrip `get_cms_auth_context()` (Migration 13). Falls back
 * to the legacy multi-query path when that RPC is not yet applied.
 */
async function loadCmsAuthContextRpc(
  supabase: SupabaseClient<Database>,
): Promise<VerifiedStaffContext | null> {
  const { data, error } = await supabase.rpc("get_cms_auth_context");
  if (!error) {
    return parseCmsAuthContext(data);
  }

  const message = (error.message ?? "").toLowerCase();
  const missingRpc =
    error.code === "PGRST202" ||
    error.code === "42883" ||
    message.includes("get_cms_auth_context") ||
    message.includes("could not find the function");

  if (missingRpc) {
    return getVerifiedCmsContextLegacy(supabase);
  }

  return null;
}

export async function getVerifiedCmsContext(
  supabase: SupabaseClient<Database>,
): Promise<VerifiedStaffContext | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  return loadCmsAuthContextRpc(supabase);
}

/**
 * Request-memoized CMS auth check (used exclusively in CMS Server Components).
 * Establishes the Next.js 16.5 request-time boundary (`io()`) inside each
 * Suspense-wrapped CMS page/layout before `getSession()` reads `Date.now()`,
 * and shares one verified user + one `get_cms_auth_context()` RPC per render.
 */
export const getCachedVerifiedCmsContext = cache(
  async (): Promise<VerifiedStaffContext | null> => {
    await io();
    const { user } = await getCachedVerifiedAuthSession();
    if (!user) {
      return null;
    }
    const supabase = await getCachedSupabaseServerClient();
    return loadCmsAuthContextRpc(supabase);
  },
);

/**
 * Storefront TMS gate: verifies the caller is an active staff or B2B agent user
 * with at least one active TMS-eligible role/permission (including Super Admin).
 *
 * Uses SECURITY DEFINER RPC `get_storefront_auth_context()` so agent accounts
 * work even though staff-only permission helpers exclude `account_type = 'agent'`.
 */
export async function getVerifiedStorefrontUserContext(
  supabase: SupabaseClient<Database>,
): Promise<VerifiedStorefrontUser | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data, error } = await supabase.rpc("get_storefront_auth_context");
  if (error || data == null) {
    return null;
  }

  return parseStorefrontAuthContext(data);
}

/**
 * Request-memoized storefront auth context for Server Components.
 * Reuses `getCachedVerifiedAuthSession()` so `getUser()` is not repeated when
 * `getCachedMfaSatisfied()` has already verified the exact access token.
 */
export const getCachedVerifiedStorefrontUserContext = cache(
  async (): Promise<VerifiedStorefrontUser | null> => {
    const { user } = await getCachedVerifiedAuthSession();
    if (!user) {
      return null;
    }
    const supabase = await getCachedSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_storefront_auth_context");
    if (error || data == null) {
      return null;
    }
    return parseStorefrontAuthContext(data);
  },
);

/**
 * Request-memoized MFA + storefront user gate for Server Components (public
 * layout + pages). Enforces `getCachedMfaSatisfied()` BEFORE reading storefront
 * authorization context and shares the result across layout and child pages in
 * the same server render.
 */
export const getCachedMfaVerifiedStorefrontUser = cache(
  async (): Promise<VerifiedStorefrontUser | null> => {
    const mfa = await getCachedMfaSatisfied();
    if (!mfa.ok) {
      return null;
    }
    return getCachedVerifiedStorefrontUserContext();
  },
);

/**
 * Verifies the caller has a server-validated session and an active staff profile
 * before allowing password setup/reset on /admin/reset-password.
 *
 * Rejects missing profiles, customers, agents, and invited/suspended/deactivated staff.
 */
export async function getActiveStaffForPasswordReset(
  supabase: SupabaseClient<Database>,
): Promise<ActiveStaffResetIdentity | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, full_name, account_type, status")
    .eq("id", user.id)
    .maybeSingle();

  if (
    profileError ||
    !profile ||
    profile.account_type !== "staff" ||
    profile.status !== "active"
  ) {
    return null;
  }

  return {
    userId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
  };
}
