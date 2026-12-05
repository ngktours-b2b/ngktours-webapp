import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv, getSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database.types";

/**
 * Creates a privileged Supabase client backed by SUPABASE_SERVICE_ROLE_KEY.
 *
 * SECURITY:
 * - Strictly server-only (guarded by `import "server-only"` and `getServerEnv()`).
 * - Bypasses PostgreSQL Row Level Security (RLS) on tables where granted.
 * - NEVER use for normal user requests, login flows, or public reads.
 * - Reserve strictly for controlled administrative operations after explicit
 *   server-side authorization checks.
 */
export function createSupabaseAdminClient(): SupabaseClient<Database> {
  const { supabaseUrl } = getSupabasePublicEnv();
  const { supabaseServiceRoleKey } = getServerEnv();

  return createClient<Database>(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
