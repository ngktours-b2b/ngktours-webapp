/**
 * Environment access for Supabase and app configuration.
 *
 * - getSupabasePublicEnv(): NEXT_PUBLIC_* Supabase URL + anon/publishable key. Safe for browser and server.
 * - getOptionalSupabasePublicEnv(): Same as above, returning null when Supabase is not yet configured.
 * - getPublicEnv(): All NEXT_PUBLIC_* values including siteUrl. Safe for browser and server.
 * - getServerEnv(): SERVER ONLY. Never import or call from a Client Component.
 *
 * Validation is lazy: it runs when a getter is called, not at module import.
 * The app keeps building and running on the mock/localStorage flows while
 * the Supabase values are not yet configured.
 *
 * Process env keys are referenced literally so Next.js can inline NEXT_PUBLIC_* values.
 */

export type SupabasePublicEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
};

export type PublicEnv = SupabasePublicEnv & {
  siteUrl: string;
};

export type ServerEnv = {
  supabaseServiceRoleKey: string;
};

export type UpstashEnv = {
  redisRestUrl: string;
  redisRestToken: string;
};

function requireValue(name: string, value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return trimmed;
}

function requireHttpUrl(name: string, value: string | undefined): string {
  const raw = requireValue(name, value);
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Environment variable ${name} must be a valid absolute URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Environment variable ${name} must use http or https protocol`);
  }
  return raw;
}

function readSupabaseAnonKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()
  );
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  return {
    supabaseUrl: requireHttpUrl(
      "NEXT_PUBLIC_SUPABASE_URL",
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),
    supabaseAnonKey: requireValue("NEXT_PUBLIC_SUPABASE_ANON_KEY", readSupabaseAnonKey()),
  };
}

/**
 * Returns validated Supabase public env when configured, or null when both values are unset.
 * Used by request-level session refresh (src/proxy.ts) so existing public routes continue
 * working before Supabase credentials are configured locally.
 */
export function getOptionalSupabasePublicEnv(): SupabasePublicEnv | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const rawKey = readSupabaseAnonKey();

  if (!rawUrl || !rawKey) {
    return null;
  }

  return {
    supabaseUrl: requireHttpUrl("NEXT_PUBLIC_SUPABASE_URL", rawUrl),
    supabaseAnonKey: rawKey,
  };
}

export function getPublicEnv(): PublicEnv {
  return {
    ...getSupabasePublicEnv(),
    siteUrl: requireHttpUrl("NEXT_PUBLIC_SITE_URL", process.env.NEXT_PUBLIC_SITE_URL),
  };
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must only be called on the server");
  }
  return {
    supabaseServiceRoleKey: requireValue(
      "SUPABASE_SERVICE_ROLE_KEY",
      process.env.SUPABASE_SERVICE_ROLE_KEY,
    ),
  };
}

/**
 * Optional Upstash Redis credentials for distributed rate limiting / OTP storage.
 * Returns null when unset so local/dev can fall back to in-memory stores.
 */
export function getOptionalUpstashEnv(): UpstashEnv | null {
  const redisRestUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisRestToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!redisRestUrl || !redisRestToken) {
    return null;
  }
  return { redisRestUrl, redisRestToken };
}
