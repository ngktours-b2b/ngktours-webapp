import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database.types";

/**
 * Refreshes the Supabase auth session on incoming requests and synchronizes
 * updated cookies to both the forwarded request and outgoing response.
 *
 * Phase 1-2 scope: session refresh only — no login redirects, route blocking,
 * or admin authorization redirects are enforced in proxy yet.
 */
export async function updateSupabaseSession(request: NextRequest): Promise<NextResponse> {
  const env = getOptionalSupabasePublicEnv();
  if (!env) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Trigger Supabase SSR token verification/refresh so valid sessions stay fresh.
  // Do not block public traffic if no session exists or if the auth service is unreachable.
  try {
    await supabase.auth.getUser();
  } catch {
    // Allow public requests to proceed without interrupting storefront availability.
  }

  return supabaseResponse;
}
