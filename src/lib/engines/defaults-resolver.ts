import {
  DEFAULT_TOUR_PRICING_LEVELS,
  type EngineGlobalDefaults,
  type ResolvedEngineDefaults,
} from "@/types/booking-engine";
import {
  DEFAULT_GLOBAL_AVAILABILITY_DEFAULTS,
  DEFAULT_GLOBAL_PRICING_DEFAULTS,
  parseGlobalAvailabilityDefaults,
  parseGlobalPricingDefaults,
} from "@/lib/engines/settings-validation";

export const FALLBACK_ENGINE_DEFAULTS: ResolvedEngineDefaults = {
  currencyCode: "USD",
  timezone: "Asia/Dubai",
  cancellationPolicyId: null,
  holdMinutes: 15,
  cutoffHours: 24,
  taxRateBps: 0,
  taxInclusive: true,
  confirmationMode: "instant",
  tourPricingLevels: DEFAULT_TOUR_PRICING_LEVELS,
  isRefundable: true,
  pricingDefaults: DEFAULT_GLOBAL_PRICING_DEFAULTS,
  availabilityDefaults: DEFAULT_GLOBAL_AVAILABILITY_DEFAULTS,
};

/**
 * Resolves effective defaults in strict precedence order:
 *   code fallback -> `scope = 'global'` DB row -> explicit individual-service overrides
 *
 * `scope = 'global'` is the single authoritative default row for all services
 * (including tours). Any legacy seeded category rows (such as `scope = 'tour'`)
 * are intentionally ignored so they can never shadow global settings.
 */
export function resolveEffectiveEngineDefaults(input: {
  globalRow?: EngineGlobalDefaults | null;
}): ResolvedEngineDefaults {
  const base = input.globalRow;

  return {
    currencyCode: base?.baseCurrency ?? FALLBACK_ENGINE_DEFAULTS.currencyCode,
    timezone: base?.defaultTimezone ?? FALLBACK_ENGINE_DEFAULTS.timezone,
    cancellationPolicyId:
      base?.defaultCancellationPolicyId ??
      FALLBACK_ENGINE_DEFAULTS.cancellationPolicyId,
    holdMinutes:
      base?.defaultHoldMinutes ?? FALLBACK_ENGINE_DEFAULTS.holdMinutes,
    cutoffHours:
      base?.defaultCutoffHours ?? FALLBACK_ENGINE_DEFAULTS.cutoffHours,
    taxRateBps: base?.defaultTaxRateBps ?? FALLBACK_ENGINE_DEFAULTS.taxRateBps,
    taxInclusive: base?.taxInclusive ?? FALLBACK_ENGINE_DEFAULTS.taxInclusive,
    confirmationMode:
      base?.defaultConfirmationMode ??
      FALLBACK_ENGINE_DEFAULTS.confirmationMode,
    tourPricingLevels:
      base?.defaultTourPricingLevels ??
      FALLBACK_ENGINE_DEFAULTS.tourPricingLevels,
    isRefundable:
      base?.defaultIsRefundable ?? FALLBACK_ENGINE_DEFAULTS.isRefundable,
    pricingDefaults: parseGlobalPricingDefaults(base?.pricingDefaults),
    availabilityDefaults: parseGlobalAvailabilityDefaults(
      base?.availabilityDefaults,
    ),
  };
}
