import type { TextDirection } from "@/types/locales";

/**
 * After a soft locale navigation settles, refresh only when the URL locale
 * matches the requested target but server layout props are still stale.
 * Skips while the push transition is in flight to avoid racing the first RSC.
 */
export function shouldRefreshAfterLocaleNavigation(options: {
  pendingLocaleTarget: string | null;
  pathLocale: string;
  serverLocale: string;
  isLocaleTransitionPending: boolean;
}): boolean {
  if (options.isLocaleTransitionPending) return false;
  if (!options.pendingLocaleTarget) return false;
  if (options.pathLocale !== options.pendingLocaleTarget) return false;
  return options.serverLocale !== options.pendingLocaleTarget;
}

/** Whether a language change may start (does not consider currency pending). */
export function canStartLocaleChange(options: {
  isLocalePending: boolean;
  nextCode: string;
  currentLocale: string;
  enabledLanguageCodes: readonly string[];
}): boolean {
  if (options.isLocalePending) return false;
  if (options.nextCode === options.currentLocale) return false;
  return options.enabledLanguageCodes.includes(options.nextCode);
}

/** Whether a currency change may start (does not consider language pending). */
export function canStartCurrencyChange(options: {
  canViewPrices: boolean;
  isCurrencyPending: boolean;
  nextCode: string;
  currentCurrencyCode: string;
  selectableCurrencyCodes: readonly string[];
}): boolean {
  if (!options.canViewPrices || options.isCurrencyPending) return false;
  if (options.nextCode === options.currentCurrencyCode) return false;
  return options.selectableCurrencyCodes.includes(options.nextCode);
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
