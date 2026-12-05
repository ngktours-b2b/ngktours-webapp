import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database.types";

/**
 * Creates a request-scoped Supabase SSR client for Server Components, Server Actions,
 * and Route Handlers using Next.js 16 async cookies().
 *
 * Uses the public anon/publishable key with the caller's session cookies so
 * PostgreSQL Row Level Security (RLS) is enforced for every query.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database>> {
  const cookieStore = await cookies();
  const { supabaseUrl, supabaseAnonKey } = getSupabasePublicEnv();

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where response cookies are read-only.
          // Session cookie refresh is persisted by src/proxy.ts, Server Actions,
          // and Route Handlers.
        }
      },
    },
  });
}
