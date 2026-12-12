import type { PublicGlobalCountry } from "@/types/global-items";
import { isValidCountryAlpha2 } from "@/lib/global-items/countries/validation";

const SAFE_FLAG_KEY_REGEX = /^[a-z0-9-]+$/;

/**
 * Resolve the local same-origin 4:3 SVG flag path for a country.
 * Returns null if the flag asset key is missing or unsafe so callers render
 * the deterministic fallback badge.
 */
export function getCountryFlagSrc(
  countryOrCode: Pick<PublicGlobalCountry, "codeAlpha2" | "flagAsset"> | string | null | undefined,
): string | null {
  if (!countryOrCode) return null;

  const rawKey =
    typeof countryOrCode === "string"
      ? countryOrCode
      : countryOrCode.flagAsset || countryOrCode.codeAlpha2;

  const normalized = rawKey.trim().toLowerCase().replace(/\.svg$/i, "");
  if (!normalized || !SAFE_FLAG_KEY_REGEX.test(normalized)) {
    return null;
  }

  return `/flags/4x3/${normalized}.svg`;
}

export function getCountryByCode<T extends PublicGlobalCountry>(
  countries: readonly T[],
  code: string | null | undefined,
): T | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  return countries.find((c) => c.codeAlpha2 === normalized) ?? null;
}

export function getCountryNameByCode<T extends PublicGlobalCountry>(
  countries: readonly T[],
  code: string | null | undefined,
): string | null {
  return getCountryByCode(countries, code)?.name ?? null;
}

function normalizeLookupName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

/**
 * Backward-compatible resolver for values that may be stored either as an ISO
 * alpha-2 code ("AE") or a legacy full English country name ("United Arab Emirates").
 *
 * Returns the matched ISO alpha-2 code or `null` when unknown — never guesses.
 */
export function resolveCountryCode<T extends PublicGlobalCountry>(
  rawValue: string | null | undefined,
  countries: readonly T[],
): string | null {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  if (isValidCountryAlpha2(upper)) {
    const byAlpha2 = countries.find((c) => c.codeAlpha2 === upper);
    if (byAlpha2) return byAlpha2.codeAlpha2;
  }

  if (/^[A-Z]{3}$/.test(upper)) {
    const byAlpha3 = countries.find((c) => c.codeAlpha3 === upper);
    if (byAlpha3) return byAlpha3.codeAlpha2;
  }

  const targetName = normalizeLookupName(trimmed);
  const byName = countries.find((c) => normalizeLookupName(c.name) === targetName);
  return byName ? byName.codeAlpha2 : null;
}

/**
 * Resolve display text for a stored country/nationality value:
 * - If it matches a known country (by alpha-2 or legacy name), returns its canonical name.
 * - Otherwise preserves the original non-empty string safely without discarding data.
 */
export function resolveCountryDisplayLabel<T extends PublicGlobalCountry>(
  rawValue: string | null | undefined,
  countries: readonly T[],
): string {
  if (!rawValue || !rawValue.trim()) return "";
  const code = resolveCountryCode(rawValue, countries);
  if (code) {
    return getCountryNameByCode(countries, code) ?? rawValue.trim();
  }
  return rawValue.trim();
}

/**
 * Normalize a stored/submitted country or nationality value on save:
 * - Resolves known ISO alpha-2, ISO alpha-3, or legacy full English country names to canonical ISO alpha-2.
 * - Preserves unknown non-empty legacy values as-is without guessing or discarding data.
 */
export function normalizeCountryValueForSave<T extends PublicGlobalCountry>(
  rawValue: string | null | undefined,
  countries: readonly T[],
): string {
  if (!rawValue) return "";
  const trimmed = rawValue.trim();
  if (!trimmed) return "";
  return resolveCountryCode(trimmed, countries) ?? trimmed;
}

export function filterGlobalCountries<T extends PublicGlobalCountry>(
  countries: readonly T[],
  query: string,
): T[] {
  const q = normalizeLookupName(query);
  if (!q) return [...countries];
  return countries.filter((country) => {
    const name = normalizeLookupName(country.name);
    if (name.includes(q)) return true;
    if (country.codeAlpha2.toLowerCase().includes(q)) return true;
    if (country.codeAlpha3 && country.codeAlpha3.toLowerCase().includes(q)) {
      return true;
    }
    return false;
  });
}
