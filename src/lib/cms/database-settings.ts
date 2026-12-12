import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getOptionalSupabasePublicEnv, getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { VerifiedStaffContext } from "@/types/rbac";

export type DatabaseEnvStatus = {
  supabaseUrlConfigured: boolean;
  supabaseUrlHost: string | null;
  projectRef: string | null;
  anonOrPublishableKeyConfigured: boolean;
  serviceRoleKeyConfigured: boolean;
  siteUrlConfigured: boolean;
  siteUrl: string | null;
  r2AccountConfigured: boolean;
  r2AccessKeyConfigured: boolean;
  r2SecretConfigured: boolean;
  r2PublicUrlConfigured: boolean;
  upstashRestUrlConfigured: boolean;
  upstashRestTokenConfigured: boolean;
};

export type SchemaTableCheck = {
  id: string;
  label: string;
  ok: boolean;
  /** UI pill label — Missing vs Grants needed vs OK. */
  statusLabel: "OK" | "Missing" | "Grants needed" | "Error";
  detail: string;
};

export type DatabaseConnectionTestResult = {
  ok: boolean;
  testedAt: string;
  message: string;
  authApiOk: boolean;
  databaseApiOk: boolean;
  schemaReady: boolean;
  checks: SchemaTableCheck[];
};

const SCHEMA_PROBES: { id: string; label: string; table: string }[] = [
  { id: "roles", label: "Roles", table: "roles" },
  { id: "permissions", label: "Permissions", table: "permissions" },
  { id: "profiles", label: "Profiles", table: "profiles" },
  { id: "user_roles", label: "User roles", table: "user_roles" },
  { id: "audit_logs", label: "Audit logs", table: "audit_logs" },
  { id: "cms_branding_settings", label: "CMS branding", table: "cms_branding_settings" },
  { id: "cms_media_assets", label: "CMS media assets", table: "cms_media_assets" },
  {
    id: "cms_media_storage_settings",
    label: "CMS media storage settings",
    table: "cms_media_storage_settings",
  },
  {
    id: "cms_smtp_settings",
    label: "CMS SMTP settings",
    table: "cms_smtp_settings",
  },
  {
    id: "cms_email_templates",
    label: "CMS email templates",
    table: "cms_email_templates",
  },
  {
    id: "cms_languages",
    label: "CMS languages",
    table: "cms_languages",
  },
  {
    id: "cms_currencies",
    label: "CMS currencies",
    table: "cms_currencies",
  },
  {
    id: "cms_exchange_rates",
    label: "CMS exchange rates",
    table: "cms_exchange_rates",
  },
  {
    id: "cms_typography_settings",
    label: "CMS typography settings",
    table: "cms_typography_settings",
  },
];

export function canManageDatabaseSettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  if (staff.roleSlugs.includes("admin")) return true;
  return false;
}

function extractProjectRef(url: string | null): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname;
    const match = /^([a-z0-9-]+)\.supabase\.co$/i.exec(host);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function getDatabaseEnvStatus(): DatabaseEnvStatus {
  const publicEnv = getOptionalSupabasePublicEnv();
  let serviceRoleKeyConfigured = false;
  try {
    getServerEnv();
    serviceRoleKeyConfigured = true;
  } catch {
    serviceRoleKeyConfigured = false;
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || null;
  const supabaseUrl = publicEnv?.supabaseUrl ?? null;
  let supabaseUrlHost: string | null = null;
  if (supabaseUrl) {
    try {
      supabaseUrlHost = new URL(supabaseUrl).host;
    } catch {
      supabaseUrlHost = null;
    }
  }

  return {
    supabaseUrlConfigured: Boolean(supabaseUrl),
    supabaseUrlHost,
    projectRef: extractProjectRef(supabaseUrl),
    anonOrPublishableKeyConfigured: Boolean(publicEnv?.supabaseAnonKey),
    serviceRoleKeyConfigured,
    siteUrlConfigured: Boolean(siteUrl),
    siteUrl,
    r2AccountConfigured: Boolean(process.env.R2_ACCOUNT_ID?.trim()),
    r2AccessKeyConfigured: Boolean(process.env.R2_ACCESS_KEY_ID?.trim()),
    r2SecretConfigured: Boolean(process.env.R2_SECRET_ACCESS_KEY?.trim()),
    r2PublicUrlConfigured: Boolean(process.env.R2_PUBLIC_URL?.trim()),
    upstashRestUrlConfigured: Boolean(process.env.UPSTASH_REDIS_REST_URL?.trim()),
    upstashRestTokenConfigured: Boolean(
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
    ),
  };
}

async function probeTable(
  table: string,
  label: string,
  id: string,
): Promise<SchemaTableCheck> {
  try {
    const admin = createSupabaseAdminClient();
    // Dynamic probe across known CMS tables; cast keeps the typed client usable.
    const { error } = await admin
      .from(table as "profiles")
      .select("*", { count: "exact", head: true });
    if (!error) {
      return { id, label, ok: true, statusLabel: "OK", detail: "Available" };
    }
    const code = error.code ?? "";
    const message = error.message ?? "Unavailable";
    const lower = message.toLowerCase();
    if (code === "PGRST205" || lower.includes("could not find the table")) {
      return {
        id,
        label,
        ok: false,
        statusLabel: "Missing",
        detail:
          "Missing — apply database-ngk-patch.sql (or the CMS sections of database-ngk.sql) in the Supabase SQL Editor",
      };
    }
    if (
      code === "42501" ||
      lower.includes("permission denied") ||
      lower.includes("grant the required privileges")
    ) {
      return {
        id,
        label,
        ok: false,
        statusLabel: "Grants needed",
        detail:
          "Table exists but service_role lacks privileges — run the latest database-ngk-patch.sql (GRANT service_role)",
      };
    }
    return { id, label, ok: false, statusLabel: "Error", detail: message };
  } catch (error: unknown) {
    return {
      id,
      label,
      ok: false,
      statusLabel: "Error",
      detail: error instanceof Error ? error.message : "Probe failed",
    };
  }
}

export async function testDatabaseConnection(): Promise<DatabaseConnectionTestResult> {
  const testedAt = new Date().toISOString();
  const publicEnv = getOptionalSupabasePublicEnv();

  if (!publicEnv) {
    return {
      ok: false,
      testedAt,
      message: "Supabase public URL / publishable key are not configured.",
      authApiOk: false,
      databaseApiOk: false,
      schemaReady: false,
      checks: [],
    };
  }

  let serviceRoleReady = false;
  try {
    getServerEnv();
    serviceRoleReady = true;
  } catch {
    serviceRoleReady = false;
  }

  if (!serviceRoleReady) {
    return {
      ok: false,
      testedAt,
      message: "SUPABASE_SERVICE_ROLE_KEY is not configured on the server.",
      authApiOk: false,
      databaseApiOk: false,
      schemaReady: false,
      checks: [],
    };
  }

  let authApiOk = false;
  try {
    const authClient = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await authClient.auth.getSession();
    authApiOk = !error;
  } catch {
    authApiOk = false;
  }

  const checks = await Promise.all(
    SCHEMA_PROBES.map((probe) => probeTable(probe.table, probe.label, probe.id)),
  );

  const coreReady = ["roles", "permissions", "profiles", "user_roles"].every((id) =>
    checks.find((check) => check.id === id)?.ok,
  );
  const databaseApiOk = checks.some((check) => check.ok) || coreReady;
  const schemaReady = coreReady;
  const ok = authApiOk && schemaReady;

  let message: string;
  if (ok) {
    message = "Database connected. Core CMS schema is available.";
  } else if (authApiOk && !schemaReady) {
    message =
      "Auth API is reachable, but core tables are missing. Apply database-ngk.sql in the Supabase SQL Editor, then test again.";
  } else if (!authApiOk && schemaReady) {
    message = "Schema looks present, but Auth API check failed. Verify public Supabase keys.";
  } else {
    message = "Unable to connect to Supabase. Verify URL and API keys in environment variables.";
  }

  return {
    ok,
    testedAt,
    message,
    authApiOk,
    databaseApiOk,
    schemaReady,
    checks,
  };
}
