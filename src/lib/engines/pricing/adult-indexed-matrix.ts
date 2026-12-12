/**
 * NGK supports exactly one active adult_indexed pricing matrix per tour
 * pricing configuration. Inactive historical rows may remain stored.
 */

import type { TourPricingRule } from "@/types/booking-engine";

export type AdultIndexedMatrixResolution =
  | { status: "active"; rule: TourPricingRule }
  | { status: "inactive"; rule: TourPricingRule }
  | { status: "missing" }
  | { status: "duplicate_active"; rules: TourPricingRule[] };

/**
 * Resolve the editor/card matrix from rules already ordered by
 * priority ASC, created_at ASC (see loadTourPricingRules).
 */
export function resolveAdultIndexedMatrixForEditor(
  rules: readonly TourPricingRule[],
): AdultIndexedMatrixResolution {
  const adultIndexed = rules.filter((r) => r.pricingModel === "adult_indexed");
  const active = adultIndexed.filter((r) => r.isActive);
  if (active.length > 1) {
    return { status: "duplicate_active", rules: active };
  }
  if (active.length === 1) {
    return { status: "active", rule: active[0]! };
  }
  if (adultIndexed.length > 0) {
    return { status: "inactive", rule: adultIndexed[0]! };
  }
  return { status: "missing" };
}

export const DUPLICATE_ACTIVE_ADULT_INDEXED_MESSAGE =
  "This tour already has an active adult-indexed pricing matrix. Only one active matrix is allowed per tour.";
