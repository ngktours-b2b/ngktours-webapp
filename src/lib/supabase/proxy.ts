import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getOptionalSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database.types";

export type UpdateSupabaseSessionOptions = {
  /**
   * Forwarded request headers for the Next.js render (must include CSP + x-nonce
   * so framework scripts receive the per-request nonce).
   */
  requestHeaders?: Headers;
  /**
   * Optional internal rewrite (e.g. strip `/ar` locale prefix while keeping
   * the public URL). Session cookies still sync onto the response.
   */
  rewriteUrl?: URL;
};

/**
 * Refreshes the Supabase auth session on incoming requests and synchronizes
 * updated cookies to both the forwarded request and outgoing response.
 *
 * Phase 1-2 scope: session refresh only — no login redirects, route blocking,
 * or admin authorization redirects are enforced in proxy yet.
 */
export async function updateSupabaseSession(
  request: NextRequest,
  options: UpdateSupabaseSessionOptions = {},
): Promise<NextResponse> {
  const nextInit = options.requestHeaders
    ? { request: { headers: options.requestHeaders } }
    : { request };

  const buildPassthrough = () =>
    options.rewriteUrl
      ? NextResponse.rewrite(options.rewriteUrl, nextInit)
      : NextResponse.next(nextInit);

  const env = getOptionalSupabasePublicEnv();
  if (!env) {
    return buildPassthrough();
  }

  let supabaseResponse = buildPassthrough();

  const supabase = createServerClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = buildPassthrough();
        cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
          supabaseResponse.cookies.set(name, value, cookieOptions);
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
