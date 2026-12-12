import type {
  TranslationCompleteness,
  TranslationLocalePayload,
  TranslationMap,
  TranslatableFieldRegistry,
} from "@/types/translations";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";

function isNonEmptyValue(value: unknown): boolean {
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.some((item) => isNonEmptyValue(item));
  }
  return value !== null && value !== undefined;
}

export function hasTranslation(
  translations: TranslationMap | null | undefined,
  locale: string,
  field: string,
): boolean {
  const localeKey = locale.toLowerCase();
  if (localeKey === DEFAULT_FALLBACK_LANGUAGE_CODE) {
    return false;
  }
  const payload = translations?.[localeKey];
  if (!payload || !(field in payload)) {
    return false;
  }
  return isNonEmptyValue(payload[field]);
}

export function resolveTranslation(options: {
  english: Record<string, unknown>;
  translations?: TranslationMap | null;
  locale: string;
  field: string;
}): unknown {
  const locale = options.locale.toLowerCase();
  if (locale !== DEFAULT_FALLBACK_LANGUAGE_CODE) {
    const localized = options.translations?.[locale]?.[options.field];
    if (isNonEmptyValue(localized)) {
      return localized;
    }
  }
  return options.english[options.field];
}

export function resolveTranslationString(options: {
  english: Record<string, unknown>;
  translations?: TranslationMap | null;
  locale: string;
  field: string;
  fallback?: string;
}): string {
  const value = resolveTranslation(options);
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  if (typeof options.fallback === "string") {
    return options.fallback;
  }
  const english = options.english[options.field];
  return typeof english === "string" ? english : "";
}

/** Merge-safe: set one field on one locale without touching sibling locales. */
export function setTranslationField(
  map: TranslationMap | null | undefined,
  locale: string,
  field: string,
  value: unknown,
): TranslationMap {
  const localeKey = locale.toLowerCase();
  const next: TranslationMap = { ...(map ?? {}) };
  const current: TranslationLocalePayload = {
    ...(next[localeKey] ?? {}),
  };
  current[field] = value;
  next[localeKey] = current;
  return next;
}

/** Replace one locale payload entirely; other locales unchanged. */
export function replaceLocaleTranslations(
  map: TranslationMap | null | undefined,
  locale: string,
  payload: TranslationLocalePayload,
): TranslationMap {
  const localeKey = locale.toLowerCase();
  return {
    ...(map ?? {}),
    [localeKey]: { ...payload },
  };
}

export function translationCompleteness(options: {
  registry: TranslatableFieldRegistry;
  english: Record<string, unknown>;
  translations?: TranslationMap | null;
  locale: string;
}): TranslationCompleteness {
  const locale = options.locale.toLowerCase();
  const requiredFields = options.registry.fields.filter(
    (field) => field.requiredForCompleteness,
  );
  const missingKeys: string[] = [];

  for (const field of requiredFields) {
    const value =
      locale === DEFAULT_FALLBACK_LANGUAGE_CODE
        ? options.english[field.key]
        : options.translations?.[locale]?.[field.key];
    if (!isNonEmptyValue(value)) {
      missingKeys.push(field.key);
    }
  }

  const required = requiredFields.length;
  const filled = required - missingKeys.length;
  return {
    locale,
    required,
    filled,
    missingKeys,
    isComplete: missingKeys.length === 0,
    ratio: required === 0 ? 1 : filled / required,
  };
}

/** Whether hreflang may advertise this locale for the entity. */
export function isTranslationReadyForHreflang(options: {
  registry: TranslatableFieldRegistry;
  english: Record<string, unknown>;
  translations?: TranslationMap | null;
  locale: string;
  languageEnabled: boolean;
}): boolean {
  if (!options.languageEnabled) {
    return false;
  }
  return translationCompleteness(options).isComplete;
}
