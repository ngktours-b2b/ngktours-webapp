import { type TextDirection } from "@/types/locales";

/** Request header set by `src/proxy.ts` for the active storefront locale. */
export const NGK_LOCALE_HEADER = "x-ngk-locale";
export const NGK_DIR_HEADER = "x-ngk-dir";
export const NGK_PATHNAME_HEADER = "x-ngk-pathname";

/** Fallback direction when CMS language metadata is unavailable. */
export function directionForLocale(locale: string): TextDirection {
  return locale.toLowerCase() === "ar" ? "rtl" : "ltr";
}
