/**
 * Tour Card Reference Pax Tier — display-only helpers.
 * Does not change booking quotes or shared engine defaults.
 */

import { MAX_TOUR_PRICING_LEVELS } from "@/types/booking-engine";

export const DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER = 20;

export type TourCardReferencePriceOk = {
  ok: true;
  tourId: string;
  paxTier: number;
  currencyCode: string;
  /** Stored matrix adult unit at the exact pax tier (major currency units). */
  priceMajor: number;
  adultUnitMinor: number;
};

export type TourCardReferencePriceUnavailable = {
  ok: false;
  tourId: string;
  code:
    | "tour_unavailable"
    | "pricing_inactive"
    | "no_matching_rule"
    | "missing_pricing_level"
    | "invalid_response";
  paxTier?: number;
};

export type TourCardReferencePriceResult =
  | TourCardReferencePriceOk
  | TourCardReferencePriceUnavailable;

export function validateTourCardReferencePaxTier(
  raw: unknown,
): { ok: true; value: number } | { ok: false; error: string } {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim() !== ""
        ? Number(raw)
        : NaN;
  if (!Number.isInteger(num) || num < 1 || num > MAX_TOUR_PRICING_LEVELS) {
    return {
      ok: false,
      error: `Tour card reference pax tier must be an integer between 1 and ${MAX_TOUR_PRICING_LEVELS}.`,
    };
  }
  return { ok: true, value: num };
}

/**
 * Effective card reference pax tier:
 * override when enabled + valid, otherwise Tour Manager global setting.
 */
export function resolveEffectiveTourCardReferencePaxTier(input: {
  globalPaxTier: number;
  overrideEnabled: boolean;
  overridePaxTier: number | null | undefined;
}): number {
  if (
    input.overrideEnabled &&
    typeof input.overridePaxTier === "number" &&
    Number.isInteger(input.overridePaxTier) &&
    input.overridePaxTier >= 1 &&
    input.overridePaxTier <= MAX_TOUR_PRICING_LEVELS
  ) {
    return input.overridePaxTier;
  }
  const global = Number.isInteger(input.globalPaxTier)
    ? input.globalPaxTier
    : DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER;
  if (global < 1 || global > MAX_TOUR_PRICING_LEVELS) {
    return DEFAULT_TOUR_CARD_REFERENCE_PAX_TIER;
  }
  return global;
}

/** Convert minor units to major display units (no rounding invention). */
export function minorToMajorCurrencyUnits(minor: number): number {
  return minor / 100;
}

export function parseTourCardReferencePriceItems(
  raw: unknown,
): TourCardReferencePriceResult[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];

  const out: TourCardReferencePriceResult[] = [];
  for (const entry of items) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const tourId = typeof rec.tourId === "string" ? rec.tourId : "";
    if (!tourId) continue;

    if (rec.ok === true) {
      const adultUnitMinor =
        typeof rec.adultUnitMinor === "number"
          ? Math.trunc(rec.adultUnitMinor)
          : NaN;
      const paxTier =
        typeof rec.paxTier === "number" ? Math.trunc(rec.paxTier) : NaN;
      const currencyCode =
        typeof rec.currencyCode === "string" && rec.currencyCode.trim()
          ? rec.currencyCode.trim().toUpperCase()
          : "";
      if (
        !Number.isFinite(adultUnitMinor) ||
        adultUnitMinor < 0 ||
        !Number.isInteger(paxTier) ||
        !currencyCode
      ) {
        out.push({ ok: false, tourId, code: "invalid_response" });
        continue;
      }
      out.push({
        ok: true,
        tourId,
        paxTier,
        currencyCode,
        adultUnitMinor,
        priceMajor: minorToMajorCurrencyUnits(adultUnitMinor),
      });
      continue;
    }

    const codeRaw = typeof rec.code === "string" ? rec.code : "invalid_response";
    const code: TourCardReferencePriceUnavailable["code"] =
      codeRaw === "tour_unavailable" ||
      codeRaw === "pricing_inactive" ||
      codeRaw === "no_matching_rule" ||
      codeRaw === "missing_pricing_level"
        ? codeRaw
        : "invalid_response";
    const paxTier =
      typeof rec.paxTier === "number" && Number.isInteger(rec.paxTier)
        ? rec.paxTier
        : undefined;
    out.push({ ok: false, tourId, code, paxTier });
  }
  return out;
}
