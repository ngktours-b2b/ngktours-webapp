import { BRAND_SITE_URL } from "@/lib/brand";

/**
 * Known URL-shaped placeholders for plain-text / subject contexts.
 * HTML URL attributes are enforced after parse via origin validation.
 */
export const EMAIL_URL_VARIABLE_KEYS: ReadonlySet<string> = new Set([
  "verify_url",
  "reset_url",
  "login_url",
  "users_url",
  "upload_url",
  "review_url",
  "offer_url",
  "cta_url",
  "cart_url",
  "manifest_url",
]);

/**
 * Origins allowed for href.
 * - NEXT_PUBLIC_SITE_URL
 * - BRAND_SITE_URL
 * - localhost only outside production
 */
export function getApprovedEmailLinkOrigins(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string[] {
  const origins = new Set<string>();
  addHttpOrigin(origins, process.env.NEXT_PUBLIC_SITE_URL);
  addHttpOrigin(origins, BRAND_SITE_URL);
  if (nodeEnv !== "production") {
    addHttpOrigin(origins, "http://localhost:3000");
    addHttpOrigin(origins, "http://127.0.0.1:3000");
  }
  return [...origins];
}

/**
 * Origins allowed for img src.
 * Catalog templates currently have no images; custom CMS may use site or R2 media.
 */
export function getApprovedEmailMediaOrigins(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string[] {
  const origins = new Set(getApprovedEmailLinkOrigins(nodeEnv));
  addHttpOrigin(origins, process.env.R2_PUBLIC_URL);
  return [...origins];
}

function addHttpOrigin(origins: Set<string>, raw: string | null | undefined): void {
  if (!raw?.trim()) return;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      origins.add(parsed.origin);
    }
  } catch {
    // ignore invalid configured URLs
  }
}

/**
 * Validate an absolute http(s) URL against an origin allowlist.
 * Rejects userinfo, dangerous schemes, protocol-relative, and malformed values.
 */
export function validateEmailLinkUrl(
  raw: string,
  approvedOrigins: readonly string[] = getApprovedEmailLinkOrigins(),
): string | null {
  const value = raw.trim();
  if (!value) return null;

  if (value.startsWith("//")) return null;
  const lower = value.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:")
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return null;
  }

  if (!approvedOrigins.includes(parsed.origin)) {
    return null;
  }

  return parsed.href;
}
