import "server-only";

import { headers } from "next/headers";
import {
  directionForLocale,
  NGK_DIR_HEADER,
  NGK_LOCALE_HEADER,
  NGK_PATHNAME_HEADER,
} from "@/lib/i18n/locale-headers";
import { DEFAULT_FALLBACK_LANGUAGE_CODE, type TextDirection } from "@/types/locales";

export {
  directionForLocale,
  NGK_DIR_HEADER,
  NGK_LOCALE_HEADER,
  NGK_PATHNAME_HEADER,
} from "@/lib/i18n/locale-headers";

export async function getRequestLocale(): Promise<{
  locale: string;
  direction: TextDirection;
  pathnameWithoutLocale: string;
}> {
  const h = await headers();
  const locale = (
    h.get(NGK_LOCALE_HEADER) ?? DEFAULT_FALLBACK_LANGUAGE_CODE
  ).toLowerCase();
  const direction =
    (h.get(NGK_DIR_HEADER) as TextDirection | null) ?? directionForLocale(locale);
  const pathnameWithoutLocale = h.get(NGK_PATHNAME_HEADER) ?? "/";
  return { locale, direction, pathnameWithoutLocale };
}
