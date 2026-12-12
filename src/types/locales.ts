export type TextDirection = "ltr" | "rtl";

export type CmsLanguage = {
  id: string;
  code: string;
  name: string;
  nativeName: string;
  direction: TextDirection;
  isEnabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type PublicLanguage = {
  code: string;
  name: string;
  nativeName: string;
  direction: TextDirection;
  isDefault: boolean;
  sortOrder: number;
};

export const LOCALE_COOKIE_NAME = "ngk_locale";
export const DEFAULT_FALLBACK_LANGUAGE_CODE = "en";
