"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  applyDocumentLocaleAttributes,
  canStartCurrencyChange,
  canStartLocaleChange,
  shouldRefreshAfterLocaleNavigation,
} from "@/lib/auth/storefront-preferences-logic";
import {
  buildLocaleSwitchHref,
  buildLocaleSwitchPathname,
  resolveStorefrontLocale,
} from "@/lib/i18n/locale-path";
import { directionForLocale } from "@/lib/i18n/locale-headers";
import type { PublicCurrency } from "@/types/currency";
import { CURRENCY_COOKIE_NAME } from "@/types/currency";
import type { PublicLanguage, TextDirection } from "@/types/locales";
import { DEFAULT_FALLBACK_LANGUAGE_CODE, LOCALE_COOKIE_NAME } from "@/types/locales";

export {
  applyDocumentLocaleAttributes,
  canStartCurrencyChange,
  canStartLocaleChange,
  shouldRefreshAfterLocaleNavigation,
} from "@/lib/auth/storefront-preferences-logic";

type StorefrontPreferencesValue = {
  locale: string;
  languages: PublicLanguage[];
  currencies: PublicCurrency[];
  selectableCurrencies: PublicCurrency[];
  currencyCode: string;
  canViewPrices: boolean;
  defaultLanguageCode: string;
  /** True while a language soft update is in flight. */
  isLocalePending: boolean;
  /** True while a currency soft update is in flight. */
  isCurrencyPending: boolean;
  /**
   * True while either preference soft update is in flight.
   * Prefer `isLocalePending` / `isCurrencyPending` for control disabling.
   */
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
  const [isLocaleTransitionPending, startLocaleTransition] = useTransition();
  const [isCurrencyTransitionPending, startCurrencyTransition] = useTransition();
  const [currencyCode, setCurrencyCodeState] = useState(initialCurrencyCode);
  /** Optimistic language until the URL catches up after soft navigation. */
  const [optimisticLocale, setOptimisticLocale] = useState<string | null>(null);
  /**
   * Target locale for a soft push. Ref-only so refresh gating does not need
   * effect-driven setState; UI pending uses the transition + optimistic flags.
   */
  const pendingLocaleTargetRef = useRef<string | null>(null);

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

  // Clear optimistic language once the URL or server locale catches up (render-time).
  if (
    optimisticLocale !== null &&
    (pathLocale === optimisticLocale || serverLocale === optimisticLocale)
  ) {
    setOptimisticLocale(null);
  }

  // Prefer optimistic → path → last server prop so the checkmark moves immediately.
  const locale = optimisticLocale ?? pathLocale ?? serverLocale;

  const isLocalePending =
    isLocaleTransitionPending || optimisticLocale !== null;
  const isCurrencyPending = isCurrencyTransitionPending;

  // Keep client currency aligned with the server cookie after soft refresh.
  if (currencyCode !== initialCurrencyCode) {
    setCurrencyCodeState(initialCurrencyCode);
  }

  // After locale navigation settles, refresh only if server props stayed stale.
  useEffect(() => {
    const pendingLocaleTarget = pendingLocaleTargetRef.current;
    if (!pendingLocaleTarget || isLocaleTransitionPending) return;

    if (pathLocale !== pendingLocaleTarget) {
      // Navigation abandoned or superseded (e.g. user clicked another link).
      if (optimisticLocale === null) {
        pendingLocaleTargetRef.current = null;
      }
      return;
    }

    if (serverLocale === pendingLocaleTarget) {
      pendingLocaleTargetRef.current = null;
      return;
    }

    if (
      !shouldRefreshAfterLocaleNavigation({
        pendingLocaleTarget,
        pathLocale,
        serverLocale,
        isLocaleTransitionPending,
      })
    ) {
      return;
    }

    pendingLocaleTargetRef.current = null;
    startLocaleTransition(() => {
      router.refresh();
    });
  }, [
    pathLocale,
    serverLocale,
    isLocaleTransitionPending,
    optimisticLocale,
    router,
  ]);

  // Sync document attributes with the committed/display locale.
  useEffect(() => {
    applyDocumentLocaleAttributes(locale, resolveDirection(locale, languages));
  }, [locale, languages]);

  const setCurrencyCode = useCallback(
    (code: string) => {
      if (
        !canStartCurrencyChange({
          canViewPrices,
          isCurrencyPending: isCurrencyTransitionPending,
          nextCode: code,
          currentCurrencyCode: currencyCode,
          selectableCurrencyCodes: selectableCurrencies.map((c) => c.code),
        })
      ) {
        return;
      }

      writeCookie(CURRENCY_COOKIE_NAME, code);
      // Keep the selector on the previous currency until refresh returns new server prefs.
      startCurrencyTransition(() => {
        router.refresh();
      });
    },
    [
      canViewPrices,
      currencyCode,
      isCurrencyTransitionPending,
      router,
      selectableCurrencies,
    ],
  );

  const setLocale = useCallback(
    (code: string) => {
      if (
        !canStartLocaleChange({
          isLocalePending,
          nextCode: code,
          currentLocale: locale,
          enabledLanguageCodes: languages.map((language) => language.code),
        })
      ) {
        return;
      }

      writeCookie(LOCALE_COOKIE_NAME, code);
      setOptimisticLocale(code);
      applyDocumentLocaleAttributes(code, resolveDirection(code, languages));

      const nextPathname = buildLocaleSwitchPathname({
        currentPathname: pathname,
        nextLocale: code,
        defaultLocale,
        enabledLocales,
      });
      const search =
        typeof window !== "undefined" ? window.location.search : "";
      const hash = typeof window !== "undefined" ? window.location.hash : "";
      const nextHref = buildLocaleSwitchHref({
        currentPathname: pathname,
        nextLocale: code,
        defaultLocale,
        enabledLocales,
        search,
        hash,
      });

      pendingLocaleTargetRef.current = code;
      startLocaleTransition(() => {
        if (nextPathname === pathname) {
          // Same localized path (e.g. already on target prefix shape) — refresh only.
          router.refresh();
          return;
        }
        router.push(nextHref, { scroll: false });
      });
    },
    [
      defaultLocale,
      enabledLocales,
      isLocalePending,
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
      isLocalePending,
      isCurrencyPending,
      isPreferencePending: isLocalePending || isCurrencyPending,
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
      isLocalePending,
      isCurrencyPending,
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
