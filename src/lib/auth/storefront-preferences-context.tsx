"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  buildLocaleSwitchPathname,
  resolveStorefrontLocale,
} from "@/lib/i18n/locale-path";
import { directionForLocale } from "@/lib/i18n/locale-headers";
import type { PublicCurrency } from "@/types/currency";
import { CURRENCY_COOKIE_NAME } from "@/types/currency";
import type { PublicLanguage, TextDirection } from "@/types/locales";
import { DEFAULT_FALLBACK_LANGUAGE_CODE, LOCALE_COOKIE_NAME } from "@/types/locales";

type StorefrontPreferencesValue = {
  locale: string;
  languages: PublicLanguage[];
  currencies: PublicCurrency[];
  selectableCurrencies: PublicCurrency[];
  currencyCode: string;
  canViewPrices: boolean;
  defaultLanguageCode: string;
  /** True while a language/currency soft update is in flight. */
  isPreferencePending: boolean;
  setCurrencyCode: (code: string) => void;
  setLocale: (code: string) => void;
};

const StorefrontPreferencesContext =
  createContext<StorefrontPreferencesValue | null>(null);

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
}

function resolveDirection(
  locale: string,
  languages: readonly PublicLanguage[],
): TextDirection {
  const match = languages.find((language) => language.code === locale);
  return match?.direction ?? directionForLocale(locale);
}

/** Soft navigations do not re-render root `<html>`; keep lang/dir in sync. */
export function applyDocumentLocaleAttributes(
  locale: string,
  direction: TextDirection,
): void {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  if (html.lang !== locale) {
    html.lang = locale;
  }
  if (html.dir !== direction) {
    html.dir = direction;
  }
}

type ProviderProps = {
  locale: string;
  languages: PublicLanguage[];
  currencies: PublicCurrency[];
  selectableCurrencies: PublicCurrency[];
  initialCurrencyCode: string;
  canViewPrices: boolean;
  defaultLanguageCode: string;
  children: ReactNode;
};

export function StorefrontPreferencesProvider({
  locale: serverLocale,
  languages,
  currencies,
  selectableCurrencies,
  initialCurrencyCode,
  canViewPrices,
  defaultLanguageCode,
  children,
}: ProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPreferencePending, startPreferenceTransition] = useTransition();
  const [currencyCode, setCurrencyCodeState] = useState(initialCurrencyCode);
  /** Optimistic language until the URL catches up after soft navigation. */
  const [optimisticLocale, setOptimisticLocale] = useState<string | null>(null);
  /** One-shot refresh after the localized URL is active (rewrite can leave RSC stale). */
  const [needsLocaleRefresh, setNeedsLocaleRefresh] = useState(false);

  const defaultLocale = defaultLanguageCode || DEFAULT_FALLBACK_LANGUAGE_CODE;
  const enabledLocales = useMemo(
    () => languages.map((language) => language.code),
    [languages],
  );

  // URL is the storefront locale source of truth (English unprefixed).
  const pathLocale = useMemo(
    () =>
      resolveStorefrontLocale({
        pathname,
        defaultLocale,
        enabledLocales,
      }).locale,
    [pathname, defaultLocale, enabledLocales],
  );

  // Prefer optimistic → path → last server prop so the checkmark moves immediately.
  const locale = optimisticLocale ?? pathLocale ?? serverLocale;

  // Keep client currency aligned with the server cookie after soft refresh.
  useEffect(() => {
    setCurrencyCodeState(initialCurrencyCode);
  }, [initialCurrencyCode]);

  // Clear optimistic language once the URL or server locale catches up.
  useEffect(() => {
    if (!optimisticLocale) return;
    if (
      pathLocale === optimisticLocale ||
      serverLocale === optimisticLocale
    ) {
      setOptimisticLocale(null);
    }
  }, [optimisticLocale, pathLocale, serverLocale]);

  // After locale URL lands, refresh only if server layout props are still stale.
  useEffect(() => {
    if (!needsLocaleRefresh) return;
    if (optimisticLocale) return;
    if (pathLocale !== locale) return;
    setNeedsLocaleRefresh(false);
    if (serverLocale === pathLocale) return;
    startPreferenceTransition(() => {
      router.refresh();
    });
  }, [needsLocaleRefresh, optimisticLocale, pathLocale, locale, serverLocale, router]);

  // Sync document attributes with the committed/display locale.
  useEffect(() => {
    applyDocumentLocaleAttributes(locale, resolveDirection(locale, languages));
  }, [locale, languages]);

  const setCurrencyCode = useCallback(
    (code: string) => {
      if (!canViewPrices || isPreferencePending) return;
      const allowed = selectableCurrencies.some((currency) => currency.code === code);
      if (!allowed) return;
      if (code === currencyCode) return;

      writeCookie(CURRENCY_COOKIE_NAME, code);
      // Keep the selector on the previous currency until refresh returns new server prefs.
      startPreferenceTransition(() => {
        router.refresh();
      });
    },
    [
      canViewPrices,
      currencyCode,
      isPreferencePending,
      router,
      selectableCurrencies,
    ],
  );

  const setLocale = useCallback(
    (code: string) => {
      if (isPreferencePending) return;
      const enabled = languages.some((language) => language.code === code);
      if (!enabled) return;
      if (code === locale) return;

      writeCookie(LOCALE_COOKIE_NAME, code);
      setOptimisticLocale(code);
      applyDocumentLocaleAttributes(code, resolveDirection(code, languages));

      const nextPath = buildLocaleSwitchPathname({
        currentPathname: pathname,
        nextLocale: code,
        defaultLocale,
        enabledLocales,
      });

      startPreferenceTransition(() => {
        if (nextPath === pathname) {
          router.refresh();
          return;
        }
        setNeedsLocaleRefresh(true);
        router.push(nextPath, { scroll: false });
      });
    },
    [
      defaultLocale,
      enabledLocales,
      isPreferencePending,
      languages,
      locale,
      pathname,
      router,
    ],
  );

  const value = useMemo(
    () => ({
      locale,
      languages,
      currencies,
      selectableCurrencies,
      // Currency selection never grants price access.
      currencyCode: canViewPrices ? currencyCode : "USD",
      canViewPrices,
      defaultLanguageCode,
      isPreferencePending: isPreferencePending || optimisticLocale !== null,
      setCurrencyCode,
      setLocale,
    }),
    [
      locale,
      languages,
      currencies,
      selectableCurrencies,
      currencyCode,
      canViewPrices,
      defaultLanguageCode,
      isPreferencePending,
      optimisticLocale,
      setCurrencyCode,
      setLocale,
    ],
  );

  return (
    <StorefrontPreferencesContext.Provider value={value}>
      {children}
    </StorefrontPreferencesContext.Provider>
  );
}

export function useStorefrontPreferences(): StorefrontPreferencesValue {
  const ctx = useContext(StorefrontPreferencesContext);
  if (!ctx) {
    throw new Error("useStorefrontPreferences must be used within provider");
  }
  return ctx;
}

export function useOptionalStorefrontPreferences(): StorefrontPreferencesValue | null {
  return useContext(StorefrontPreferencesContext);
}
