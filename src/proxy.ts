import { NextResponse, type NextRequest } from "next/server";
import { updateSupabaseSession } from "@/lib/supabase/proxy";

const CMS_DASHBOARD_PREFIX = "/cmsadmin/dashboard";
const CMS_LOGIN_PATH = "/cmsadmin";

// Supabase SSR stores the session in `sb-<project-ref>-auth-token`, chunked as `.0`, `.1`, ...
const SUPABASE_AUTH_COOKIE_PATTERN = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Cookie-presence gate only: it avoids streaming the protected CMS shell to
 * requests that carry no Supabase session cookie. It is NOT authorization.
 * Role and super_admin verification still happen server-side in the dashboard
 * layout and page via getVerifiedSuperAdminContext().
 */
function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => SUPABASE_AUTH_COOKIE_PATTERN.test(name));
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
    return NextResponse.redirect(loginUrl, 307);
  }

  return updateSupabaseSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except Next.js internals, metadata files,
     * and common static assets to avoid unnecessary session refresh work.
     */
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|css|js|map)$).*)",
  ],
};
