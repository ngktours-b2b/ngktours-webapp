import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";
import { isValidBcp47LanguageTag } from "@/lib/validation/locales";

export type ResolvedStorefrontLocale = {
  /** Active content/UI locale for this request. */
  locale: string;
  /** True when the URL carried an explicit non-default locale prefix. */
  fromPrefix: boolean;
  /** Pathname with locale prefix stripped (always starts with `/` or empty → `/`). */
  pathnameWithoutLocale: string;
  /** First path segment if it looked like a locale code (even if unused). */
  prefixCandidate: string | null;
};

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return withSlash.length > 1 && withSlash.endsWith("/")
    ? withSlash.slice(0, -1)
    : withSlash;
}

/**
 * Resolve storefront locale from the URL.
 * - Explicit enabled non-default prefix wins.
 * - Unprefixed paths always use the default language (English) — cookies are ignored here.
 */
export function resolveStorefrontLocale(options: {
  pathname: string;
  defaultLocale?: string;
  enabledLocales: readonly string[];
}): ResolvedStorefrontLocale {
  const defaultLocale = (
    options.defaultLocale ?? DEFAULT_FALLBACK_LANGUAGE_CODE
  ).toLowerCase();
  const enabled = new Set(
    options.enabledLocales.map((code) => code.toLowerCase()),
  );
  if (!enabled.has(defaultLocale)) {
    enabled.add(defaultLocale);
  }

  const pathname = normalizePathname(options.pathname);
  const segments = pathname === "/" ? [] : pathname.slice(1).split("/");
  const candidate = segments[0]?.toLowerCase() ?? null;

  if (
    candidate &&
    isValidBcp47LanguageTag(candidate) &&
    candidate !== defaultLocale &&
    enabled.has(candidate)
  ) {
    const rest = segments.slice(1).join("/");
    return {
      locale: candidate,
      fromPrefix: true,
      pathnameWithoutLocale: rest ? `/${rest}` : "/",
      prefixCandidate: candidate,
    };
  }

  return {
    locale: defaultLocale,
    fromPrefix: false,
    pathnameWithoutLocale: pathname,
    prefixCandidate:
      candidate && isValidBcp47LanguageTag(candidate) ? candidate : null,
  };
}

/** Build a localized pathname. Default locale is unprefixed. */
export function buildLocalizedPathname(options: {
  pathnameWithoutLocale: string;
  locale: string;
  defaultLocale?: string;
}): string {
  const defaultLocale = (
    options.defaultLocale ?? DEFAULT_FALLBACK_LANGUAGE_CODE
  ).toLowerCase();
  const locale = options.locale.toLowerCase();
  const base = normalizePathname(options.pathnameWithoutLocale);
  if (locale === defaultLocale) {
    return base;
  }
  if (base === "/") {
    return `/${locale}`;
  }
  return `/${locale}${base}`;
}

/**
 * Build the public pathname for a language switch while preserving the
 * current page under optional locale prefixes.
 */
export function buildLocaleSwitchPathname(options: {
  currentPathname: string;
  nextLocale: string;
  defaultLocale?: string;
  enabledLocales: readonly string[];
}): string {
  const resolved = resolveStorefrontLocale({
    pathname: options.currentPathname,
    defaultLocale: options.defaultLocale,
    enabledLocales: options.enabledLocales,
  });
  return buildLocalizedPathname({
    pathnameWithoutLocale: resolved.pathnameWithoutLocale,
    locale: options.nextLocale,
    defaultLocale: options.defaultLocale,
  });
}

function normalizeSearch(search: string | undefined): string {
  if (!search) return "";
  if (search === "?") return "";
  return search.startsWith("?") ? search : `?${search}`;
}

function normalizeHash(hash: string | undefined): string {
  if (!hash) return "";
  if (hash === "#") return "";
  return hash.startsWith("#") ? hash : `#${hash}`;
}

/**
 * Build a full language-switch href (pathname + query + hash) without
 * duplicating locale prefixes. Default English stays unprefixed.
 */
export function buildLocaleSwitchHref(options: {
  currentPathname: string;
  nextLocale: string;
  defaultLocale?: string;
  enabledLocales: readonly string[];
  search?: string;
  hash?: string;
}): string {
  const pathname = buildLocaleSwitchPathname({
    currentPathname: options.currentPathname,
    nextLocale: options.nextLocale,
    defaultLocale: options.defaultLocale,
    enabledLocales: options.enabledLocales,
  });
  return `${pathname}${normalizeSearch(options.search)}${normalizeHash(options.hash)}`;
}

/** Reserved first segments that must never be treated as locale prefixes. */
export const NON_LOCALE_ROOT_SEGMENTS = new Set([
  "cmsadmin",
  "admin",
  "auth",
  "api",
  "_next",
  "login",
  "myaccount",
  "account",
  "dashboard",
  "agent-dashboard",
  "tms",
  "cart",
  "checkout",
  "invoice",
  "verify-code",
]);
