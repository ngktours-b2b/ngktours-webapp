import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AvailabilityMode,
  AvailabilityRuleType,
  CancellationChargeType,
  CancellationPolicyWindow,
  CancellationWindowOwnerType,
  EngineConfirmationMode,
  EngineDefaultScope,
  EngineGlobalDefaults,
  EngineServiceType,
  ResolvedEngineDefaults,
  SelectedTourExtraInput,
  ServiceAvailabilityConfig,
  ServiceAvailabilityRule,
  ServicePricingConfig,
  TourDateEvaluationResult,
  TourPricingLevel,
  TourPricingModel,
  TourPricingRule,
} from "@/types/booking-engine";
import type { Database } from "@/types/database.types";
import type { VerifiedStorefrontUser } from "@/types/rbac";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import {
  evaluateServiceAvailability,
  listCalendarAvailabilityBuckets,
} from "@/lib/engines/availability/evaluator";
import {
  loadServiceAvailabilityConfig,
  loadServiceAvailabilityRules,
} from "@/lib/engines/availability/service";
import {
  loadEffectiveEngineDefaults,
} from "@/lib/engines/defaults";
import { resolveEffectiveEngineDefaults } from "@/lib/engines/defaults-resolver";
import { calculateTourPriceQuote } from "@/lib/engines/pricing/tour-calculator";
import {
  loadCancellationPolicyWindows,
  loadServicePricingConfig,
} from "@/lib/engines/pricing/service";
import { evaluateTourDateAndPricing } from "@/lib/engines/tour-evaluation";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asNullableBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n));
}

function asNullableNumberArray(value: unknown): number[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return null;
  return asNumberArray(value);
}

function isMissingRpcError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    msg.includes("could not find the function") ||
    msg.includes("does not exist")
  );
}

function mapDefaultsFromRpc(raw: unknown): ResolvedEngineDefaults {
  const rec = asRecord(raw);
  if (!rec) {
    return resolveEffectiveEngineDefaults({});
  }
  const globalRow: EngineGlobalDefaults = {
    id: "global",
    scope: "global",
    baseCurrency: asString(rec.base_currency, "USD"),
    defaultTimezone: asString(rec.default_timezone, "Asia/Dubai"),
    defaultCancellationPolicyId: asNullableString(
      rec.default_cancellation_policy_id,
    ),
    defaultHoldMinutes: asNumber(rec.default_hold_minutes, 15),
    defaultCutoffHours: asNumber(rec.default_cutoff_hours, 24),
    defaultTaxRateBps: asNumber(rec.default_tax_rate_bps, 0),
    taxInclusive: asBoolean(rec.tax_inclusive, true),
    defaultConfirmationMode: asString(
      rec.default_confirmation_mode,
      "instant",
    ) as EngineConfirmationMode,
    defaultTourPricingLevels: asNumber(rec.default_tour_pricing_levels, 10),
    defaultIsRefundable: asBoolean(rec.default_is_refundable, true),
    pricingDefaults: {},
    availabilityDefaults: {},
    bookingDefaults: {},
    createdAt: "",
    updatedAt: "",
  };
  return resolveEffectiveEngineDefaults({ globalRow });
}

function mapAvailabilityConfigFromRpc(
  raw: unknown,
): ServiceAvailabilityConfig | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  return {
    id: asString(rec.id),
    serviceType: asString(rec.service_type, "tour") as EngineServiceType,
    serviceId: asString(rec.service_id),
    tourId: asNullableString(rec.tour_id),
    availabilityMode: asString(
      rec.availability_mode,
      "daily",
    ) as AvailabilityMode,
    useGlobalDefaults: asBoolean(rec.use_global_defaults, true),
    timezone: asNullableString(rec.timezone),
    cutoffHours: asNullableNumber(rec.cutoff_hours),
    minAdvanceDays: asNumber(rec.min_advance_days, 0),
    maxAdvanceDays: asNumber(rec.max_advance_days, 365),
    defaultCapacity: asNullableNumber(rec.default_capacity),
    operatingDays: asNumberArray(rec.operating_days),
    isActive: asBoolean(rec.is_active, true),
    customSettings: asRecord(rec.custom_settings) ?? {},
    createdAt: asString(rec.created_at),
    updatedAt: asString(rec.updated_at),
  };
}

function mapAvailabilityRulesFromRpc(raw: unknown): ServiceAvailabilityRule[] {
  return asArray(raw)
    .map(asRecord)
    .filter((r): r is Record<string, unknown> => r !== null)
    .map((rec) => ({
      id: asString(rec.id),
      availabilityConfigId: asString(rec.availability_config_id),
      ruleType: asString(rec.rule_type, "open") as AvailabilityRuleType,
      startDate: asString(rec.start_date),
      endDate: asString(rec.end_date),
      daysOfWeek: asNullableNumberArray(rec.days_of_week),
      capacityOverride: asNullableNumber(rec.capacity_override),
      cutoffHoursOverride: asNullableNumber(rec.cutoff_hours_override),
      priority: asNumber(rec.priority, 100),
      reason: asString(rec.reason),
      isActive: asBoolean(rec.is_active, true),
      metadata: asRecord(rec.metadata) ?? {},
      createdAt: asString(rec.created_at),
      updatedAt: asString(rec.updated_at),
    }));
}

function mapPricingConfigFromRpc(raw: unknown): ServicePricingConfig | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  return {
    id: asString(rec.id),
    serviceType: asString(rec.service_type, "tour") as EngineServiceType,
    serviceId: asString(rec.service_id),
    tourId: asNullableString(rec.tour_id),
    currencyCode: asNullableString(rec.currency_code),
    useGlobalDefaults: asBoolean(rec.use_global_defaults, true),
    taxRateBps: asNullableNumber(rec.tax_rate_bps),
    taxInclusive: asNullableBoolean(rec.tax_inclusive),
    cancellationPolicyId: asNullableString(rec.cancellation_policy_id),
    tourPricingLevelCount: asNullableNumber(rec.tour_pricing_level_count),
    isRefundable: asNullableBoolean(rec.is_refundable),
    useGlobalCancellationPolicy: asBoolean(
      rec.use_global_cancellation_policy,
      true,
    ),
    isActive: asBoolean(rec.is_active, true),
    version: asNumber(rec.version, 1),
    overrideSettings: asRecord(rec.override_settings) ?? {},
    createdAt: asString(rec.created_at),
    updatedAt: asString(rec.updated_at),
  };
}

function mapTourRulesFromRpc(raw: unknown): TourPricingRule[] {
  return asArray(raw)
    .map(asRecord)
    .filter((r): r is Record<string, unknown> => r !== null)
    .map((rec) => ({
      id: asString(rec.id),
      pricingConfigId: asString(rec.pricing_config_id),
      tourId: asString(rec.tour_id),
      ruleName: asString(rec.rule_name, "Standard Rate"),
      pricingModel: asString(
        rec.pricing_model,
        "per_person",
      ) as TourPricingModel,
      validFrom: asNullableString(rec.valid_from),
      validTo: asNullableString(rec.valid_to),
      daysOfWeek: asNullableNumberArray(rec.days_of_week),
      minPax: asNumber(rec.min_pax, 1),
      maxPax: asNullableNumber(rec.max_pax),
      adultPriceMinor: asNumber(rec.adult_price_minor, 0),
      childPriceMinor: asNumber(rec.child_price_minor, 0),
      infantPriceMinor: asNumber(rec.infant_price_minor, 0),
      groupPriceMinor: asNullableNumber(rec.group_price_minor),
      // Internal net supplier costs are intentionally never returned by storefront RPCs
      netAdultCostMinor: null,
      netChildCostMinor: null,
      priority: asNumber(rec.priority, 100),
      isActive: asBoolean(rec.is_active, true),
      metadata: asRecord(rec.metadata) ?? {},
      createdAt: asString(rec.created_at),
      updatedAt: asString(rec.updated_at),
    }));
}

function mapTourLevelsFromRpc(raw: unknown): TourPricingLevel[] {
  return asArray(raw)
    .map(asRecord)
    .filter((r): r is Record<string, unknown> => r !== null)
    .map((rec) => ({
      id: asString(rec.id),
      pricingRuleId: asString(rec.pricing_rule_id),
      tourId: asString(rec.tour_id),
      paxIndex: asNumber(rec.pax_index, 1),
      adultPriceMinor: asNumber(rec.adult_price_minor, 0),
      childPriceMinor: asNumber(rec.child_price_minor, 0),
      infantPriceMinor: asNumber(rec.infant_price_minor, 0),
      // Internal net supplier costs are intentionally never returned by storefront RPCs
      netAdultCostMinor: null,
      netChildCostMinor: null,
      createdAt: asString(rec.created_at),
      updatedAt: asString(rec.updated_at),
    }));
}

function mapCancellationWindowsFromRpc(
  raw: unknown,
): CancellationPolicyWindow[] {
  return asArray(raw)
    .map(asRecord)
    .filter((r): r is Record<string, unknown> => r !== null)
    .map((rec) => ({
      id: asString(rec.id),
      ownerType: asString(
        rec.owner_type,
        "global_default",
      ) as CancellationWindowOwnerType,
      defaultScope: asNullableString(
        rec.default_scope,
      ) as EngineDefaultScope | null,
      pricingConfigId: asNullableString(rec.pricing_config_id),
      hoursBeforeStart: asNumber(rec.hours_before_start, 0),
      chargeType: asString(
        rec.charge_type,
        "percentage",
      ) as CancellationChargeType,
      chargePercentageBps: asNullableNumber(rec.charge_percentage_bps),
      chargeFixedMinor: asNullableNumber(rec.charge_fixed_minor),
      currencyCode: asNullableString(rec.currency_code),
      description: asString(rec.description),
      sortOrder: asNumber(rec.sort_order, 100),
      isActive: asBoolean(rec.is_active, true),
      createdAt: asString(rec.created_at),
      updatedAt: asString(rec.updated_at),
    }));
}

export interface StorefrontTourEvaluationBundle {
  evaluation: TourDateEvaluationResult;
  pricingConfig: ServicePricingConfig | null;
  defaults: ResolvedEngineDefaults;
  globalCancellationWindows: CancellationPolicyWindow[];
  serviceCancellationWindows: CancellationPolicyWindow[];
}

/**
 * Evaluates a published tour's availability, authoritative price quote, and
 * cancellation policy windows through the narrowly scoped SECURITY DEFINER
 * storefront RPCs (`storefront_get_service_availability_context` and
 * `storefront_get_tour_pricing_context`), reusing the shared pure Availability
 * and Pricing engines without weakening manager-only table RLS.
 *
 * Pre-condition: caller MUST have already verified `assertMfaSatisfied(supabase)`
 * and `canViewStorefrontPrices(viewer)`.
 */
export async function evaluateStorefrontTourViaScopedRpc(
  supabase: SupabaseClient<Database>,
  input: {
    tourId: string;
    serviceDate: string;
    adults: number;
    children: number;
    infants?: number;
    selectedExtras?: SelectedTourExtraInput[];
    now?: Date;
  },
  viewer: VerifiedStorefrontUser,
): Promise<
  | { ok: true; bundle: StorefrontTourEvaluationBundle }
  | { ok: false; error: string }
> {
  if (!canViewStorefrontPrices(viewer)) {
    return {
      ok: false,
      error: "Approved B2B agent or authorized staff access is required.",
    };
  }

  const totalPax = Math.max(
    1,
    Math.trunc(input.adults) +
      Math.max(0, Math.trunc(input.children)) +
      Math.max(0, Math.trunc(input.infants ?? 0)),
  );

  const [availRpc, pricingRpc] = await Promise.all([
    supabase.rpc("storefront_get_service_availability_context", {
      p_service_type: "tour",
      p_service_id: input.tourId,
      p_service_date: input.serviceDate,
    }),
    supabase.rpc("storefront_get_tour_pricing_context", {
      p_tour_id: input.tourId,
      p_service_date: input.serviceDate,
    }),
  ]);

  // Graceful pre-patch fallback for authorized staff managers only (never uses service_role)
  if (isMissingRpcError(availRpc.error) || isMissingRpcError(pricingRpc.error)) {
    const isStaffManager =
      viewer.accountType === "staff" &&
      (viewer.roleSlugs.includes("super_admin") ||
        viewer.permissions.includes("cms.content.manage") ||
        viewer.permissions.includes("tms.tours.manage"));

    if (!isStaffManager) {
      return {
        ok: false,
        error:
          "Storefront pricing service is pending database patch activation. Please contact an administrator.",
      };
    }

    const [evaluation, pricingConfig, defaults] = await Promise.all([
      evaluateTourDateAndPricing(supabase, input, viewer),
      loadServicePricingConfig(supabase, "tour", input.tourId),
      loadEffectiveEngineDefaults(supabase, "tour"),
    ]);
    const [globalCancellationWindows, serviceCancellationWindows] =
      await Promise.all([
        loadCancellationPolicyWindows(supabase, {
          ownerType: "global_default",
          defaultScope: "global",
        }),
        pricingConfig
          ? loadCancellationPolicyWindows(supabase, {
              ownerType: "service_override",
              pricingConfigId: pricingConfig.id,
            })
          : Promise.resolve([]),
      ]);

    return {
      ok: true,
      bundle: {
        evaluation,
        pricingConfig,
        defaults,
        globalCancellationWindows,
        serviceCancellationWindows,
      },
    };
  }

  if (availRpc.error || pricingRpc.error) {
    return {
      ok: false,
      error: "You are not authorized to access pricing for this tour.",
    };
  }

  const availPayload = asRecord(availRpc.data);
  const pricingPayload = asRecord(pricingRpc.data);

  // NULL return from RPC means the tour does not exist or is not published
  if (!availPayload || !pricingPayload) {
    return {
      ok: false,
      error: "This tour is currently unavailable for booking.",
    };
  }

  const defaults = mapDefaultsFromRpc(
    pricingPayload.defaults ?? availPayload.defaults,
  );
  const availConfig = mapAvailabilityConfigFromRpc(availPayload.config) ?? {
    id: "",
    serviceType: "tour",
    serviceId: input.tourId,
    tourId: input.tourId,
    availabilityMode: "daily",
    useGlobalDefaults: true,
    timezone: null,
    cutoffHours: null,
    minAdvanceDays: 0,
    maxAdvanceDays: 3650,
    defaultCapacity: null,
    operatingDays: [1, 2, 3, 4, 5, 6, 7],
    isActive: true,
    customSettings: {},
    createdAt: "",
    updatedAt: "",
  };
  const availRules = mapAvailabilityRulesFromRpc(availPayload.rules);

  const availability = evaluateServiceAvailability({
    request: {
      serviceType: "tour",
      serviceId: input.tourId,
      serviceDate: input.serviceDate,
      requestedPax: totalPax,
      now: input.now,
    },
    config: availConfig,
    rules: availRules,
    effectiveDefaults: defaults,
  });

  const pricingConfig = mapPricingConfigFromRpc(pricingPayload.config);
  const globalCancellationWindows = mapCancellationWindowsFromRpc(
    pricingPayload.global_cancellation_windows,
  );
  const serviceCancellationWindows = mapCancellationWindowsFromRpc(
    pricingPayload.service_cancellation_windows,
  );

  if (!availability.available) {
    return {
      ok: true,
      bundle: {
        evaluation: {
          available: false,
          availability,
          quote: null,
        },
        pricingConfig,
        defaults,
        globalCancellationWindows,
        serviceCancellationWindows,
      },
    };
  }

  const rules = mapTourRulesFromRpc(pricingPayload.rules);
  const levels = mapTourLevelsFromRpc(pricingPayload.levels);

  const quote = pricingConfig
    ? calculateTourPriceQuote({
        request: {
          tourId: input.tourId,
          serviceDate: input.serviceDate,
          adults: input.adults,
          children: input.children,
          infants: input.infants,
          selectedExtras: input.selectedExtras,
        },
        config: pricingConfig,
        rules,
        levels,
        effectiveDefaults: defaults,
      })
    : {
        ok: false as const,
        code: "pricing_inactive" as const,
        message: "No pricing configuration exists for this tour.",
      };

  return {
    ok: true,
    bundle: {
      evaluation: {
        available: true,
        availability,
        quote,
      },
      pricingConfig,
      defaults,
      globalCancellationWindows,
      serviceCancellationWindows,
    },
  };
}

/**
 * Loads storefront availability context once, then resolves selectable calendar
 * dates for an inclusive YYYY-MM-DD range with the shared Availability Engine.
 *
 * Pre-condition: caller MUST have already verified MFA + price ACL.
 */
export async function loadStorefrontTourCalendarSelectableDates(
  supabase: SupabaseClient<Database>,
  input: {
    tourId: string;
    fromDate: string;
    toDate: string;
    requestedPax: number;
    now?: Date;
  },
  viewer: VerifiedStorefrontUser,
): Promise<
  | { ok: true; selectableDates: string[]; closedDates: string[] }
  | { ok: false; error: string }
> {
  if (!canViewStorefrontPrices(viewer)) {
    return {
      ok: false,
      error: "Approved B2B agent or authorized staff access is required.",
    };
  }

  const availRpc = await supabase.rpc(
    "storefront_get_service_availability_context",
    {
      p_service_type: "tour",
      p_service_id: input.tourId,
      p_service_date: input.fromDate,
    },
  );

  if (isMissingRpcError(availRpc.error)) {
    const isStaffManager =
      viewer.accountType === "staff" &&
      (viewer.roleSlugs.includes("super_admin") ||
        viewer.permissions.includes("cms.content.manage") ||
        viewer.permissions.includes("tms.tours.manage"));

    if (!isStaffManager) {
      return {
        ok: false,
        error:
          "Storefront availability calendar is pending database patch activation. Please contact an administrator.",
      };
    }

    const [config, defaults] = await Promise.all([
      loadServiceAvailabilityConfig(supabase, "tour", input.tourId),
      loadEffectiveEngineDefaults(supabase, "tour"),
    ]);
    const inheritedConfig: ServiceAvailabilityConfig = config ?? {
      id: "",
      serviceType: "tour",
      serviceId: input.tourId,
      tourId: input.tourId,
      availabilityMode: "daily",
      useGlobalDefaults: true,
      timezone: null,
      cutoffHours: null,
      minAdvanceDays: 0,
      maxAdvanceDays: 3650,
      defaultCapacity: null,
      operatingDays: [1, 2, 3, 4, 5, 6, 7],
      isActive: true,
      customSettings: {},
      createdAt: "",
      updatedAt: "",
    };
    const rules = config
      ? await loadServiceAvailabilityRules(supabase, config.id)
      : [];

    return {
      ok: true,
      ...listCalendarAvailabilityBuckets({
        fromDate: input.fromDate,
        toDate: input.toDate,
        config: inheritedConfig,
        rules,
        effectiveDefaults: defaults,
        requestedPax: input.requestedPax,
        now: input.now,
      }),
    };
  }

  if (availRpc.error) {
    return {
      ok: false,
      error: "You are not authorized to access availability for this tour.",
    };
  }

  const availPayload = asRecord(availRpc.data);
  if (!availPayload) {
    return {
      ok: false,
      error: "This tour is currently unavailable for booking.",
    };
  }

  const defaults = mapDefaultsFromRpc(availPayload.defaults);
  const availConfig = mapAvailabilityConfigFromRpc(availPayload.config) ?? {
    id: "",
    serviceType: "tour" as const,
    serviceId: input.tourId,
    tourId: input.tourId,
    availabilityMode: "daily" as const,
    useGlobalDefaults: true,
    timezone: null,
    cutoffHours: null,
    minAdvanceDays: 0,
    maxAdvanceDays: 3650,
    defaultCapacity: null,
    operatingDays: [1, 2, 3, 4, 5, 6, 7],
    isActive: true,
    customSettings: {},
    createdAt: "",
    updatedAt: "",
  };
  const availRules = mapAvailabilityRulesFromRpc(availPayload.rules);

  return {
    ok: true,
    ...listCalendarAvailabilityBuckets({
      fromDate: input.fromDate,
      toDate: input.toDate,
      config: availConfig,
      rules: availRules,
      effectiveDefaults: defaults,
      requestedPax: input.requestedPax,
      now: input.now,
    }),
  };
}
