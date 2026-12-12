import type {
  GlobalAvailabilityDefaultsPayload,
  GlobalPriceAdjustmentRule,
  TourDiscountRule,
  TourExtraItem,
  TourPassengerTypesConfig,
  TourPricingOverrideSettings,
  UpsertCancellationPolicyWindowInput,
  UpsertTourPricingLevelInput,
} from "@/types/booking-engine";
import { MAX_TOUR_PRICING_LEVELS } from "@/types/booking-engine";
import {
  isValidIanaTimezone,
  isValidIsoDate,
  parseGlobalAvailabilityDefaults,
  parseGlobalPricingDefaults,
  validateGeneralAvailabilityInput,
  type ValidationResult,
} from "@/lib/engines/settings-validation";

const CURRENCY_CODE_RE = /^[A-Z]{3}$/;

export const DEFAULT_TOUR_PASSENGER_TYPES: TourPassengerTypesConfig = {
  allowAdults: true,
  allowChildren: true,
  allowInfants: true,
};

export const DEFAULT_TOUR_PRICING_OVERRIDE_SETTINGS: TourPricingOverrideSettings =
  {
    passengerTypes: DEFAULT_TOUR_PASSENGER_TYPES,
    useGlobalAdjustments: true,
    priceAdjustments: [],
    discount: null,
    extras: [],
    cardReferencePaxTierOverrideEnabled: false,
    cardReferencePaxTier: null,
  };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeIntArray(input: unknown, min: number, max: number): number[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<number>();
  for (const raw of input) {
    const num = Number(raw);
    if (Number.isInteger(num) && num >= min && num <= max) {
      seen.add(num);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function hasStructuredAvailabilityPayload(
  raw: Record<string, unknown> | null | undefined,
): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  return (
    "defaultOpenStatus" in raw ||
    "allWeekdays" in raw ||
    "allowedWeekdays" in raw ||
    "allMonths" in raw ||
    "allowedMonths" in raw ||
    "periodRules" in raw ||
    "recurringRules" in raw ||
    "closureRules" in raw
  );
}

export function parseTourPricingOverrideSettings(
  raw: Record<string, unknown> | null | undefined,
): TourPricingOverrideSettings {
  const obj = asRecord(raw);
  const rawPax = asRecord(obj.passengerTypes);
  const passengerTypes: TourPassengerTypesConfig = {
    allowAdults: true,
    allowChildren:
      typeof rawPax.allowChildren === "boolean" ? rawPax.allowChildren : true,
    allowInfants:
      typeof rawPax.allowInfants === "boolean" ? rawPax.allowInfants : true,
  };

  const useGlobalAdjustments =
    typeof obj.useGlobalAdjustments === "boolean"
      ? obj.useGlobalAdjustments
      : true;

  const parsedPricing = parseGlobalPricingDefaults({
    priceAdjustments: obj.priceAdjustments,
  });

  // Parse single tour discount
  let discount: TourDiscountRule | null = null;
  if (obj.discount && typeof obj.discount === "object" && !Array.isArray(obj.discount)) {
    const d = asRecord(obj.discount);
    const valueType =
      d.valueType === "fixed_amount" ? "fixed_amount" : "percentage";
    discount = {
      name:
        typeof d.name === "string" && d.name.trim().length > 0
          ? d.name.trim()
          : "Tour Discount",
      valueType,
      percentageBps:
        valueType === "percentage" && Number.isInteger(Number(d.percentageBps))
          ? Math.max(0, Math.min(10000, Number(d.percentageBps)))
          : valueType === "percentage"
            ? 0
            : null,
      fixedAmountMinor:
        valueType === "fixed_amount" && Number.isInteger(Number(d.fixedAmountMinor))
          ? Math.max(0, Number(d.fixedAmountMinor))
          : valueType === "fixed_amount"
            ? 0
            : null,
      startDate: isValidIsoDate(d.startDate) ? d.startDate : null,
      endDate: isValidIsoDate(d.endDate) ? d.endDate : null,
      weekdays: normalizeIntArray(d.weekdays, 1, 7),
      isActive: d.isActive !== false,
    };
  }

  // Parse extras
  const extras: TourExtraItem[] = [];
  if (Array.isArray(obj.extras)) {
    for (let i = 0; i < obj.extras.length; i += 1) {
      const e = asRecord(obj.extras[i]);
      const name = typeof e.name === "string" ? e.name.trim() : "";
      if (!name) continue;
      const unitPriceMinor = Number.isInteger(Number(e.unitPriceMinor))
        ? Math.max(0, Number(e.unitPriceMinor))
        : 0;
      const minQuantity =
        e.minQuantity === null || e.minQuantity === undefined || e.minQuantity === ""
          ? null
          : Number.isInteger(Number(e.minQuantity)) && Number(e.minQuantity) >= 0
            ? Number(e.minQuantity)
            : null;
      const maxQuantity =
        e.maxQuantity === null || e.maxQuantity === undefined || e.maxQuantity === ""
          ? null
          : Number.isInteger(Number(e.maxQuantity)) && Number(e.maxQuantity) >= 1
            ? Number(e.maxQuantity)
            : null;

      extras.push({
        id:
          typeof e.id === "string" && e.id.trim().length > 0
            ? e.id.trim().slice(0, 64)
            : `extra-${i + 1}`,
        name,
        description:
          typeof e.description === "string" ? e.description.trim() : "",
        unitPriceMinor,
        minQuantity,
        maxQuantity,
        isActive: e.isActive !== false,
      });
    }
  }

  const cardReferencePaxTierOverrideEnabled =
    obj.cardReferencePaxTierOverrideEnabled === true;

  let cardReferencePaxTier: number | null = null;
  if (
    obj.cardReferencePaxTier !== null &&
    obj.cardReferencePaxTier !== undefined &&
    obj.cardReferencePaxTier !== ""
  ) {
    const tier = Number(obj.cardReferencePaxTier);
    if (
      Number.isInteger(tier) &&
      tier >= 1 &&
      tier <= MAX_TOUR_PRICING_LEVELS
    ) {
      cardReferencePaxTier = tier;
    }
  }

  return {
    passengerTypes,
    useGlobalAdjustments,
    priceAdjustments: parsedPricing.priceAdjustments,
    discount,
    extras,
    cardReferencePaxTierOverrideEnabled,
    cardReferencePaxTier: cardReferencePaxTierOverrideEnabled
      ? cardReferencePaxTier
      : null,
  };
}

export interface ValidatedTourPricingSaveInput {
  isActive: boolean;
  useGlobalDefaults: boolean;
  currencyCode: string | null;
  taxRateBps: number | null;
  taxInclusive: boolean | null;
  tourPricingLevelCount: number | null;
  isRefundable: boolean;
  useGlobalCancellationPolicy: boolean;
  overrideSettings: TourPricingOverrideSettings;
  levels: UpsertTourPricingLevelInput[];
  cancellationWindows: UpsertCancellationPolicyWindowInput[];
}

export function validateTourPricingSaveInput(
  raw: unknown,
  fallbackCurrencyCode: string,
): ValidationResult<ValidatedTourPricingSaveInput> {
  const obj = asRecord(raw);

  if (typeof obj.isRefundable !== "boolean") {
    return {
      ok: false,
      error: "Refundable or non-refundable selection is mandatory for tours.",
    };
  }

  const isActive = obj.isActive !== false;
  const useGlobalDefaults = Boolean(obj.useGlobalDefaults);
  const useGlobalCancellationPolicy = Boolean(obj.useGlobalCancellationPolicy);

  let currencyCode: string | null = null;
  if (!useGlobalDefaults && obj.currencyCode !== null && obj.currencyCode !== undefined && obj.currencyCode !== "") {
    const code = String(obj.currencyCode).trim().toUpperCase();
    if (!CURRENCY_CODE_RE.test(code)) {
      return { ok: false, error: "Currency code must be a valid 3-letter ISO code." };
    }
    currencyCode = code;
  }

  let taxRateBps: number | null = null;
  if (!useGlobalDefaults && obj.taxRateBps !== null && obj.taxRateBps !== undefined && obj.taxRateBps !== "") {
    const bps = Number(obj.taxRateBps);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
      return { ok: false, error: "Tax rate must be between 0% and 100%." };
    }
    taxRateBps = bps;
  }

  const taxInclusive: boolean | null =
    !useGlobalDefaults && typeof obj.taxInclusive === "boolean"
      ? obj.taxInclusive
      : null;

  let tourPricingLevelCount: number | null = null;
  if (
    obj.tourPricingLevelCount !== null &&
    obj.tourPricingLevelCount !== undefined &&
    obj.tourPricingLevelCount !== ""
  ) {
    const count = Number(obj.tourPricingLevelCount);
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      return {
        ok: false,
        error: "Tour pricing level count must be a whole number between 1 and 500.",
      };
    }
    tourPricingLevelCount = count;
  }

  // Validate overrideSettings (passengerTypes, adjustments, discount, extras)
  const rawOverride = asRecord(obj.overrideSettings);
  const rawPax = asRecord(rawOverride.passengerTypes);
  const passengerTypes: TourPassengerTypesConfig = {
    allowAdults: true,
    allowChildren:
      typeof rawPax.allowChildren === "boolean" ? rawPax.allowChildren : true,
    allowInfants:
      typeof rawPax.allowInfants === "boolean" ? rawPax.allowInfants : true,
  };

  const useGlobalAdjustments =
    typeof rawOverride.useGlobalAdjustments === "boolean"
      ? rawOverride.useGlobalAdjustments
      : true;

  // Validate tour-specific price adjustments when overriding global
  const rawAdjustments = Array.isArray(rawOverride.priceAdjustments)
    ? rawOverride.priceAdjustments
    : [];
  if (rawAdjustments.length > 100) {
    return {
      ok: false,
      error: "A maximum of 100 tour price adjustment rules is allowed.",
    };
  }
  const priceAdjustments: GlobalPriceAdjustmentRule[] = [];
  for (let i = 0; i < rawAdjustments.length; i += 1) {
    const entry = asRecord(rawAdjustments[i]);
    const name = typeof entry.name === "string" ? entry.name.trim() : "";
    if (!name || name.length > 120) {
      return {
        ok: false,
        error: `Price adjustment #${i + 1} requires a name (1–120 characters).`,
      };
    }
    const kind = entry.kind;
    if (kind !== "peak_day" && kind !== "seasonal") {
      return { ok: false, error: `Price adjustment "${name}" has an invalid type.` };
    }
    const valueType = entry.valueType;
    if (valueType !== "percentage" && valueType !== "fixed_amount") {
      return {
        ok: false,
        error: `Price adjustment "${name}" must use percentage or fixed amount.`,
      };
    }
    const direction = entry.direction;
    if (direction !== "increase" && direction !== "decrease") {
      return {
        ok: false,
        error: `Price adjustment "${name}" direction must be increase or decrease.`,
      };
    }

    let percentageBps: number | null = null;
    let fixedAmountMinor: number | null = null;
    if (valueType === "percentage") {
      const bps = Number(entry.percentageBps);
      if (!Number.isInteger(bps) || bps < 0 || bps > 100000) {
        return {
          ok: false,
          error: `Price adjustment "${name}" percentage must be between 0% and 1000%.`,
        };
      }
      if (direction === "decrease" && bps > 10000) {
        return {
          ok: false,
          error: `Price adjustment "${name}" decrease percentage cannot exceed 100%.`,
        };
      }
      percentageBps = bps;
    } else {
      const minor = Number(entry.fixedAmountMinor);
      if (!Number.isInteger(minor) || minor < 0 || minor > 100_000_000) {
        return {
          ok: false,
          error: `Price adjustment "${name}" fixed amount must be a valid non-negative amount.`,
        };
      }
      fixedAmountMinor = minor;
    }

    const startDate =
      entry.startDate === null || entry.startDate === "" ? null : entry.startDate;
    const endDate =
      entry.endDate === null || entry.endDate === "" ? null : entry.endDate;
    if (startDate !== null && !isValidIsoDate(startDate)) {
      return { ok: false, error: `Price adjustment "${name}" has an invalid start date.` };
    }
    if (endDate !== null && !isValidIsoDate(endDate)) {
      return { ok: false, error: `Price adjustment "${name}" has an invalid end date.` };
    }
    if (startDate && endDate && endDate < startDate) {
      return {
        ok: false,
        error: `Price adjustment "${name}" end date must be on or after start date.`,
      };
    }

    priceAdjustments.push({
      id:
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 64)
          : `tadj-${i + 1}`,
      name,
      kind,
      valueType,
      direction,
      percentageBps,
      fixedAmountMinor,
      startDate,
      endDate,
      weekdays: normalizeIntArray(entry.weekdays, 1, 7),
      months: normalizeIntArray(entry.months, 1, 12),
      isActive: entry.isActive !== false,
    });
  }

  // Validate single tour discount
  let discount: TourDiscountRule | null = null;
  if (
    rawOverride.discount &&
    typeof rawOverride.discount === "object" &&
    !Array.isArray(rawOverride.discount)
  ) {
    const d = asRecord(rawOverride.discount);
    const name = typeof d.name === "string" ? d.name.trim() : "";
    if (!name || name.length > 120) {
      return { ok: false, error: "Tour discount requires a name (1–120 characters)." };
    }
    const valueType = d.valueType;
    if (valueType !== "percentage" && valueType !== "fixed_amount") {
      return { ok: false, error: "Tour discount must use percentage or fixed amount." };
    }
    let percentageBps: number | null = null;
    let fixedAmountMinor: number | null = null;
    if (valueType === "percentage") {
      const bps = Number(d.percentageBps);
      if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
        return { ok: false, error: "Tour discount percentage must be between 0% and 100%." };
      }
      percentageBps = bps;
    } else {
      const minor = Number(d.fixedAmountMinor);
      if (!Number.isInteger(minor) || minor < 0 || minor > 100_000_000) {
        return { ok: false, error: "Tour discount fixed amount must be non-negative." };
      }
      fixedAmountMinor = minor;
    }
    const startDate = d.startDate === null || d.startDate === "" ? null : d.startDate;
    const endDate = d.endDate === null || d.endDate === "" ? null : d.endDate;
    if (startDate !== null && !isValidIsoDate(startDate)) {
      return { ok: false, error: "Tour discount start date is invalid." };
    }
    if (endDate !== null && !isValidIsoDate(endDate)) {
      return { ok: false, error: "Tour discount end date is invalid." };
    }
    if (startDate && endDate && endDate < startDate) {
      return { ok: false, error: "Tour discount end date must be on or after start date." };
    }
    discount = {
      name,
      valueType,
      percentageBps,
      fixedAmountMinor,
      startDate,
      endDate,
      weekdays: normalizeIntArray(d.weekdays, 1, 7),
      isActive: d.isActive !== false,
    };
  }

  // Validate extras
  const rawExtras = Array.isArray(rawOverride.extras) ? rawOverride.extras : [];
  if (rawExtras.length > 100) {
    return { ok: false, error: "A maximum of 100 tour extras is allowed." };
  }
  const extras: TourExtraItem[] = [];
  const seenExtraIds = new Set<string>();
  for (let i = 0; i < rawExtras.length; i += 1) {
    const e = asRecord(rawExtras[i]);
    const name = typeof e.name === "string" ? e.name.trim() : "";
    if (!name || name.length > 120) {
      return { ok: false, error: `Extra #${i + 1} requires a name (1–120 characters).` };
    }
    const unitPriceMinor = Number(e.unitPriceMinor);
    if (
      !Number.isInteger(unitPriceMinor) ||
      unitPriceMinor < 0 ||
      unitPriceMinor > 100_000_000
    ) {
      return { ok: false, error: `Extra "${name}" must have a valid non-negative unit price.` };
    }
    let minQuantity: number | null = null;
    if (e.minQuantity !== null && e.minQuantity !== undefined && e.minQuantity !== "") {
      const minQ = Number(e.minQuantity);
      if (!Number.isInteger(minQ) || minQ < 0 || minQ > 10000) {
        return { ok: false, error: `Extra "${name}" minimum quantity must be between 0 and 10,000.` };
      }
      minQuantity = minQ;
    }
    let maxQuantity: number | null = null;
    if (e.maxQuantity !== null && e.maxQuantity !== undefined && e.maxQuantity !== "") {
      const maxQ = Number(e.maxQuantity);
      if (!Number.isInteger(maxQ) || maxQ < 1 || maxQ > 10000) {
        return { ok: false, error: `Extra "${name}" maximum quantity must be between 1 and 10,000.` };
      }
      maxQuantity = maxQ;
    }
    if (minQuantity !== null && maxQuantity !== null && maxQuantity < minQuantity) {
      return {
        ok: false,
        error: `Extra "${name}" maximum quantity must be greater than or equal to minimum quantity.`,
      };
    }

    const id =
      typeof e.id === "string" && e.id.trim().length > 0
        ? e.id.trim().slice(0, 64)
        : `extra-${i + 1}`;
    if (seenExtraIds.has(id)) {
      return { ok: false, error: `Duplicate extra identifier "${id}".` };
    }
    seenExtraIds.add(id);

    extras.push({
      id,
      name,
      description:
        typeof e.description === "string" ? e.description.trim().slice(0, 500) : "",
      unitPriceMinor,
      minQuantity,
      maxQuantity,
      isActive: e.isActive !== false,
    });
  }

  // Validate manually-entered pricing levels (Adult 1..N, Child 1..N, Infant)
  const rawLevels = Array.isArray(obj.levels) ? obj.levels : [];
  const maxLevelsAllowed = tourPricingLevelCount ?? 500;
  const levels: UpsertTourPricingLevelInput[] = [];
  const seenPax = new Set<number>();
  for (let i = 0; i < rawLevels.length; i += 1) {
    const entry = asRecord(rawLevels[i]);
    const paxIndex = Number(entry.paxIndex);
    if (!Number.isInteger(paxIndex) || paxIndex < 1 || paxIndex > maxLevelsAllowed) {
      return {
        ok: false,
        error: `Pricing level #${i + 1} has an invalid pax index (must be 1..${maxLevelsAllowed}).`,
      };
    }
    if (seenPax.has(paxIndex)) {
      return { ok: false, error: `Duplicate pricing level for Adult ${paxIndex}.` };
    }
    seenPax.add(paxIndex);

    const adultPriceMinor = Number(entry.adultPriceMinor);
    const childPriceMinor = Number(entry.childPriceMinor);
    const infantPriceMinor = Number(entry.infantPriceMinor ?? 0);

    if (
      !Number.isInteger(adultPriceMinor) ||
      adultPriceMinor < 0 ||
      adultPriceMinor > 100_000_000
    ) {
      return { ok: false, error: `Adult ${paxIndex} price must be a valid non-negative amount.` };
    }
    if (
      !Number.isInteger(childPriceMinor) ||
      childPriceMinor < 0 ||
      childPriceMinor > 100_000_000
    ) {
      return { ok: false, error: `Child ${paxIndex} price must be a valid non-negative amount.` };
    }
    if (
      !Number.isInteger(infantPriceMinor) ||
      infantPriceMinor < 0 ||
      infantPriceMinor > 100_000_000
    ) {
      return { ok: false, error: `Infant price for level ${paxIndex} must be non-negative.` };
    }

    levels.push({
      paxIndex,
      adultPriceMinor,
      childPriceMinor,
      infantPriceMinor,
    });
  }

  // Validate tour-specific cancellation windows when overriding global
  const rawWindows = Array.isArray(obj.cancellationWindows)
    ? obj.cancellationWindows
    : [];
  const cancellationWindows: UpsertCancellationPolicyWindowInput[] = [];
  const seenHours = new Set<number>();
  const effectiveCurr = currencyCode ?? fallbackCurrencyCode;
  for (let i = 0; i < rawWindows.length; i += 1) {
    const entry = asRecord(rawWindows[i]);
    const hoursBeforeStart = Number(entry.hoursBeforeStart);
    if (
      !Number.isInteger(hoursBeforeStart) ||
      hoursBeforeStart < 0 ||
      hoursBeforeStart > 8760
    ) {
      return {
        ok: false,
        error: `Cancellation window #${i + 1} hours before start must be between 0 and 8,760.`,
      };
    }
    if (seenHours.has(hoursBeforeStart)) {
      return {
        ok: false,
        error: `Duplicate cancellation window for ${hoursBeforeStart} hours before start.`,
      };
    }
    seenHours.add(hoursBeforeStart);

    const chargeType = entry.chargeType;
    if (chargeType !== "percentage" && chargeType !== "fixed_amount") {
      return {
        ok: false,
        error: `Cancellation window #${i + 1} must be percentage or fixed_amount.`,
      };
    }

    let chargePercentageBps: number | null = null;
    let chargeFixedMinor: number | null = null;
    let winCurrency: string | null = null;
    if (chargeType === "percentage") {
      const bps = Number(entry.chargePercentageBps);
      if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
        return {
          ok: false,
          error: `Cancellation window #${i + 1} percentage must be between 0% and 100%.`,
        };
      }
      chargePercentageBps = bps;
    } else {
      const minor = Number(entry.chargeFixedMinor);
      if (!Number.isInteger(minor) || minor < 0 || minor > 100_000_000) {
        return {
          ok: false,
          error: `Cancellation window #${i + 1} fixed charge must be a valid non-negative amount.`,
        };
      }
      winCurrency =
        typeof entry.currencyCode === "string" && entry.currencyCode.trim().length > 0
          ? entry.currencyCode.trim().toUpperCase()
          : effectiveCurr;
      if (!CURRENCY_CODE_RE.test(winCurrency)) {
        return { ok: false, error: `Cancellation window #${i + 1} has an invalid currency.` };
      }
      chargeFixedMinor = minor;
    }

    cancellationWindows.push({
      hoursBeforeStart,
      chargeType,
      chargePercentageBps,
      chargeFixedMinor,
      currencyCode: winCurrency,
      description:
        typeof entry.description === "string"
          ? entry.description.trim().slice(0, 240)
          : "",
      sortOrder: (i + 1) * 10,
      isActive: entry.isActive !== false,
    });
  }

  const cardReferencePaxTierOverrideEnabled =
    rawOverride.cardReferencePaxTierOverrideEnabled === true;
  let cardReferencePaxTier: number | null = null;
  if (cardReferencePaxTierOverrideEnabled) {
    const tier = Number(rawOverride.cardReferencePaxTier);
    if (
      !Number.isInteger(tier) ||
      tier < 1 ||
      tier > MAX_TOUR_PRICING_LEVELS
    ) {
      return {
        ok: false,
        error: `Override Tour Card Reference Pax Tier must be a whole number between 1 and ${MAX_TOUR_PRICING_LEVELS}.`,
      };
    }
    cardReferencePaxTier = tier;
  }

  return {
    ok: true,
    data: {
      isActive,
      useGlobalDefaults,
      currencyCode,
      taxRateBps,
      taxInclusive,
      tourPricingLevelCount,
      isRefundable: obj.isRefundable,
      useGlobalCancellationPolicy,
      overrideSettings: {
        passengerTypes,
        useGlobalAdjustments,
        priceAdjustments,
        discount,
        extras,
        cardReferencePaxTierOverrideEnabled,
        cardReferencePaxTier,
      },
      levels,
      cancellationWindows,
    },
  };
}

export interface ValidatedTourAvailabilitySaveInput {
  isActive: boolean;
  useGlobalDefaults: boolean;
  timezone: string | null;
  cutoffHours: number | null;
  customAvailability: GlobalAvailabilityDefaultsPayload | null;
}

export function validateTourAvailabilitySaveInput(
  raw: unknown,
): ValidationResult<ValidatedTourAvailabilitySaveInput> {
  const obj = asRecord(raw);
  const isActive = obj.isActive !== false;
  const useGlobalDefaults = Boolean(obj.useGlobalDefaults);

  if (useGlobalDefaults) {
    // Switching back to Global restores full inheritance and discards custom config from active use.
    return {
      ok: true,
      data: {
        isActive,
        useGlobalDefaults: true,
        timezone: null,
        cutoffHours: null,
        customAvailability: null,
      },
    };
  }

  const defaultCutoffHours = Number(obj.cutoffHours);
  const defaultTimezone =
    typeof obj.timezone === "string" ? obj.timezone.trim() : "";

  if (!isValidIanaTimezone(defaultTimezone)) {
    return {
      ok: false,
      error: "Custom availability requires a valid IANA timezone (e.g. UTC, Asia/Dubai).",
    };
  }

  const validated = validateGeneralAvailabilityInput({
    defaultCutoffHours,
    defaultTimezone,
    availabilityDefaults: obj.customAvailability ?? {},
  });
  if (!validated.ok) {
    return validated;
  }

  return {
    ok: true,
    data: {
      isActive,
      useGlobalDefaults: false,
      timezone: validated.data.defaultTimezone,
      cutoffHours: validated.data.defaultCutoffHours,
      customAvailability: validated.data.availabilityDefaults,
    },
  };
}

/**
 * Pure helper for copy-on-switch: builds an independent deep copy of the current
 * global availability configuration as the starting point for Custom Availability.
 */
export function buildCustomAvailabilityCopyFromGlobal(input: {
  globalTimezone: string;
  globalCutoffHours: number;
  globalAvailability: GlobalAvailabilityDefaultsPayload;
}): {
  timezone: string;
  cutoffHours: number;
  customAvailability: GlobalAvailabilityDefaultsPayload;
} {
  const cloned = parseGlobalAvailabilityDefaults(
    JSON.parse(JSON.stringify(input.globalAvailability)) as Record<string, unknown>,
  );
  return {
    timezone: input.globalTimezone,
    cutoffHours: input.globalCutoffHours,
    customAvailability: cloned,
  };
}
