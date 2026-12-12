import type {
  AvailabilityCheckRequest,
  AvailabilityCheckResult,
  GlobalAvailabilityDefaultsPayload,
  ResolvedEngineDefaults,
  ServiceAvailabilityConfig,
  ServiceAvailabilityRule,
} from "@/types/booking-engine";
import {
  parseIsoCalendarMonth,
  parseIsoCalendarWeekday,
} from "@/lib/engines/pricing/tour-calculator";
import { parseGlobalAvailabilityDefaults } from "@/lib/engines/settings-validation";
import { hasStructuredAvailabilityPayload } from "@/lib/engines/tour-settings-validation";

function parseUtcDateMidnightMs(dateStr: string): number | null {
  if (parseIsoCalendarWeekday(dateStr) === null) return null;
  const [yStr, mStr, dStr] = dateStr.split("-");
  return Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr));
}

function getTodayUtcMidnightMs(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function isRuleMatchingDate(
  rule: ServiceAvailabilityRule,
  serviceDate: string,
  isoWeekday: number,
): boolean {
  if (!rule.isActive) return false;
  if (serviceDate < rule.startDate || serviceDate > rule.endDate) return false;
  if (
    rule.daysOfWeek &&
    rule.daysOfWeek.length > 0 &&
    !rule.daysOfWeek.includes(isoWeekday)
  ) {
    return false;
  }
  return true;
}

/**
 * Evaluates a structured availability payload (global inherited or independent custom tour copy).
 * Explicit closure rules always prevent booking. No daily passenger capacity restrictions apply.
 */
function evaluateStructuredAvailabilitySchedule(input: {
  schedule: GlobalAvailabilityDefaultsPayload;
  serviceDate: string;
  isoWeekday: number;
  calendarMonth: number;
}): {
  allowed: boolean;
  status: AvailabilityCheckResult["status"];
  reason: string;
  appliedRuleId: string | null;
} {
  const { schedule, serviceDate, isoWeekday, calendarMonth } = input;

  // 1. Explicit date-range closure rules always prevent booking
  for (const closure of schedule.closureRules) {
    if (!closure.isActive) continue;
    if (serviceDate >= closure.startDate && serviceDate <= closure.endDate) {
      return {
        allowed: false,
        status: "blackout",
        reason:
          closure.reason.trim() ||
          `Service is closed (${closure.label}) on the selected date.`,
        appliedRuleId: closure.id,
      };
    }
  }

  // 2. Specific date-range open/closed period rules
  let explicitlyOpened = false;
  let openedRuleId: string | null = null;
  for (const period of schedule.periodRules) {
    if (!period.isActive) continue;
    if (serviceDate < period.startDate || serviceDate > period.endDate) {
      continue;
    }
    if (period.status === "closed") {
      return {
        allowed: false,
        status: "closed",
        reason: `Service is closed during ${period.label}.`,
        appliedRuleId: period.id,
      };
    }
    explicitlyOpened = true;
    openedRuleId ??= period.id;
  }

  // 3. Recurring availability rules (weekdays, months, optional date bounds)
  for (const rec of schedule.recurringRules) {
    if (!rec.isActive) continue;
    if (rec.startDate && serviceDate < rec.startDate) continue;
    if (rec.endDate && serviceDate > rec.endDate) continue;
    if (!rec.allWeekdays && !rec.weekdays.includes(isoWeekday)) continue;
    if (!rec.allMonths && !rec.months.includes(calendarMonth)) continue;

    if (rec.status === "closed") {
      return {
        allowed: false,
        status: "closed",
        reason: `Service is closed by recurring rule "${rec.label}".`,
        appliedRuleId: rec.id,
      };
    }
    explicitlyOpened = true;
    openedRuleId ??= rec.id;
  }

  // 4. Baseline schedule (defaultOpenStatus, operating weekdays, operating months)
  if (!explicitlyOpened) {
    if (schedule.defaultOpenStatus === "closed") {
      return {
        allowed: false,
        status: "closed",
        reason: "Service is closed by default on this date.",
        appliedRuleId: null,
      };
    }

    if (
      !schedule.allWeekdays &&
      !schedule.allowedWeekdays.includes(isoWeekday)
    ) {
      return {
        allowed: false,
        status: "non_operating_day",
        reason: "Service does not operate on this day of the week.",
        appliedRuleId: null,
      };
    }

    if (!schedule.allMonths && !schedule.allowedMonths.includes(calendarMonth)) {
      return {
        allowed: false,
        status: "non_operating_day",
        reason: "Service does not operate in this month.",
        appliedRuleId: null,
      };
    }
  }

  return {
    allowed: true,
    status: "available",
    reason: "Service is available for booking.",
    appliedRuleId: openedRuleId,
  };
}

/**
 * Pure, deterministic Availability Engine evaluator.
 *
 * Resolution order:
 * 1. Validate request date & pax.
 * 2. Check config active / closed status.
 * 3. Resolve effective timezone and cutoff hours (inheriting global when useGlobalDefaults is true).
 * 4. Evaluate structured global/custom schedule (closures, date periods, recurring rules, weekdays, months)
 *    OR legacy per-service table rules.
 * 5. Check advance booking window & cutoff hours.
 * 6. Capacity check only when an explicit non-null capacity exists (no daily passenger capacity limits imposed).
 */
export function evaluateServiceAvailability(input: {
  request: AvailabilityCheckRequest;
  config: ServiceAvailabilityConfig;
  rules: readonly ServiceAvailabilityRule[];
  effectiveDefaults: ResolvedEngineDefaults;
}): AvailabilityCheckResult {
  const { request, config, rules, effectiveDefaults } = input;
  const effectiveTimezone = config.timezone ?? effectiveDefaults.timezone;
  const baseCutoffHours = config.cutoffHours ?? effectiveDefaults.cutoffHours;

  const isoWeekday = parseIsoCalendarWeekday(request.serviceDate);
  const serviceDateMs = parseUtcDateMidnightMs(request.serviceDate);
  if (isoWeekday === null || serviceDateMs === null) {
    return {
      available: false,
      status: "invalid_request",
      reason: "Service date must be a valid YYYY-MM-DD calendar date.",
      remainingCapacity: null,
      effectiveCapacity: config.defaultCapacity,
      effectiveCutoffHours: baseCutoffHours,
      effectiveTimezone,
      appliedRuleId: null,
    };
  }
  const calendarMonth = parseIsoCalendarMonth(request.serviceDate);

  const requestedPax = Math.trunc(request.requestedPax);
  const bookedPax = Math.max(0, Math.trunc(request.bookedPax ?? 0));
  if (requestedPax < 1) {
    return {
      available: false,
      status: "invalid_request",
      reason: "Requested passenger count must be at least 1.",
      remainingCapacity: null,
      effectiveCapacity: config.defaultCapacity,
      effectiveCutoffHours: baseCutoffHours,
      effectiveTimezone,
      appliedRuleId: null,
    };
  }

  if (!config.isActive || config.availabilityMode === "closed") {
    return {
      available: false,
      status: "closed",
      reason: "This service is currently closed for booking.",
      remainingCapacity: 0,
      effectiveCapacity: 0,
      effectiveCutoffHours: baseCutoffHours,
      effectiveTimezone,
      appliedRuleId: null,
    };
  }

  // Sort matching table rules by lowest priority number first, then stable id
  const matchingRules = rules
    .filter((r) => isRuleMatchingDate(r, request.serviceDate, isoWeekday))
    .sort((a, b) =>
      a.priority !== b.priority ? a.priority - b.priority : a.id.localeCompare(b.id),
    );

  // Determine effective overrides from matching table rules
  let effectiveCutoffHours = baseCutoffHours;
  let effectiveCapacity = config.defaultCapacity;
  let primaryRule: ServiceAvailabilityRule | null = null;
  let explicitlyOpened = false;
  let explicitlyOnRequest = false;

  for (const rule of matchingRules) {
    if (rule.ruleType === "blackout" && !explicitlyOpened) {
      return {
        available: false,
        status: "blackout",
        reason: rule.reason.trim() || "Service is blacked out on the selected date.",
        remainingCapacity: 0,
        effectiveCapacity: 0,
        effectiveCutoffHours,
        effectiveTimezone,
        appliedRuleId: rule.id,
      };
    }

    if (rule.ruleType === "open") {
      explicitlyOpened = true;
      primaryRule ??= rule;
      if (rule.capacityOverride !== null) {
        effectiveCapacity = rule.capacityOverride;
      }
      if (rule.cutoffHoursOverride !== null) {
        effectiveCutoffHours = rule.cutoffHoursOverride;
      }
    } else if (rule.ruleType === "on_request") {
      explicitlyOnRequest = true;
      primaryRule ??= rule;
      if (rule.cutoffHoursOverride !== null) {
        effectiveCutoffHours = rule.cutoffHoursOverride;
      }
    } else if (rule.ruleType === "capacity_override") {
      primaryRule ??= rule;
      if (rule.capacityOverride !== null) {
        effectiveCapacity = rule.capacityOverride;
      }
    } else if (rule.ruleType === "cutoff_override") {
      primaryRule ??= rule;
      if (rule.cutoffHoursOverride !== null) {
        effectiveCutoffHours = rule.cutoffHoursOverride;
      }
    }
  }

  // Evaluate structured global or custom JSONB availability schedule
  let structuredRuleId: string | null = null;
  const shouldEvaluateStructured =
    config.useGlobalDefaults ||
    hasStructuredAvailabilityPayload(config.customSettings);

  if (shouldEvaluateStructured && !explicitlyOpened) {
    const schedule = config.useGlobalDefaults
      ? effectiveDefaults.availabilityDefaults
      : parseGlobalAvailabilityDefaults(config.customSettings);

    const structuredResult = evaluateStructuredAvailabilitySchedule({
      schedule,
      serviceDate: request.serviceDate,
      isoWeekday,
      calendarMonth,
    });

    if (!structuredResult.allowed) {
      return {
        available: false,
        status: structuredResult.status,
        reason: structuredResult.reason,
        remainingCapacity: null,
        effectiveCapacity: null,
        effectiveCutoffHours,
        effectiveTimezone,
        appliedRuleId: structuredResult.appliedRuleId,
      };
    }
    structuredRuleId = structuredResult.appliedRuleId;
  }

  // Check mode & operating days for non-structured legacy configs unless explicitly opened
  if (!explicitlyOpened && !hasStructuredAvailabilityPayload(config.customSettings)) {
    if (config.availabilityMode === "specific_dates") {
      return {
        available: false,
        status: "non_operating_day",
        reason: "Service only operates on explicitly opened dates.",
        remainingCapacity: 0,
        effectiveCapacity,
        effectiveCutoffHours,
        effectiveTimezone,
        appliedRuleId: primaryRule?.id ?? null,
      };
    }

    if (
      config.availabilityMode === "weekly_schedule" &&
      !config.operatingDays.includes(isoWeekday)
    ) {
      return {
        available: false,
        status: "non_operating_day",
        reason: "Service does not operate on this day of the week.",
        remainingCapacity: 0,
        effectiveCapacity,
        effectiveCutoffHours,
        effectiveTimezone,
        appliedRuleId: primaryRule?.id ?? null,
      };
    }
  }

  // Advance booking window check (calendar days relative to UTC today)
  const now = request.now ?? new Date();
  const todayMs = getTodayUtcMidnightMs(now);
  const diffDays = Math.floor((serviceDateMs - todayMs) / 86_400_000);

  if (diffDays < config.minAdvanceDays || diffDays > config.maxAdvanceDays) {
    return {
      available: false,
      status: "outside_advance_window",
      reason: `Service date must be between ${config.minAdvanceDays} and ${config.maxAdvanceDays} days in advance.`,
      remainingCapacity: null,
      effectiveCapacity,
      effectiveCutoffHours,
      effectiveTimezone,
      appliedRuleId: primaryRule?.id ?? structuredRuleId,
    };
  }

  // Cutoff hours check (hours remaining until service date start UTC)
  const hoursUntilService = (serviceDateMs - now.getTime()) / 3_600_000;
  if (effectiveCutoffHours > 0 && hoursUntilService < effectiveCutoffHours) {
    return {
      available: false,
      status: "cutoff_passed",
      reason: `Booking cutoff of ${effectiveCutoffHours} hours before service has passed.`,
      remainingCapacity: null,
      effectiveCapacity,
      effectiveCutoffHours,
      effectiveTimezone,
      appliedRuleId: primaryRule?.id ?? structuredRuleId,
    };
  }

  // Capacity check (null capacity = unlimited; no daily passenger capacity limits imposed)
  let remainingCapacity: number | null = null;
  if (effectiveCapacity !== null) {
    remainingCapacity = Math.max(0, effectiveCapacity - bookedPax);
    if (remainingCapacity < requestedPax) {
      return {
        available: false,
        status: "insufficient_capacity",
        reason: "Insufficient remaining capacity for the requested party size.",
        remainingCapacity,
        effectiveCapacity,
        effectiveCutoffHours,
        effectiveTimezone,
        appliedRuleId: primaryRule?.id ?? structuredRuleId,
      };
    }
  }

  if (config.availabilityMode === "on_request" || explicitlyOnRequest) {
    return {
      available: true,
      status: "on_request",
      reason: "Service is available on request.",
      remainingCapacity,
      effectiveCapacity,
      effectiveCutoffHours,
      effectiveTimezone,
      appliedRuleId: primaryRule?.id ?? structuredRuleId,
    };
  }

  return {
    available: true,
    status: "available",
    reason: "Service is available for booking.",
    remainingCapacity,
    effectiveCapacity,
    effectiveCutoffHours,
    effectiveTimezone,
    appliedRuleId: primaryRule?.id ?? structuredRuleId,
  };
}

/**
 * Calendar UI allowlist rule: closed / non-operating / blackout / outside window /
 * cutoff dates must be disabled. Fully booked (`insufficient_capacity`) stays
 * selectable so the existing post-select unavailable messaging remains.
 */
export function isAvailabilityStatusSelectableInCalendar(
  result: AvailabilityCheckResult,
): boolean {
  if (result.available) return true;
  return result.status === "insufficient_capacity";
}

/** Explicit service closures shown with closed-date styling in the calendar. */
export function isAvailabilityStatusClosedInCalendar(
  result: AvailabilityCheckResult,
): boolean {
  return (
    result.status === "closed" ||
    result.status === "blackout" ||
    result.status === "non_operating_day"
  );
}

/** Inclusive YYYY-MM-DD enumeration (UTC calendar dates, no DST shift). */
export function enumerateIsoDatesInclusive(
  fromDate: string,
  toDate: string,
): string[] {
  const fromMs = parseUtcDateMidnightMs(fromDate);
  const toMs = parseUtcDateMidnightMs(toDate);
  if (fromMs === null || toMs === null || fromMs > toMs) return [];

  const out: string[] = [];
  for (let ms = fromMs; ms <= toMs; ms += 86_400_000) {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    out.push(`${y}-${m}-${day}`);
  }
  return out;
}

export type CalendarAvailabilityBuckets = {
  selectableDates: string[];
  closedDates: string[];
};

/**
 * Resolves selectable + closed calendar dates for a range using the same
 * Availability Engine evaluator as single-date booking checks.
 */
export function listCalendarAvailabilityBuckets(input: {
  fromDate: string;
  toDate: string;
  config: ServiceAvailabilityConfig;
  rules: readonly ServiceAvailabilityRule[];
  effectiveDefaults: ResolvedEngineDefaults;
  requestedPax: number;
  bookedPax?: number;
  now?: Date;
}): CalendarAvailabilityBuckets {
  const dates = enumerateIsoDatesInclusive(input.fromDate, input.toDate);
  const selectableDates: string[] = [];
  const closedDates: string[] = [];
  const now = input.now ?? new Date();
  const requestedPax = Math.max(1, Math.trunc(input.requestedPax));

  for (const serviceDate of dates) {
    const result = evaluateServiceAvailability({
      request: {
        serviceType: input.config.serviceType,
        serviceId: input.config.serviceId,
        serviceDate,
        requestedPax,
        bookedPax: input.bookedPax,
        now,
      },
      config: input.config,
      rules: input.rules,
      effectiveDefaults: input.effectiveDefaults,
    });
    if (isAvailabilityStatusSelectableInCalendar(result)) {
      selectableDates.push(serviceDate);
    } else if (isAvailabilityStatusClosedInCalendar(result)) {
      closedDates.push(serviceDate);
    }
  }

  return { selectableDates, closedDates };
}

/** @deprecated Prefer listCalendarAvailabilityBuckets — kept for existing call sites/tests. */
export function listCalendarSelectableServiceDates(
  input: Parameters<typeof listCalendarAvailabilityBuckets>[0],
): string[] {
  return listCalendarAvailabilityBuckets(input).selectableDates;
}
