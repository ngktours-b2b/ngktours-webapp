import type {
  EngineConfirmationMode,
  GlobalAvailabilityDefaultsPayload,
  GlobalAvailabilityPeriodRule,
  GlobalDateRangeClosureRule,
  GlobalDiscountDefaults,
  GlobalPriceAdjustmentRule,
  GlobalPricingDefaultsPayload,
  GlobalRecurringAvailabilityRule,
  UpsertCancellationPolicyWindowInput,
} from "@/types/booking-engine";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_CODE_RE = /^[A-Z]{3}$/;

export const DEFAULT_GLOBAL_DISCOUNT_DEFAULTS: GlobalDiscountDefaults = {
  allowGlobalDiscounts: true,
  maxDiscountPercentageBps: 5000, // 50%
  allowStackingWithAdjustments: false,
  defaultDiscountType: "percentage",
  defaultDiscountPercentageBps: 0,
  defaultDiscountFixedMinor: null,
};

export const DEFAULT_GLOBAL_PRICING_DEFAULTS: GlobalPricingDefaultsPayload = {
  priceAdjustments: [],
  discounts: DEFAULT_GLOBAL_DISCOUNT_DEFAULTS,
};

export const DEFAULT_GLOBAL_AVAILABILITY_DEFAULTS: GlobalAvailabilityDefaultsPayload =
  {
    defaultOpenStatus: "open",
    allWeekdays: true,
    allowedWeekdays: [1, 2, 3, 4, 5, 6, 7],
    allMonths: true,
    allowedMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    periodRules: [],
    recurringRules: [],
    closureRules: [],
  };

export const COMMON_TIMEZONES: readonly string[] = [
  "UTC",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Qatar",
  "Asia/Muscat",
  "Asia/Kuwait",
  "Asia/Bahrain",
  "Africa/Cairo",
  "Europe/Istanbul",
  "Europe/London",
  "Europe/Paris",
  "Europe/Rome",
  "Europe/Madrid",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
] as const;

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

export function isValidIanaTimezone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function normalizeIntArray(
  input: unknown,
  min: number,
  max: number
): number[] {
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

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function parseGlobalPricingDefaults(
  raw: Record<string, unknown> | null | undefined
): GlobalPricingDefaultsPayload {
  const obj = asRecord(raw);
  const rawAdjustments = Array.isArray(obj.priceAdjustments)
    ? obj.priceAdjustments
    : [];

  const priceAdjustments: GlobalPriceAdjustmentRule[] = [];
  for (let i = 0; i < rawAdjustments.length; i += 1) {
    const entry = asRecord(rawAdjustments[i]);
    const id =
      typeof entry.id === "string" && entry.id.trim().length > 0
        ? entry.id.trim()
        : `adj-${i + 1}`;
    const name =
      typeof entry.name === "string" ? entry.name.trim() : `Rule ${i + 1}`;
    const kind = entry.kind === "seasonal" ? "seasonal" : "peak_day";
    const valueType =
      entry.valueType === "fixed_amount" ? "fixed_amount" : "percentage";
    const direction =
      entry.direction === "decrease" ? "decrease" : "increase";
    const percentageBps =
      valueType === "percentage" && Number.isInteger(Number(entry.percentageBps))
        ? Math.max(0, Math.min(100000, Number(entry.percentageBps)))
        : valueType === "percentage"
          ? 0
          : null;
    const fixedAmountMinor =
      valueType === "fixed_amount" &&
      Number.isInteger(Number(entry.fixedAmountMinor))
        ? Math.max(0, Number(entry.fixedAmountMinor))
        : valueType === "fixed_amount"
          ? 0
          : null;

    priceAdjustments.push({
      id,
      name,
      kind,
      valueType,
      direction,
      percentageBps,
      fixedAmountMinor,
      startDate: isValidIsoDate(entry.startDate) ? entry.startDate : null,
      endDate: isValidIsoDate(entry.endDate) ? entry.endDate : null,
      weekdays: normalizeIntArray(entry.weekdays, 1, 7),
      months: normalizeIntArray(entry.months, 1, 12),
      isActive: entry.isActive !== false,
    });
  }

  const rawDiscounts = asRecord(obj.discounts);
  const defaultDiscountType =
    rawDiscounts.defaultDiscountType === "fixed_amount"
      ? "fixed_amount"
      : "percentage";
  const maxDiscountPercentageBps = Number.isInteger(
    Number(rawDiscounts.maxDiscountPercentageBps)
  )
    ? Math.max(0, Math.min(10000, Number(rawDiscounts.maxDiscountPercentageBps)))
    : DEFAULT_GLOBAL_DISCOUNT_DEFAULTS.maxDiscountPercentageBps;

  const discounts: GlobalDiscountDefaults = {
    allowGlobalDiscounts:
      typeof rawDiscounts.allowGlobalDiscounts === "boolean"
        ? rawDiscounts.allowGlobalDiscounts
        : DEFAULT_GLOBAL_DISCOUNT_DEFAULTS.allowGlobalDiscounts,
    maxDiscountPercentageBps,
    allowStackingWithAdjustments:
      typeof rawDiscounts.allowStackingWithAdjustments === "boolean"
        ? rawDiscounts.allowStackingWithAdjustments
        : DEFAULT_GLOBAL_DISCOUNT_DEFAULTS.allowStackingWithAdjustments,
    defaultDiscountType,
    defaultDiscountPercentageBps:
      defaultDiscountType === "percentage"
        ? Number.isInteger(Number(rawDiscounts.defaultDiscountPercentageBps))
          ? Math.max(
              0,
              Math.min(10000, Number(rawDiscounts.defaultDiscountPercentageBps))
            )
          : 0
        : null,
    defaultDiscountFixedMinor:
      defaultDiscountType === "fixed_amount"
        ? Number.isInteger(Number(rawDiscounts.defaultDiscountFixedMinor))
          ? Math.max(0, Number(rawDiscounts.defaultDiscountFixedMinor))
          : 0
        : null,
  };

  return { priceAdjustments, discounts };
}

export function parseGlobalAvailabilityDefaults(
  raw: Record<string, unknown> | null | undefined
): GlobalAvailabilityDefaultsPayload {
  const obj = asRecord(raw);
  const defaultOpenStatus =
    obj.defaultOpenStatus === "closed" ? "closed" : "open";
  const allWeekdays =
    typeof obj.allWeekdays === "boolean" ? obj.allWeekdays : true;
  const allowedWeekdays = allWeekdays
    ? [1, 2, 3, 4, 5, 6, 7]
    : normalizeIntArray(obj.allowedWeekdays, 1, 7);
  const allMonths = typeof obj.allMonths === "boolean" ? obj.allMonths : true;
  const allowedMonths = allMonths
    ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    : normalizeIntArray(obj.allowedMonths, 1, 12);

  const periodRules: GlobalAvailabilityPeriodRule[] = [];
  if (Array.isArray(obj.periodRules)) {
    for (let i = 0; i < obj.periodRules.length; i += 1) {
      const entry = asRecord(obj.periodRules[i]);
      if (!isValidIsoDate(entry.startDate) || !isValidIsoDate(entry.endDate)) {
        continue;
      }
      periodRules.push({
        id:
          typeof entry.id === "string" && entry.id.trim().length > 0
            ? entry.id.trim()
            : `period-${i + 1}`,
        label:
          typeof entry.label === "string" && entry.label.trim().length > 0
            ? entry.label.trim()
            : `Period ${i + 1}`,
        status: entry.status === "closed" ? "closed" : "open",
        startDate: entry.startDate,
        endDate: entry.endDate,
        isActive: entry.isActive !== false,
      });
    }
  }

  const recurringRules: GlobalRecurringAvailabilityRule[] = [];
  if (Array.isArray(obj.recurringRules)) {
    for (let i = 0; i < obj.recurringRules.length; i += 1) {
      const entry = asRecord(obj.recurringRules[i]);
      const ruleAllWeekdays =
        typeof entry.allWeekdays === "boolean" ? entry.allWeekdays : true;
      const ruleAllMonths =
        typeof entry.allMonths === "boolean" ? entry.allMonths : true;
      recurringRules.push({
        id:
          typeof entry.id === "string" && entry.id.trim().length > 0
            ? entry.id.trim()
            : `recurring-${i + 1}`,
        label:
          typeof entry.label === "string" && entry.label.trim().length > 0
            ? entry.label.trim()
            : `Recurring rule ${i + 1}`,
        status: entry.status === "closed" ? "closed" : "open",
        allWeekdays: ruleAllWeekdays,
        weekdays: ruleAllWeekdays
          ? [1, 2, 3, 4, 5, 6, 7]
          : normalizeIntArray(entry.weekdays, 1, 7),
        allMonths: ruleAllMonths,
        months: ruleAllMonths
          ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
          : normalizeIntArray(entry.months, 1, 12),
        startDate: isValidIsoDate(entry.startDate) ? entry.startDate : null,
        endDate: isValidIsoDate(entry.endDate) ? entry.endDate : null,
        isActive: entry.isActive !== false,
      });
    }
  }

  const closureRules: GlobalDateRangeClosureRule[] = [];
  if (Array.isArray(obj.closureRules)) {
    for (let i = 0; i < obj.closureRules.length; i += 1) {
      const entry = asRecord(obj.closureRules[i]);
      if (!isValidIsoDate(entry.startDate) || !isValidIsoDate(entry.endDate)) {
        continue;
      }
      closureRules.push({
        id:
          typeof entry.id === "string" && entry.id.trim().length > 0
            ? entry.id.trim()
            : `closure-${i + 1}`,
        label:
          typeof entry.label === "string" && entry.label.trim().length > 0
            ? entry.label.trim()
            : `Closure ${i + 1}`,
        startDate: entry.startDate,
        endDate: entry.endDate,
        reason: typeof entry.reason === "string" ? entry.reason.trim() : "",
        isActive: entry.isActive !== false,
      });
    }
  }

  return {
    defaultOpenStatus,
    allWeekdays,
    allowedWeekdays,
    allMonths,
    allowedMonths,
    periodRules,
    recurringRules,
    closureRules,
  };
}

export interface ValidatedGeneralPricingInput {
  baseCurrency: string;
  defaultTourPricingLevels: number;
  defaultTaxRateBps: number;
  taxInclusive: boolean;
  defaultHoldMinutes: number;
  defaultConfirmationMode: EngineConfirmationMode;
  defaultIsRefundable: boolean;
  pricingDefaults: GlobalPricingDefaultsPayload;
  cancellationWindows: UpsertCancellationPolicyWindowInput[];
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function validateGeneralPricingInput(
  raw: unknown
): ValidationResult<ValidatedGeneralPricingInput> {
  const obj = asRecord(raw);

  const baseCurrency =
    typeof obj.baseCurrency === "string"
      ? obj.baseCurrency.trim().toUpperCase()
      : "";
  if (!CURRENCY_CODE_RE.test(baseCurrency)) {
    return { ok: false, error: "Base currency must be a valid 3-letter ISO code (e.g. USD)." };
  }

  const defaultTourPricingLevels = Number(obj.defaultTourPricingLevels);
  if (
    !Number.isInteger(defaultTourPricingLevels) ||
    defaultTourPricingLevels < 1 ||
    defaultTourPricingLevels > 500
  ) {
    return {
      ok: false,
      error: "Default tour pricing levels must be a whole number between 1 and 500.",
    };
  }

  const defaultTaxRateBps = Number(obj.defaultTaxRateBps);
  if (
    !Number.isInteger(defaultTaxRateBps) ||
    defaultTaxRateBps < 0 ||
    defaultTaxRateBps > 10000
  ) {
    return {
      ok: false,
      error: "Default tax rate must be between 0% and 100%.",
    };
  }

  const defaultHoldMinutes = Number(obj.defaultHoldMinutes);
  if (
    !Number.isInteger(defaultHoldMinutes) ||
    defaultHoldMinutes < 1 ||
    defaultHoldMinutes > 10080
  ) {
    return {
      ok: false,
      error: "Booking hold duration must be between 1 and 10,080 minutes.",
    };
  }

  const confirmationMode = obj.defaultConfirmationMode;
  if (confirmationMode !== "instant" && confirmationMode !== "on_request") {
    return {
      ok: false,
      error: "Default confirmation mode must be either instant or on_request.",
    };
  }

  const taxInclusive = Boolean(obj.taxInclusive);
  const defaultIsRefundable = Boolean(obj.defaultIsRefundable);

  // Validate price adjustments
  const rawPricingDefaults = asRecord(obj.pricingDefaults);
  const rawAdjustments = Array.isArray(rawPricingDefaults.priceAdjustments)
    ? rawPricingDefaults.priceAdjustments
    : [];
  if (rawAdjustments.length > 100) {
    return {
      ok: false,
      error: "A maximum of 100 global price adjustment rules is allowed.",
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
      return {
        ok: false,
        error: `Price adjustment "${name}" has an invalid type.`,
      };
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
      entry.startDate === null || entry.startDate === ""
        ? null
        : entry.startDate;
    const endDate =
      entry.endDate === null || entry.endDate === "" ? null : entry.endDate;

    if (startDate !== null && !isValidIsoDate(startDate)) {
      return {
        ok: false,
        error: `Price adjustment "${name}" has an invalid start date.`,
      };
    }
    if (endDate !== null && !isValidIsoDate(endDate)) {
      return {
        ok: false,
        error: `Price adjustment "${name}" has an invalid end date.`,
      };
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
          : `adj-${i + 1}`,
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

  // Validate discount defaults
  const rawDiscounts = asRecord(rawPricingDefaults.discounts);
  const maxDiscountPercentageBps = Number(
    rawDiscounts.maxDiscountPercentageBps ?? 0
  );
  if (
    !Number.isInteger(maxDiscountPercentageBps) ||
    maxDiscountPercentageBps < 0 ||
    maxDiscountPercentageBps > 10000
  ) {
    return {
      ok: false,
      error: "Maximum discount percentage must be between 0% and 100%.",
    };
  }

  const defaultDiscountType =
    rawDiscounts.defaultDiscountType === "fixed_amount"
      ? "fixed_amount"
      : "percentage";
  let defaultDiscountPercentageBps: number | null = null;
  let defaultDiscountFixedMinor: number | null = null;

  if (defaultDiscountType === "percentage") {
    const val = Number(rawDiscounts.defaultDiscountPercentageBps ?? 0);
    if (!Number.isInteger(val) || val < 0 || val > maxDiscountPercentageBps) {
      return {
        ok: false,
        error:
          "Default discount percentage must be between 0% and the maximum allowed discount percentage.",
      };
    }
    defaultDiscountPercentageBps = val;
  } else {
    const val = Number(rawDiscounts.defaultDiscountFixedMinor ?? 0);
    if (!Number.isInteger(val) || val < 0 || val > 100_000_000) {
      return {
        ok: false,
        error: "Default fixed discount amount must be a valid non-negative amount.",
      };
    }
    defaultDiscountFixedMinor = val;
  }

  const discounts: GlobalDiscountDefaults = {
    allowGlobalDiscounts: Boolean(rawDiscounts.allowGlobalDiscounts),
    maxDiscountPercentageBps,
    allowStackingWithAdjustments: Boolean(
      rawDiscounts.allowStackingWithAdjustments
    ),
    defaultDiscountType,
    defaultDiscountPercentageBps,
    defaultDiscountFixedMinor,
  };

  // Validate global cancellation policy windows
  const rawWindows = Array.isArray(obj.cancellationWindows)
    ? obj.cancellationWindows
    : [];
  if (rawWindows.length > 50) {
    return {
      ok: false,
      error: "A maximum of 50 global cancellation policy windows is allowed.",
    };
  }

  const cancellationWindows: UpsertCancellationPolicyWindowInput[] = [];
  const seenHours = new Set<number>();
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
        error: `Cancellation window #${i + 1} charge type must be percentage or fixed_amount.`,
      };
    }

    let chargePercentageBps: number | null = null;
    let chargeFixedMinor: number | null = null;
    let currencyCode: string | null = null;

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
      const winCurr =
        typeof entry.currencyCode === "string" &&
        entry.currencyCode.trim().length > 0
          ? entry.currencyCode.trim().toUpperCase()
          : baseCurrency;
      if (!CURRENCY_CODE_RE.test(winCurr)) {
        return {
          ok: false,
          error: `Cancellation window #${i + 1} has an invalid currency code.`,
        };
      }
      chargeFixedMinor = minor;
      currencyCode = winCurr;
    }

    cancellationWindows.push({
      hoursBeforeStart,
      chargeType,
      chargePercentageBps,
      chargeFixedMinor,
      currencyCode,
      description:
        typeof entry.description === "string"
          ? entry.description.trim().slice(0, 240)
          : "",
      sortOrder: (i + 1) * 10,
      isActive: entry.isActive !== false,
    });
  }

  return {
    ok: true,
    data: {
      baseCurrency,
      defaultTourPricingLevels,
      defaultTaxRateBps,
      taxInclusive,
      defaultHoldMinutes,
      defaultConfirmationMode: confirmationMode,
      defaultIsRefundable,
      pricingDefaults: {
        priceAdjustments,
        discounts,
      },
      cancellationWindows,
    },
  };
}

export interface ValidatedGeneralAvailabilityInput {
  defaultCutoffHours: number;
  defaultTimezone: string;
  availabilityDefaults: GlobalAvailabilityDefaultsPayload;
}

export function validateGeneralAvailabilityInput(
  raw: unknown
): ValidationResult<ValidatedGeneralAvailabilityInput> {
  const obj = asRecord(raw);

  const defaultCutoffHours = Number(obj.defaultCutoffHours);
  if (
    !Number.isInteger(defaultCutoffHours) ||
    defaultCutoffHours < 0 ||
    defaultCutoffHours > 8760
  ) {
    return {
      ok: false,
      error: "Advance booking minimum hours must be a whole number between 0 and 8,760.",
    };
  }

  const defaultTimezone =
    typeof obj.defaultTimezone === "string" ? obj.defaultTimezone.trim() : "";
  if (!isValidIanaTimezone(defaultTimezone)) {
    return {
      ok: false,
      error: "Please select or enter a valid IANA timezone (e.g. UTC, Asia/Dubai).",
    };
  }

  const rawAvail = asRecord(obj.availabilityDefaults);
  const defaultOpenStatus =
    rawAvail.defaultOpenStatus === "closed" ? "closed" : "open";
  const allWeekdays = Boolean(rawAvail.allWeekdays);
  const allowedWeekdays = allWeekdays
    ? [1, 2, 3, 4, 5, 6, 7]
    : normalizeIntArray(rawAvail.allowedWeekdays, 1, 7);
  if (!allWeekdays && allowedWeekdays.length === 0) {
    return {
      ok: false,
      error: "Select at least one weekday or enable All Weekdays.",
    };
  }

  const allMonths = Boolean(rawAvail.allMonths);
  const allowedMonths = allMonths
    ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    : normalizeIntArray(rawAvail.allowedMonths, 1, 12);
  if (!allMonths && allowedMonths.length === 0) {
    return {
      ok: false,
      error: "Select at least one month or enable All Months.",
    };
  }

  // Validate open/closed date-range periods
  const rawPeriods = Array.isArray(rawAvail.periodRules)
    ? rawAvail.periodRules
    : [];
  if (rawPeriods.length > 100) {
    return {
      ok: false,
      error: "A maximum of 100 open/closed date-range periods is allowed.",
    };
  }
  const periodRules: GlobalAvailabilityPeriodRule[] = [];
  for (let i = 0; i < rawPeriods.length; i += 1) {
    const entry = asRecord(rawPeriods[i]);
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!label || label.length > 120) {
      return {
        ok: false,
        error: `Date-range period #${i + 1} requires a label (1–120 characters).`,
      };
    }
    if (!isValidIsoDate(entry.startDate) || !isValidIsoDate(entry.endDate)) {
      return {
        ok: false,
        error: `Date-range period "${label}" must have valid start and end dates.`,
      };
    }
    if (entry.endDate < entry.startDate) {
      return {
        ok: false,
        error: `Date-range period "${label}" end date must be on or after start date.`,
      };
    }
    periodRules.push({
      id:
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 64)
          : `period-${i + 1}`,
      label,
      status: entry.status === "closed" ? "closed" : "open",
      startDate: entry.startDate,
      endDate: entry.endDate,
      isActive: entry.isActive !== false,
    });
  }

  // Validate recurring availability rules
  const rawRecurring = Array.isArray(rawAvail.recurringRules)
    ? rawAvail.recurringRules
    : [];
  if (rawRecurring.length > 100) {
    return {
      ok: false,
      error: "A maximum of 100 recurring availability rules is allowed.",
    };
  }
  const recurringRules: GlobalRecurringAvailabilityRule[] = [];
  for (let i = 0; i < rawRecurring.length; i += 1) {
    const entry = asRecord(rawRecurring[i]);
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!label || label.length > 120) {
      return {
        ok: false,
        error: `Recurring rule #${i + 1} requires a label (1–120 characters).`,
      };
    }
    const ruleAllWeekdays = Boolean(entry.allWeekdays);
    const weekdays = ruleAllWeekdays
      ? [1, 2, 3, 4, 5, 6, 7]
      : normalizeIntArray(entry.weekdays, 1, 7);
    if (!ruleAllWeekdays && weekdays.length === 0) {
      return {
        ok: false,
        error: `Recurring rule "${label}" must select at least one weekday or All Weekdays.`,
      };
    }
    const ruleAllMonths = Boolean(entry.allMonths);
    const months = ruleAllMonths
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      : normalizeIntArray(entry.months, 1, 12);
    if (!ruleAllMonths && months.length === 0) {
      return {
        ok: false,
        error: `Recurring rule "${label}" must select at least one month or All Months.`,
      };
    }
    const startDate =
      entry.startDate === null || entry.startDate === ""
        ? null
        : entry.startDate;
    const endDate =
      entry.endDate === null || entry.endDate === "" ? null : entry.endDate;
    if (startDate !== null && !isValidIsoDate(startDate)) {
      return {
        ok: false,
        error: `Recurring rule "${label}" has an invalid start date.`,
      };
    }
    if (endDate !== null && !isValidIsoDate(endDate)) {
      return {
        ok: false,
        error: `Recurring rule "${label}" has an invalid end date.`,
      };
    }
    if (startDate && endDate && endDate < startDate) {
      return {
        ok: false,
        error: `Recurring rule "${label}" end date must be on or after start date.`,
      };
    }
    recurringRules.push({
      id:
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 64)
          : `recurring-${i + 1}`,
      label,
      status: entry.status === "closed" ? "closed" : "open",
      allWeekdays: ruleAllWeekdays,
      weekdays,
      allMonths: ruleAllMonths,
      months,
      startDate,
      endDate,
      isActive: entry.isActive !== false,
    });
  }

  // Validate date-range closure rules
  const rawClosures = Array.isArray(rawAvail.closureRules)
    ? rawAvail.closureRules
    : [];
  if (rawClosures.length > 100) {
    return {
      ok: false,
      error: "A maximum of 100 date-range closure rules is allowed.",
    };
  }
  const closureRules: GlobalDateRangeClosureRule[] = [];
  for (let i = 0; i < rawClosures.length; i += 1) {
    const entry = asRecord(rawClosures[i]);
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!label || label.length > 120) {
      return {
        ok: false,
        error: `Closure rule #${i + 1} requires a label (1–120 characters).`,
      };
    }
    if (!isValidIsoDate(entry.startDate) || !isValidIsoDate(entry.endDate)) {
      return {
        ok: false,
        error: `Closure rule "${label}" must have valid start and end dates.`,
      };
    }
    if (entry.endDate < entry.startDate) {
      return {
        ok: false,
        error: `Closure rule "${label}" end date must be on or after start date.`,
      };
    }
    closureRules.push({
      id:
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 64)
          : `closure-${i + 1}`,
      label,
      startDate: entry.startDate,
      endDate: entry.endDate,
      reason:
        typeof entry.reason === "string"
          ? entry.reason.trim().slice(0, 240)
          : "",
      isActive: entry.isActive !== false,
    });
  }

  return {
    ok: true,
    data: {
      defaultCutoffHours,
      defaultTimezone,
      availabilityDefaults: {
        defaultOpenStatus,
        allWeekdays,
        allowedWeekdays,
        allMonths,
        allowedMonths,
        periodRules,
        recurringRules,
        closureRules,
      },
    },
  };
}
