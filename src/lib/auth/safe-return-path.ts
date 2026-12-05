const BLOCKED_EXACT = new Set(["/login", "/admin/login", "/admin/reset-password", "/cmsadmin"]);

/**
 * Returns a safe same-origin relative path for post-login redirects.
 * Defaults to "/" when missing, external, or unsafe.
 */
export function resolveSafeReturnPath(raw: FormDataEntryValue | string | null | undefined): string {
  if (typeof raw !== "string") return "/";

  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/";
  }

  let pathname = trimmed;
  let search = "";
  let hash = "";

  const hashIndex = pathname.indexOf("#");
  if (hashIndex >= 0) {
    hash = pathname.slice(hashIndex);
    pathname = pathname.slice(0, hashIndex);
  }

  const searchIndex = pathname.indexOf("?");
  if (searchIndex >= 0) {
    search = pathname.slice(searchIndex);
    pathname = pathname.slice(0, searchIndex);
  }

  if (!pathname.startsWith("/") || pathname.includes("\\") || pathname.includes("://")) {
    return "/";
  }

  const normalized = pathname.replace(/\/{2,}/g, "/") || "/";
  if (
    BLOCKED_EXACT.has(normalized) ||
    normalized.startsWith("/cmsadmin/") ||
    normalized.startsWith("/admin/") ||
    normalized.startsWith("/auth/")
  ) {
    return "/";
  }

  return `${normalized}${search}${hash}`;
}
