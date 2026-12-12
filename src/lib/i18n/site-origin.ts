/**
 * Central production/site origin for canonical and hreflang absolute URLs.
 * Uses NEXT_PUBLIC_SITE_URL only — never invent a host from request headers here.
 */

export function getSiteOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function requireSiteOrigin(): string {
  const origin = getSiteOrigin();
  if (!origin) {
    throw new Error("Missing or invalid NEXT_PUBLIC_SITE_URL");
  }
  return origin;
}

export function absoluteSiteUrl(pathname: string): string | null {
  const origin = getSiteOrigin();
  if (!origin) {
    return null;
  }
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${origin}${path === "/" ? "" : path}`;
}
