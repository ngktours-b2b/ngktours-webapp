import type { ValidationResult } from "@/lib/validation/cms";
import type {
  TranslationMap,
  TranslatableFieldRegistry,
} from "@/types/translations";
import { isValidBcp47LanguageTag } from "@/lib/validation/locales";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate a translations JSONB-shaped map. Optionally restrict keys to a registry
 * and known enabled locales (excluding canonical English, which lives in columns).
 */
export function parseTranslationMap(
  raw: unknown,
  options: {
    registry?: TranslatableFieldRegistry;
    allowedLocales?: readonly string[];
  } = {},
): ValidationResult<TranslationMap> {
  if (raw == null) {
    return { ok: true, data: {} };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Translations must be an object keyed by locale." };
  }

  const allowedLocales = options.allowedLocales
    ? new Set(options.allowedLocales.map((code) => code.toLowerCase()))
    : null;
  const allowedFields = options.registry
    ? new Set(options.registry.fields.map((field) => field.key))
    : null;

  const result: TranslationMap = {};

  for (const [localeRaw, payload] of Object.entries(raw)) {
    const locale = localeRaw.trim().toLowerCase();
    if (!isValidBcp47LanguageTag(locale)) {
      return {
        ok: false,
        error: `Invalid translation locale code: ${localeRaw}`,
      };
    }
    if (locale === DEFAULT_FALLBACK_LANGUAGE_CODE) {
      return {
        ok: false,
        error: "English content must use canonical English fields, not translations.en.",
      };
    }
    if (allowedLocales && !allowedLocales.has(locale)) {
      return {
        ok: false,
        error: `Locale ${locale} is not an allowed translation target.`,
      };
    }
    if (!isPlainObject(payload)) {
      return {
        ok: false,
        error: `Translations for ${locale} must be an object of field values.`,
      };
    }

    const localePayload: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(payload)) {
      if (allowedFields && !allowedFields.has(field)) {
        return {
          ok: false,
          error: `Unknown translation field "${field}" for locale ${locale}.`,
        };
      }
      if (typeof value === "string") {
        const def = options.registry?.fields.find((item) => item.key === field);
        if (def?.maxLength != null && value.length > def.maxLength) {
          return {
            ok: false,
            error: `${def.label} in ${locale} exceeds ${def.maxLength} characters.`,
          };
        }
        localePayload[field] = value;
        continue;
      }
      if (
        Array.isArray(value) &&
        value.every((item) => typeof item === "string")
      ) {
        localePayload[field] = value;
        continue;
      }
      if (value === null) {
        localePayload[field] = null;
        continue;
      }
      return {
        ok: false,
        error: `Unsupported translation value for ${locale}.${field}.`,
      };
    }
    result[locale] = localePayload;
  }

  return { ok: true, data: result };
}
