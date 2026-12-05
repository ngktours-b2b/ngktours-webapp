import { createClient, type PostgrestError, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/types/database.types";

export type DeliveryMode = "email" | "local-link";

export type CliEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  siteUrl: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireCliEnv(): CliEnv {
  const supabaseUrl = requireHttpUrl("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).",
    );
  }

  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseServiceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  const siteUrl = requireHttpUrl("NEXT_PUBLIC_SITE_URL", process.env.NEXT_PUBLIC_SITE_URL).replace(
    /\/+$/,
    "",
  );

  return {
    supabaseUrl,
    supabaseAnonKey: anonKey,
    supabaseServiceRoleKey,
    siteUrl,
  };
}

function requireHttpUrl(name: string, rawValue: string | undefined): string {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${name} must be a valid absolute URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${name} must use http or https.`);
  }
  return trimmed;
}

export function normalizeEmail(raw: string | undefined, varName: string): string {
  const email = (raw ?? "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error(`Missing or invalid email in ${varName}.`);
  }
  return email;
}

export function requireNonBlank(raw: string | undefined, varName: string): string {
  const value = (raw ?? "").trim();
  if (!value) {
    throw new Error(`Missing required non-blank value in ${varName}.`);
  }
  return value;
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function parseDeliveryMode(args: string[]): DeliveryMode {
  const flag = args.find((arg) => arg.startsWith("--delivery="));
  if (!flag) {
    return "email";
  }
  const value = flag.slice("--delivery=".length);
  if (value === "email" || value === "local-link") {
    return value;
  }
  throw new Error(`Invalid --delivery value "${value}". Use --delivery=email or --delivery=local-link.`);
}

export function readFlagValue(args: string[], flagName: string): string | null {
  const prefix = `${flagName}=`;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length).trim() || null;
    }
    if (arg === flagName && i + 1 < args.length) {
      return args[i + 1].trim() || null;
    }
  }
  return null;
}

/**
 * Dedicated publishable/anon-key client used exclusively for public Auth flows
 * such as resetPasswordForEmail() so SUPABASE_SERVICE_ROLE_KEY is never sent
 * on recovery-email requests.
 */
export function createCliPublicAuthClient(env: CliEnv): SupabaseClient<Database> {
  return createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Privileged service-role client reserved strictly for local administrative CLI
 * operations (auth.admin user management, service_role SELECT checks, and
 * audited SECURITY DEFINER RPCs).
 */
export function createCliAdminClient(env: CliEnv): SupabaseClient<Database> {
  return createClient<Database>(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Distinguishes deterministic Postgres transaction rollbacks from ambiguous
 * network/timeout/5xx errors where the database may already have committed.
 */
export function isConfirmedDatabaseRollback(error: PostgrestError | null): boolean {
  if (!error || typeof error.code !== "string") {
    return false;
  }
  const code = error.code.trim().toUpperCase();
  // Standard 5-character PostgreSQL SQLSTATE codes returned after a rolled-back DB statement.
  // Excludes PGRST/network/gateway codes and connection exception classes (08xxx, 57xxx).
  if (!/^[0-9A-Z]{5}$/.test(code)) {
    return false;
  }
  if (code.startsWith("08") || code.startsWith("57")) {
    return false;
  }
  return true;
}

export type ActiveSuperAdminRow = {
  userId: string;
  email: string;
};

export async function listActiveSuperAdmins(
  adminClient: SupabaseClient<Database>,
): Promise<ActiveSuperAdminRow[]> {
  const { data: roleRow, error: roleError } = await adminClient
    .from("roles")
    .select("id")
    .eq("slug", "super_admin")
    .eq("is_active", true)
    .maybeSingle();

  if (roleError) {
    throw new Error(`Failed querying super_admin role: ${roleError.message}`);
  }
  if (!roleRow) {
    throw new Error("Active super_admin role not found. Apply Phase 2 migrations first.");
  }

  const { data: userRoles, error: urError } = await adminClient
    .from("user_roles")
    .select("user_id")
    .eq("role_id", roleRow.id);

  if (urError) {
    throw new Error(`Failed querying user_roles: ${urError.message}`);
  }
  if (!userRoles || userRoles.length === 0) {
    return [];
  }

  const userIds = userRoles.map((row) => row.user_id);
  const { data: profiles, error: profileError } = await adminClient
    .from("profiles")
    .select("id, email, account_type, status")
    .in("id", userIds)
    .eq("account_type", "staff")
    .eq("status", "active");

  if (profileError) {
    throw new Error(`Failed querying profiles: ${profileError.message}`);
  }

  return (profiles ?? []).map((p) => ({
    userId: p.id,
    email: p.email,
  }));
}

export type SuperAdminVerification = {
  profileValid: boolean;
  hasSuperAdminRole: boolean;
  hasAuditRecord: boolean;
};

export async function verifySuperAdminProvisioning(
  adminClient: SupabaseClient<Database>,
  userId: string,
  expectedEmail: string,
  expectedAuditAction: "super_admin.bootstrapped" | "super_admin.recovered",
): Promise<SuperAdminVerification> {
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("id, email, account_type, status")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Reconciliation profile query failed: ${profileError.message}`);
  }

  const profileValid =
    profile !== null &&
    profile.email === expectedEmail &&
    profile.account_type === "staff" &&
    profile.status === "active";

  const { data: roleRow, error: roleError } = await adminClient
    .from("roles")
    .select("id")
    .eq("slug", "super_admin")
    .eq("is_active", true)
    .maybeSingle();

  if (roleError || !roleRow) {
    throw new Error(`Reconciliation role query failed: ${roleError?.message ?? "missing super_admin role"}`);
  }

  const { data: userRole, error: urError } = await adminClient
    .from("user_roles")
    .select("user_id")
    .eq("user_id", userId)
    .eq("role_id", roleRow.id)
    .maybeSingle();

  if (urError) {
    throw new Error(`Reconciliation user_roles query failed: ${urError.message}`);
  }

  const { data: auditRows, error: auditError } = await adminClient
    .from("audit_logs")
    .select("id")
    .eq("action", expectedAuditAction)
    .eq("resource_id", userId)
    .limit(1);

  if (auditError) {
    throw new Error(`Reconciliation audit_logs query failed: ${auditError.message}`);
  }

  return {
    profileValid,
    hasSuperAdminRole: userRole !== null,
    hasAuditRecord: (auditRows ?? []).length > 0,
  };
}

export async function findAuthUserIdByEmail(
  adminClient: SupabaseClient<Database>,
  normalizedEmail: string,
): Promise<string | null> {
  // Check profiles first (indexed by lower(email)) to avoid unnecessary Auth pagination.
  const { data: profileRow, error: profileError } = await adminClient
    .from("profiles")
    .select("id")
    .eq("email", normalizedEmail)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed looking up profile by email: ${profileError.message}`);
  }
  if (profileRow) {
    return profileRow.id;
  }

  // Fallback to paginated Auth lookup in case an auth.users record exists without profile.
  let page = 1;
  const perPage = 200;
  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed listing Auth users: ${error.message}`);
    }
    const match = data.users.find((u) => (u.email ?? "").trim().toLowerCase() === normalizedEmail);
    if (match) {
      return match.id;
    }
    if (data.users.length < perPage) {
      return null;
    }
    page += 1;
  }
}

export async function deliverRecoveryLink(params: {
  mode: DeliveryMode;
  email: string;
  siteUrl: string;
  publicAuthClient: SupabaseClient<Database>;
  adminClient: SupabaseClient<Database>;
}): Promise<void> {
  const redirectTo = `${params.siteUrl}/auth/callback?next=/admin/reset-password`;

  if (params.mode === "email") {
    // Uses the publishable/anon-key client (NOT service_role) to trigger Supabase SMTP delivery.
    const { error } = await params.publicAuthClient.auth.resetPasswordForEmail(params.email, {
      redirectTo,
    });
    if (error) {
      throw new Error(
        `Recovery email delivery failed via resetPasswordForEmail(): ${error.message}. ` +
          "Database provisioning remains committed; retry safely with --resend-link.",
      );
    }
    console.log(
      `[OK] Password recovery email requested for ${params.email} via Supabase Auth SMTP.`,
    );
    console.log("     No recovery tokens or action links were logged.");
    return;
  }

  // Deliberate local-terminal fallback mode when SMTP is not yet configured.
  const isRestrictedEnv =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.CI === "true";

  if (isRestrictedEnv) {
    throw new Error(
      "--delivery=local-link is strictly prohibited when NODE_ENV=production, VERCEL=1, or CI=true. " +
        "Use --delivery=email instead.",
    );
  }

  const { data, error } = await params.adminClient.auth.admin.generateLink({
    type: "recovery",
    email: params.email,
    options: { redirectTo },
  });

  if (error || !data.properties?.action_link) {
    throw new Error(
      `Local recovery link generation failed: ${error?.message ?? "missing action_link"}. ` +
        "Database provisioning remains committed; retry safely with --resend-link.",
    );
  }

  console.log("[LOCAL ONBOARDING ONLY] Single-use recovery link generated (do NOT copy into logs):");
  console.log(data.properties.action_link);
}
