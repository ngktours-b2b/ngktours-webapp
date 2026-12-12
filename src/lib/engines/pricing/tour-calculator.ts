import {
  DEFAULT_TOUR_PRICING_LEVELS,
  type AppliedTourExtraLine,
  type BookingPricingSnapshotPayload,
  type GlobalPriceAdjustmentRule,
  type ResolvedEngineDefaults,
  type ServicePricingConfig,
  type TourDiscountRule,
  type TourPriceQuoteRequest,
  type TourPriceQuoteResult,
  type TourPricingLevel,
  type TourPricingRule,
  type TourPricingTierBracket,
} from "@/types/booking-engine";
import { parseTourPricingOverrideSettings } from "@/lib/engines/tour-settings-validation";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a YYYY-MM-DD calendar date and returns ISO weekday (1=Mon .. 7=Sun),
 * or null if invalid.
 */
export function parseIsoCalendarWeekday(dateStr: string): number | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const [yStr, mStr, dStr] = dateStr.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  const utcDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return utcDay === 0 ? 7 : utcDay;
}

/**
 * Parses calendar month (1..12) from a validated YYYY-MM-DD string.
 */
export function parseIsoCalendarMonth(dateStr: string): number {
  return Number(dateStr.slice(5, 7));
}

function isRuleApplicableForDateAndAdults(
  rule: TourPricingRule,
  serviceDate: string,
  isoWeekday: number,
  adults: number,
  children: number,
): boolean {
  if (!rule.isActive) return false;
  if (rule.validFrom && serviceDate < rule.validFrom) return false;
  if (rule.validTo && serviceDate > rule.validTo) return false;
  if (
    rule.daysOfWeek &&
    rule.daysOfWeek.length > 0 &&
    !rule.daysOfWeek.includes(isoWeekday)
  ) {
    return false;
  }

  // For adult_indexed pricing, adult quantity strictly determines eligibility;
  // child and infant quantities never affect the pricing index.
  const indexPax =
    rule.pricingModel === "adult_indexed" ? adults : adults + children;

  if (indexPax < rule.minPax) return false;
  if (rule.maxPax !== null && indexPax > rule.maxPax) return false;
  return true;
}

/**
 * Deterministic rule selection:
 * 1. Lowest `priority` number wins (e.g. 10 overrides 100).
 * 2. More specific date-bounded rules win over open-ended rules on tie.
 * 3. Stable tie-break by `id`.
 */
export function selectBestTourPricingRule(
  rules: readonly TourPricingRule[],
  serviceDate: string,
  isoWeekday: number,
  adults: number,
  children = 0,
): TourPricingRule | null {
  const matching = rules.filter((r) =>
    isRuleApplicableForDateAndAdults(r, serviceDate, isoWeekday, adults, children),
  );
  if (matching.length === 0) return null;

  matching.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aBounded = a.validFrom !== null || a.validTo !== null ? 0 : 1;
    const bBounded = b.validFrom !== null || b.validTo !== null ? 0 : 1;
    if (aBounded !== bBounded) return aBounded - bBounded;
    return a.id.localeCompare(b.id);
  });

  return matching[0] ?? null;
}

function parseTierBrackets(metadata: Record<string, unknown>): TourPricingTierBracket[] {
  const raw = metadata.tiers;
  if (!Array.isArray(raw)) return [];
  const tiers: TourPricingTierBracket[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const minPax = typeof rec.minPax === "number" ? Math.trunc(rec.minPax) : NaN;
    const maxPax =
      rec.maxPax === null || rec.maxPax === undefined
        ? null
        : typeof rec.maxPax === "number"
          ? Math.trunc(rec.maxPax)
          : NaN;
    const priceMinor =
      typeof rec.priceMinor === "number" ? Math.trunc(rec.priceMinor) : NaN;

    if (
      !Number.isFinite(minPax) ||
      minPax < 1 ||
      (maxPax !== null && (!Number.isFinite(maxPax) || maxPax < minPax)) ||
      !Number.isFinite(priceMinor) ||
      priceMinor < 0
    ) {
      continue;
    }
    tiers.push({ minPax, maxPax, priceMinor });
  }
  return tiers;
}

function isAdjustmentMatchingDate(
  rule: GlobalPriceAdjustmentRule,
  serviceDate: string,
  isoWeekday: number,
  calendarMonth: number,
): boolean {
  if (!rule.isActive) return false;
  if (rule.startDate && serviceDate < rule.startDate) return false;
  if (rule.endDate && serviceDate > rule.endDate) return false;
  if (rule.weekdays.length > 0 && !rule.weekdays.includes(isoWeekday)) {
    return false;
  }
  if (rule.months.length > 0 && !rule.months.includes(calendarMonth)) {
    return false;
  }
  return true;
}

function computeBpsMinor(baseMinor: number, bps: number): number {
  const safeBase = Math.max(0, Math.trunc(baseMinor));
  const safeBps = Math.max(0, Math.trunc(bps));
  if (safeBase === 0 || safeBps === 0) return 0;
  return Math.floor((safeBase * safeBps + 5000) / 10000);
}

function isTourDiscountMatchingDate(
  discount: TourDiscountRule,
  serviceDate: string,
  isoWeekday: number,
): boolean {
  if (!discount.isActive) return false;
  if (discount.startDate && serviceDate < discount.startDate) return false;
  if (discount.endDate && serviceDate > discount.endDate) return false;
  if (discount.weekdays.length > 0 && !discount.weekdays.includes(isoWeekday)) {
    return false;
  }
  return true;
}

/**
 * Computes exact minor-unit tax using basis points (0..10000; 500 = 5.00%).
 * Uses half-up rounding to stay consistent with `decimal-string.ts`.
 */
export function computeTaxMinor(
  taxableMinor: number,
  taxRateBps: number,
  taxInclusive: boolean,
): { taxMinor: number; totalMinor: number } {
  const safeBase = Math.max(0, Math.trunc(taxableMinor));
  const safeBps = Math.max(0, Math.min(10000, Math.trunc(taxRateBps)));
  if (safeBps === 0 || safeBase === 0) {
    return { taxMinor: 0, totalMinor: safeBase };
  }

  if (taxInclusive) {
    const denom = 10000 + safeBps;
    const taxMinor = Math.floor((safeBase * safeBps + Math.floor(denom / 2)) / denom);
    return { taxMinor, totalMinor: safeBase };
  }

  const taxMinor = Math.floor((safeBase * safeBps + 5000) / 10000);
  return { taxMinor, totalMinor: safeBase + taxMinor };
}

/**
 * Resolves the configured number of manually-entered pricing levels for a tour.
 * Default is 45 (Adult 1–45, Child 1–45); individual tours can increase to 60, 100, etc.
 */
export function resolveTourPricingLevelCount(
  config: Pick<ServicePricingConfig, "tourPricingLevelCount">,
  effectiveDefaults: Pick<ResolvedEngineDefaults, "tourPricingLevels">,
): number {
  return (
    config.tourPricingLevelCount ??
    effectiveDefaults.tourPricingLevels ??
    DEFAULT_TOUR_PRICING_LEVELS
  );
}

/**
 * Pure, deterministic Tour Pricing Engine quote calculation.
 *
 * Strict calculation order:
 * 1. Base passenger prices (adult-indexed 1..N for adults & children, infant default $0).
 * 2. Peak-day / seasonal adjustments (global inherited or tour-overridden).
 * 3. Tour discount (applies to adults & children only, never extras).
 * 4. Tour extras (fixed unit price * selected quantity, never discounted).
 * 5. Final total and applicable tax.
 */
export function calculateTourPriceQuote(input: {
  request: TourPriceQuoteRequest;
  config: ServicePricingConfig;
  rules: readonly TourPricingRule[];
  levels?: readonly TourPricingLevel[];
  effectiveDefaults: ResolvedEngineDefaults;
}): TourPriceQuoteResult {
  const { request, config, rules, levels = [], effectiveDefaults } = input;

  if (!config.isActive) {
    return {
      ok: false,
      code: "pricing_inactive",
      message: "Pricing configuration is inactive for this tour.",
    };
  }

  const isoWeekday = parseIsoCalendarWeekday(request.serviceDate);
  if (isoWeekday === null) {
    return {
      ok: false,
      code: "invalid_date",
      message: "Service date must be a valid YYYY-MM-DD calendar date.",
    };
  }
  const calendarMonth = parseIsoCalendarMonth(request.serviceDate);

  const adults = Math.trunc(request.adults);
  const children = Math.trunc(request.children);
  const infants = Math.trunc(request.infants ?? 0);

  // Children cannot be booked without at least one adult.
  if (adults < 1 || children < 0 || infants < 0) {
    return {
      ok: false,
      code: "invalid_pax",
      message: "At least one adult passenger is required; children cannot book without an adult.",
    };
  }

  const overrideSettings = parseTourPricingOverrideSettings(
    config.overrideSettings,
  );
  if (children > 0 && !overrideSettings.passengerTypes.allowChildren) {
    return {
      ok: false,
      code: "invalid_pax",
      message: "Child passengers are not enabled for this tour.",
    };
  }
  if (infants > 0 && !overrideSettings.passengerTypes.allowInfants) {
    return {
      ok: false,
      code: "invalid_pax",
      message: "Infant passengers are not enabled for this tour.",
    };
  }

  const pricingLevelCount = resolveTourPricingLevelCount(config, effectiveDefaults);

  const matched = selectBestTourPricingRule(
    rules,
    request.serviceDate,
    isoWeekday,
    adults,
    children,
  );

  if (!matched) {
    return {
      ok: false,
      code: "no_matching_rule",
      message: "No active tour pricing rule matches the requested date and party size.",
    };
  }

  // -------------------------------------------------------------------------
  // Step 1: Base passenger prices
  // -------------------------------------------------------------------------
  let basePassengerSubtotalMinor = 0;
  let adultUnitMinor = matched.adultPriceMinor;
  let childUnitMinor = matched.childPriceMinor;
  let infantUnitMinor = matched.infantPriceMinor;
  let pricingIndex: number | null = null;

  if (matched.pricingModel === "adult_indexed") {
    if (adults > pricingLevelCount) {
      return {
        ok: false,
        code: "exceeds_pricing_levels",
        message: `Requested adult count (${adults}) exceeds configured pricing levels (${pricingLevelCount}) for this tour.`,
      };
    }

    // Adult quantity determines the price index for BOTH adults and children.
    // Child and infant counts never alter the lookup index.
    const matchedLevel = levels.find(
      (lvl) => lvl.pricingRuleId === matched.id && lvl.paxIndex === adults,
    );

    if (!matchedLevel) {
      return {
        ok: false,
        code: "missing_pricing_level",
        message: `No manually configured Adult/Child price found for adult index ${adults}.`,
      };
    }

    pricingIndex = adults;
    adultUnitMinor = matchedLevel.adultPriceMinor;
    childUnitMinor = matchedLevel.childPriceMinor;
    infantUnitMinor = matchedLevel.infantPriceMinor; // defaults to 0
    basePassengerSubtotalMinor =
      adults * adultUnitMinor +
      children * childUnitMinor +
      infants * infantUnitMinor;
  } else if (matched.pricingModel === "per_person") {
    basePassengerSubtotalMinor =
      adults * matched.adultPriceMinor +
      children * matched.childPriceMinor +
      infants * matched.infantPriceMinor;
  } else if (
    matched.pricingModel === "per_group" ||
    matched.pricingModel === "private_vehicle"
  ) {
    const groupPrice = matched.groupPriceMinor ?? matched.adultPriceMinor;
    basePassengerSubtotalMinor = groupPrice;
    adultUnitMinor = groupPrice;
    childUnitMinor = 0;
    infantUnitMinor = 0;
  } else if (matched.pricingModel === "tiered_group") {
    const billablePax = adults + children;
    const tiers = parseTierBrackets(matched.metadata);
    const tier = tiers.find(
      (t) =>
        billablePax >= t.minPax && (t.maxPax === null || billablePax <= t.maxPax),
    );
    if (!tier) {
      return {
        ok: false,
        code: "invalid_tier",
        message: "No pricing tier bracket matches the requested party size.",
      };
    }
    basePassengerSubtotalMinor = tier.priceMinor;
    adultUnitMinor = tier.priceMinor;
    childUnitMinor = 0;
    infantUnitMinor = 0;
  }

  // -------------------------------------------------------------------------
  // Step 2: Peak-day & seasonal adjustments (global inherited or tour override)
  // -------------------------------------------------------------------------
  const adjustmentSource = overrideSettings.useGlobalAdjustments
    ? effectiveDefaults.pricingDefaults.priceAdjustments
    : overrideSettings.priceAdjustments;

  let adjustmentMinor = 0;
  const appliedAdjustmentNames: string[] = [];

  for (const adj of adjustmentSource) {
    if (
      !isAdjustmentMatchingDate(
        adj,
        request.serviceDate,
        isoWeekday,
        calendarMonth,
      )
    ) {
      continue;
    }

    const delta =
      adj.valueType === "percentage"
        ? computeBpsMinor(basePassengerSubtotalMinor, adj.percentageBps ?? 0)
        : Math.max(0, Math.trunc(adj.fixedAmountMinor ?? 0));

    if (delta === 0) continue;
    adjustmentMinor += adj.direction === "decrease" ? -delta : delta;
    appliedAdjustmentNames.push(adj.name);
  }

  const subtotalMinor = Math.max(0, basePassengerSubtotalMinor + adjustmentMinor);

  // -------------------------------------------------------------------------
  // Step 3: Tour discount (applies to adults & children only — never extras)
  // -------------------------------------------------------------------------
  let tourDiscountMinor = 0;
  let appliedDiscountName: string | null = null;

  if (
    overrideSettings.discount &&
    isTourDiscountMatchingDate(
      overrideSettings.discount,
      request.serviceDate,
      isoWeekday,
    )
  ) {
    const d = overrideSettings.discount;
    tourDiscountMinor =
      d.valueType === "percentage"
        ? computeBpsMinor(subtotalMinor, d.percentageBps ?? 0)
        : Math.max(0, Math.trunc(d.fixedAmountMinor ?? 0));
    if (tourDiscountMinor > 0) {
      appliedDiscountName = d.name;
    }
  }

  const requestedDiscount = Math.max(0, Math.trunc(request.discountMinor ?? 0));
  const discountMinor = Math.min(
    subtotalMinor,
    tourDiscountMinor + requestedDiscount,
  );
  const discountedPassengerMinor = subtotalMinor - discountMinor;

  // -------------------------------------------------------------------------
  // Step 4: Tour extras (fixed unit price * quantity, never discounted)
  // -------------------------------------------------------------------------
  let extrasMinor = 0;
  const appliedExtras: AppliedTourExtraLine[] = [];

  if (request.selectedExtras && request.selectedExtras.length > 0) {
    for (const sel of request.selectedExtras) {
      const qty = Math.trunc(sel.quantity);
      if (qty <= 0) continue;

      const extraDef = overrideSettings.extras.find(
        (item) => item.id === sel.extraId && item.isActive,
      );
      if (!extraDef) {
        return {
          ok: false,
          code: "invalid_extras",
          message: `Selected extra "${sel.extraId}" is not available for this tour.`,
        };
      }
      if (extraDef.minQuantity !== null && qty < extraDef.minQuantity) {
        return {
          ok: false,
          code: "invalid_extras",
          message: `Extra "${extraDef.name}" requires a minimum quantity of ${extraDef.minQuantity}.`,
        };
      }
      if (extraDef.maxQuantity !== null && qty > extraDef.maxQuantity) {
        return {
          ok: false,
          code: "invalid_extras",
          message: `Extra "${extraDef.name}" allows a maximum quantity of ${extraDef.maxQuantity}.`,
        };
      }

      const lineTotalMinor = extraDef.unitPriceMinor * qty;
      extrasMinor += lineTotalMinor;
      appliedExtras.push({
        extraId: extraDef.id,
        name: extraDef.name,
        unitPriceMinor: extraDef.unitPriceMinor,
        quantity: qty,
        lineTotalMinor,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Step 5: Final total and applicable tax
  // -------------------------------------------------------------------------
  const taxableMinor = discountedPassengerMinor + extrasMinor;

  const currencyCode = config.currencyCode ?? effectiveDefaults.currencyCode;
  const taxRateBps = config.taxRateBps ?? effectiveDefaults.taxRateBps;
  const taxInclusive = config.taxInclusive ?? effectiveDefaults.taxInclusive;
  const cancellationPolicyId =
    config.cancellationPolicyId ?? effectiveDefaults.cancellationPolicyId;

  const { taxMinor, totalMinor } = computeTaxMinor(
    taxableMinor,
    taxRateBps,
    taxInclusive,
  );

  return {
    ok: true,
    currencyCode,
    pricingConfigId: config.id,
    pricingConfigVersion: config.version,
    matchedRuleId: matched.id,
    matchedRuleName: matched.ruleName,
    pricingModel: matched.pricingModel,
    pricingIndex,
    pricingLevelCount,
    adults,
    children,
    infants,
    adultUnitMinor,
    childUnitMinor,
    infantUnitMinor,
    basePassengerSubtotalMinor,
    adjustmentMinor,
    appliedAdjustmentNames,
    subtotalMinor,
    discountMinor,
    appliedDiscountName,
    extrasMinor,
    appliedExtras,
    taxRateBps,
    taxInclusive,
    taxMinor,
    totalMinor,
    cancellationPolicyId,
  };
}

/**
 * Builds an immutable pricing snapshot payload from a verified tour quote.
 */
export function buildTourPricingSnapshot(
  tourId: string,
  quote: Extract<TourPriceQuoteResult, { ok: true }>,
  capturedAt = new Date().toISOString(),
): BookingPricingSnapshotPayload {
  return {
    schemaVersion: 1,
    serviceType: "tour",
    serviceId: tourId,
    pricingConfigId: quote.pricingConfigId,
    pricingConfigVersion: quote.pricingConfigVersion,
    matchedRuleId: quote.matchedRuleId,
    matchedRuleName: quote.matchedRuleName,
    pricingModel: quote.pricingModel,
    pricingIndex: quote.pricingIndex,
    pricingLevelCount: quote.pricingLevelCount,
    currencyCode: quote.currencyCode,
    adults: quote.adults,
    children: quote.children,
    infants: quote.infants,
    adultUnitMinor: quote.adultUnitMinor,
    childUnitMinor: quote.childUnitMinor,
    infantUnitMinor: quote.infantUnitMinor,
    subtotalMinor: quote.subtotalMinor,
    discountMinor: quote.discountMinor,
    taxRateBps: quote.taxRateBps,
    taxInclusive: quote.taxInclusive,
    taxMinor: quote.taxMinor,
    totalMinor: quote.totalMinor,
    capturedAt,
  };
}
