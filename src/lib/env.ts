/**
 * Environment access for Supabase and app configuration.
 *
 * - getPublicEnv(): NEXT_PUBLIC_* values only. Safe for browser and server.
 * - getServerEnv(): SERVER ONLY. Never import its result into a Client Component.
 *
 * Validation is lazy: it runs when a getter is called, not at module import.
 * The app keeps building and running on the mock/localStorage flows while
 * the Supabase values are not yet configured.
 *
 * Process env keys are referenced literally so Next.js can inline NEXT_PUBLIC_* values.
 */

export type PublicEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  siteUrl: string;
};

export type ServerEnv = {
  supabaseServiceRoleKey: string;
};

function requireValue(name: string, value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return trimmed;
}

function requireUrl(name: string, value: string | undefined): string {
  const raw = requireValue(name, value);
  try {
    new URL(raw);
  } catch {
    throw new Error(`Environment variable ${name} must be a valid absolute URL`);
  }
  return raw;
}

export function getPublicEnv(): PublicEnv {
  return {
    supabaseUrl: requireUrl("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: requireValue(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    ),
    siteUrl: requireUrl("NEXT_PUBLIC_SITE_URL", process.env.NEXT_PUBLIC_SITE_URL),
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
