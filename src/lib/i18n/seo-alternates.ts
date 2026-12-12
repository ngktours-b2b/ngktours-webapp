import { absoluteSiteUrl } from "@/lib/i18n/site-origin";
import { buildLocalizedPathname } from "@/lib/i18n/locale-path";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";

export type LocaleAlternateInput = {
  /** Path without locale prefix (e.g. `/tours/dubai-city`). */
  pathnameWithoutLocale: string;
  defaultLocale?: string;
  /**
   * Locales that may appear in hreflang. Only include locales that are both
   * enabled and translation-ready for this entity.
   */
  translationReadyLocales: readonly string[];
};

export type LocaleAlternates = {
  canonical: string | null;
  languages: Record<string, string>;
};

/**
 * Build canonical + hreflang map. Incomplete translations must not be passed in
 * `translationReadyLocales` — callers gate on completeness.
 */
export function buildLocaleAlternates(
  input: LocaleAlternateInput,
): LocaleAlternates {
  const defaultLocale = (
    input.defaultLocale ?? DEFAULT_FALLBACK_LANGUAGE_CODE
  ).toLowerCase();
  const canonicalPath = buildLocalizedPathname({
    pathnameWithoutLocale: input.pathnameWithoutLocale,
    locale: defaultLocale,
    defaultLocale,
  });
  const canonical = absoluteSiteUrl(canonicalPath);

  const languages: Record<string, string> = {};
  const ready = new Set(
    input.translationReadyLocales.map((code) => code.toLowerCase()),
  );

  // Always self-reference default when we have an origin.
  if (canonical && ready.has(defaultLocale)) {
    languages[defaultLocale] = canonical;
  } else if (canonical) {
    // English canonical still emitted as self even when registry has no required
    // fields — default language page exists.
    languages[defaultLocale] = canonical;
  }

  for (const locale of ready) {
    if (locale === defaultLocale) continue;
    const path = buildLocalizedPathname({
      pathnameWithoutLocale: input.pathnameWithoutLocale,
      locale,
      defaultLocale,
    });
    const abs = absoluteSiteUrl(path);
    if (abs) {
      languages[locale] = abs;
    }
  }

  return { canonical, languages };
}
