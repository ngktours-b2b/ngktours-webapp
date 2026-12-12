import type { ValidationResult } from "@/lib/validation/cms";
import type { TextDirection } from "@/types/locales";

/**
 * Well-formed BCP-47 language tags (language[-script][-region][-variant…]).
 * Primary language subtag must be lowercase ISO 639 (2–3 letters).
 */
const BCP47_LANGUAGE_TAG_REGEX =
  /^[a-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|[0-9]{3}))?(-([A-Za-z0-9]{5,8}|[0-9][A-Za-z0-9]{3}))*$/;

const ISO4217_REGEX = /^[A-Z]{3}$/;
const POSITIVE_DECIMAL_REGEX = /^[0-9]+(\.[0-9]+)?$/;

export function isValidBcp47LanguageTag(code: string): boolean {
  return (
    code.length >= 2 &&
    code.length <= 35 &&
    BCP47_LANGUAGE_TAG_REGEX.test(code)
  );
}

export function parseLanguageCode(
  raw: FormDataEntryValue | string | null | undefined,
): ValidationResult<string> {
  const code =
    typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!isValidBcp47LanguageTag(code)) {
    return {
      ok: false,
      error: "Enter a valid BCP-47 language code (for example en, ar, or zh-Hans).",
    };
  }
  return { ok: true, data: code };
}

export function parseTextDirection(
  raw: FormDataEntryValue | string | null | undefined,
): ValidationResult<TextDirection> {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value !== "ltr" && value !== "rtl") {
    return { ok: false, error: "Text direction must be ltr or rtl." };
  }
  return { ok: true, data: value };
}

export function parseCurrencyCode(
  raw: FormDataEntryValue | string | null | undefined,
): ValidationResult<string> {
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!ISO4217_REGEX.test(code)) {
    return {
      ok: false,
      error: "Enter a valid ISO 4217 currency code (for example USD or AED).",
    };
  }
  return { ok: true, data: code };
}

export function parseDecimalPlaces(
  raw: FormDataEntryValue | string | number | null | undefined,
): ValidationResult<number> {
  const value =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;
  if (!Number.isInteger(value) || value < 0 || value > 4) {
    return {
      ok: false,
      error: "Decimal places must be an integer between 0 and 4.",
    };
  }
  return { ok: true, data: value };
}

/**
 * Positive decimal string for exchange rates. Rejects scientific notation and
 * floating-point coercion paths — callers must keep the string form.
 */
export function parseExchangeRateString(
  raw: FormDataEntryValue | string | null | undefined,
): ValidationResult<string> {
  const rate = typeof raw === "string" ? raw.trim() : "";
  if (!POSITIVE_DECIMAL_REGEX.test(rate)) {
    return {
      ok: false,
      error: "Exchange rate must be a positive decimal number (for example 3.6725).",
    };
  }
  if (rate === "0" || /^0+(\.0+)?$/.test(rate)) {
    return { ok: false, error: "Exchange rate must be greater than zero." };
  }
  const [whole, fraction = ""] = rate.split(".");
  if (whole.length > 12 || fraction.length > 12) {
    return {
      ok: false,
      error: "Exchange rate has too many digits (max 12 before and after the decimal).",
    };
  }
  return { ok: true, data: rate };
}

export function parseSortOrder(
  raw: FormDataEntryValue | string | number | null | undefined,
): ValidationResult<number> {
  const value =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;
  if (!Number.isInteger(value) || value < 0 || value > 100_000) {
    return {
      ok: false,
      error: "Sort order must be an integer between 0 and 100000.",
    };
  }
  return { ok: true, data: value };
}

export function parseBoundedDisplayName(
  raw: FormDataEntryValue | string | null | undefined,
  label: string,
  max = 80,
): ValidationResult<string> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value.length < 1 || value.length > max) {
    return {
      ok: false,
      error: `${label} must be between 1 and ${max} characters.`,
    };
  }
  return { ok: true, data: value };
}
