import { NextResponse, type NextRequest } from "next/server";
import { buildContentSecurityPolicy, createCspNonce } from "@/lib/security/csp";
import { updateSupabaseSession } from "@/lib/supabase/proxy";

const CMS_DASHBOARD_PREFIX = "/cmsadmin/dashboard";
const CMS_LOGIN_PATH = "/cmsadmin";

// Supabase SSR stores the session in `sb-<project-ref>-auth-token`, chunked as `.0`, `.1`, ...
const SUPABASE_AUTH_COOKIE_PATTERN = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Cookie-presence gate only: it avoids streaming the protected CMS shell to
 * requests that carry no Supabase session cookie. It is NOT authorization.
 * Role and permission verification still happen server-side in the dashboard
 * layout and pages via getCachedVerifiedCmsContext() / getVerifiedCmsContext().
 */
function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => SUPABASE_AUTH_COOKIE_PATTERN.test(name));
}

function buildRequestCsp(): { nonce: string; csp: string } {
  const nonce = createCspNonce();
  const isDev = process.env.NODE_ENV === "development";
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    r2PublicUrl: process.env.R2_PUBLIC_URL,
    r2Endpoint: process.env.R2_ENDPOINT,
    r2AccountId: process.env.R2_ACCOUNT_ID,
  });
  return { nonce, csp };
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    (pathname === CMS_DASHBOARD_PREFIX || pathname.startsWith(`${CMS_DASHBOARD_PREFIX}/`)) &&
    !hasSupabaseAuthCookie(request)
  ) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = CMS_LOGIN_PATH;
    loginUrl.search = "";
    const redirectResponse = NextResponse.redirect(loginUrl, 307);
    // Redirect responses are not HTML documents with framework scripts, but keep
    // a fresh CSP on the response for consistent header coverage.
    const { csp } = buildRequestCsp();
    redirectResponse.headers.set("Content-Security-Policy", csp);
    return redirectResponse;
  }

  const { nonce, csp } = buildRequestCsp();

  // Next.js extracts `'nonce-…'` from the *request* CSP during SSR and applies it
  // to framework scripts, page bundles, and inline runtime scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = await updateSupabaseSession(request, { requestHeaders });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("x-nonce", nonce);
  return response;
}

export const config = {
  matcher: [
    /*
     * Match document navigations that need session refresh + CSP nonces.
     * Skip Next.js internals, common static assets, and RSC prefetches
     * (per Next.js CSP guide).
     */
    {
      source:
        "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|css|js|map)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
