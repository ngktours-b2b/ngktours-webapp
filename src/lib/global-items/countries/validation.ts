const ALPHA2_REGEX = /^[A-Z]{2}$/;
const ALPHA3_REGEX = /^[A-Z]{3}$/;
const FLAG_ASSET_REGEX = /^[a-z0-9/_.-]{1,120}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function isValidCountryAlpha2(value: string): boolean {
  return ALPHA2_REGEX.test(value.trim().toUpperCase());
}

export function isValidCountryAlpha3(value: string): boolean {
  return ALPHA3_REGEX.test(value.trim().toUpperCase());
}

export function parseCountryAlpha2(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "ISO alpha-2 country code is required." };
  }
  const normalized = raw.trim().toUpperCase();
  if (!ALPHA2_REGEX.test(normalized)) {
    return {
      ok: false,
      error: "ISO alpha-2 code must be exactly 2 uppercase letters (e.g. AE).",
    };
  }
  return { ok: true, value: normalized };
}

export function parseOptionalCountryAlpha3(
  raw: unknown,
): ValidationResult<string | null> {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "ISO alpha-3 code must be a string." };
  }
  const normalized = raw.trim().toUpperCase();
  if (!normalized) {
    return { ok: true, value: null };
  }
  if (!ALPHA3_REGEX.test(normalized)) {
    return {
      ok: false,
      error: "ISO alpha-3 code must be exactly 3 uppercase letters (e.g. ARE).",
    };
  }
  return { ok: true, value: normalized };
}

export function parseCountryName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "Country name is required." };
  }
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (normalized.length < 1 || normalized.length > 120) {
    return {
      ok: false,
      error: "Country name must be between 1 and 120 characters.",
    };
  }
  return { ok: true, value: normalized };
}

export function parseOptionalFlagAsset(
  raw: unknown,
  fallbackAlpha2?: string,
): ValidationResult<string | null> {
  if (raw === null || raw === undefined) {
    return {
      ok: true,
      value: fallbackAlpha2 ? fallbackAlpha2.trim().toLowerCase() : null,
    };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Flag asset reference must be a string." };
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return {
      ok: true,
      value: fallbackAlpha2 ? fallbackAlpha2.trim().toLowerCase() : null,
    };
  }
  if (
    !FLAG_ASSET_REGEX.test(normalized) ||
    normalized.includes("..") ||
    normalized.startsWith("/")
  ) {
    return {
      ok: false,
      error: "Flag asset reference contains invalid characters.",
    };
  }
  return { ok: true, value: normalized };
}

export function parseCountrySortOrder(raw: unknown): ValidationResult<number> {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim() !== ""
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;

  if (!Number.isInteger(num) || num < 0 || num > 100000) {
    return {
      ok: false,
      error: "Sort order must be a whole number between 0 and 100000.",
    };
  }
  return { ok: true, value: num };
}

export function parseOptionalCountryId(
  raw: unknown,
): ValidationResult<string | null> {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Invalid country identifier." };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!UUID_REGEX.test(trimmed)) {
    return { ok: false, error: "Invalid country identifier." };
  }
  return { ok: true, value: trimmed };
}

export function parseReorderCountryIds(
  raw: unknown,
): ValidationResult<string[]> {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 500) {
    return { ok: false, error: "Provide between 1 and 500 country ids to reorder." };
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !UUID_REGEX.test(item.trim())) {
      return { ok: false, error: "Reorder list contains an invalid country id." };
    }
    const id = item.trim();
    if (seen.has(id)) {
      return { ok: false, error: "Reorder list contains duplicate country ids." };
    }
    seen.add(id);
    cleaned.push(id);
  }
  return { ok: true, value: cleaned };
}
