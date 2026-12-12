import { NON_LOCALE_ROOT_SEGMENTS } from "@/lib/i18n/locale-path";
import { isValidBcp47LanguageTag } from "@/lib/validation/locales";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";

export type LocaleRewriteResult = {
  locale: string;
  pathnameWithoutLocale: string;
  /** Internal rewrite target; null when the public path already matches app routes. */
  rewritePathname: string | null;
};

/**
 * Optional locale prefixes for non-default languages (`/ar/...`).
 * Unprefixed URLs always resolve as English — cookies never change that.
 * Enabled-language validation happens in the public layout (DB).
 */
export function resolveLocaleRewrite(pathname: string): LocaleRewriteResult {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  const segments = normalized === "/" ? [] : normalized.slice(1).split("/");
  const candidate = segments[0]?.toLowerCase() ?? null;

  if (
    candidate &&
    isValidBcp47LanguageTag(candidate) &&
    candidate !== DEFAULT_FALLBACK_LANGUAGE_CODE &&
    !NON_LOCALE_ROOT_SEGMENTS.has(candidate)
  ) {
    const rest = segments.slice(1).join("/");
    const pathnameWithoutLocale = rest ? `/${rest}` : "/";
    return {
      locale: candidate,
      pathnameWithoutLocale,
      rewritePathname: pathnameWithoutLocale,
    };
  }

  return {
    locale: DEFAULT_FALLBACK_LANGUAGE_CODE,
    pathnameWithoutLocale: normalized || "/",
    rewritePathname: null,
  };
}
