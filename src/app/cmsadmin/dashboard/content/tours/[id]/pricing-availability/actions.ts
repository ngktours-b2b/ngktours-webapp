"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageServiceAvailability,
  canManageServicePricing,
} from "@/lib/engines";
import { upsertServiceAvailabilityConfig } from "@/lib/engines/availability/service";
import { loadEffectiveEngineDefaults } from "@/lib/engines/defaults";
import {
  loadTourPricingRules,
  replaceCancellationPolicyWindows,
  upsertServicePricingConfig,
  upsertTourPricingLevels,
  upsertTourPricingRule,
} from "@/lib/engines/pricing/service";
import {
  loadTourPricingAvailabilityState,
  type TourPricingAvailabilityState,
} from "@/lib/engines/tour-settings-loader";
import {
  buildCustomAvailabilityCopyFromGlobal,
  validateTourAvailabilitySaveInput,
  validateTourPricingSaveInput,
} from "@/lib/engines/tour-settings-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseUuid } from "@/lib/validation/cms";

export interface TourPricingAvailabilityActionResult {
  ok: boolean;
  message: string | null;
  error: string | null;
  state?: TourPricingAvailabilityState;
}

function pagePath(tourId: string): string {
  return `/cmsadmin/dashboard/content/tours/${tourId}/pricing-availability`;
}

export async function saveTourPricingAction(
  tourIdRaw: string,
  payload: unknown,
): Promise<TourPricingAvailabilityActionResult> {
  const parsedId = parseUuid(tourIdRaw, "Tour id");
  if (!parsedId.ok) {
    return { ok: false, message: null, error: parsedId.error };
  }
  const tourId = parsedId.data;

  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canManageServicePricing(staff, "tour")) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage tour pricing.",
    };
  }

  const rl = await enforceRateLimit({
    key: `cms:tour-pricing:save:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return {
      ok: false,
      message: null,
      error: "Too many updates in a short period. Please wait and try again.",
    };
  }

  const globalDefaults = await loadEffectiveEngineDefaults(supabase, "tour");
  const validated = validateTourPricingSaveInput(
    payload,
    globalDefaults.currencyCode,
  );
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }
  const data = validated.data;

  // 1. Upsert tour pricing config
  const configRes = await upsertServicePricingConfig(supabase, staff, {
    serviceType: "tour",
    serviceId: tourId,
    currencyCode: data.currencyCode,
    useGlobalDefaults: data.useGlobalDefaults,
    taxRateBps: data.taxRateBps,
    taxInclusive: data.taxInclusive,
    isActive: data.isActive,
    tourPricingLevelCount: data.tourPricingLevelCount,
    isRefundable: data.isRefundable,
    useGlobalCancellationPolicy: data.useGlobalCancellationPolicy,
    overrideSettings: data.overrideSettings as unknown as Record<string, unknown>,
  });
  if (!configRes.ok) {
    return { ok: false, message: null, error: configRes.error };
  }

  // 2. Ensure primary adult_indexed tour_pricing_rules row exists
  const existingRules = await loadTourPricingRules(supabase, tourId);
  let primaryRule =
    existingRules.find((r) => r.pricingModel === "adult_indexed") ?? null;

  if (!primaryRule) {
    const ruleRes = await upsertTourPricingRule(supabase, staff, {
      pricingConfigId: configRes.data.id,
      tourId,
      ruleName: "Standard Passenger Pricing",
      pricingModel: "adult_indexed",
      minPax: 1,
      maxPax: null,
      adultPriceMinor: 0,
      childPriceMinor: 0,
      infantPriceMinor: 0,
      priority: 100,
      isActive: true,
    });
    if (!ruleRes.ok) {
      return { ok: false, message: null, error: ruleRes.error };
    }
    primaryRule = ruleRes.data;
  }

  // 3. Upsert manually configured Adult 1..N / Child 1..N / Infant levels
  if (data.levels.length > 0) {
    const levelsRes = await upsertTourPricingLevels(supabase, staff, {
      pricingRuleId: primaryRule.id,
      tourId,
      levels: data.levels,
    });
    if (!levelsRes.ok) {
      return { ok: false, message: null, error: levelsRes.error };
    }
  }

  // 4. Replace tour-specific cancellation windows if overriding global policy
  if (!data.useGlobalCancellationPolicy) {
    const winRes = await replaceCancellationPolicyWindows(supabase, staff, {
      ownerType: "service_override",
      serviceType: "tour",
      pricingConfigId: configRes.data.id,
      windows: data.cancellationWindows,
    });
    if (!winRes.ok) {
      return { ok: false, message: null, error: winRes.error };
    }
  }

  const refreshed = await loadTourPricingAvailabilityState(supabase, tourId);
  revalidatePath(pagePath(tourId));

  return {
    ok: true,
    message: "Tour pricing settings, passenger levels, and extras saved.",
    error: null,
    state: refreshed,
  };
}

export async function switchTourToCustomAvailabilityAction(
  tourIdRaw: string,
): Promise<TourPricingAvailabilityActionResult> {
  const parsedId = parseUuid(tourIdRaw, "Tour id");
  if (!parsedId.ok) {
    return { ok: false, message: null, error: parsedId.error };
  }
  const tourId = parsedId.data;

  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canManageServiceAvailability(staff, "tour")) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage tour availability.",
    };
  }

  const rl = await enforceRateLimit({
    key: `cms:tour-availability:switch:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return {
      ok: false,
      message: null,
      error: "Too many updates in a short period. Please wait and try again.",
    };
  }

  const globalDefaults = await loadEffectiveEngineDefaults(supabase, "tour");
  const copied = buildCustomAvailabilityCopyFromGlobal({
    globalTimezone: globalDefaults.timezone,
    globalCutoffHours: globalDefaults.cutoffHours,
    globalAvailability: globalDefaults.availabilityDefaults,
  });

  const saveRes = await upsertServiceAvailabilityConfig(supabase, staff, {
    serviceType: "tour",
    serviceId: tourId,
    availabilityMode: "daily",
    useGlobalDefaults: false,
    timezone: copied.timezone,
    cutoffHours: copied.cutoffHours,
    defaultCapacity: null, // No daily passenger capacity limits
    operatingDays: copied.customAvailability.allWeekdays
      ? [1, 2, 3, 4, 5, 6, 7]
      : copied.customAvailability.allowedWeekdays,
    isActive: true,
    customSettings: copied.customAvailability as unknown as Record<string, unknown>,
  });

  if (!saveRes.ok) {
    return { ok: false, message: null, error: saveRes.error };
  }

  const refreshed = await loadTourPricingAvailabilityState(supabase, tourId);
  revalidatePath(pagePath(tourId));

  return {
    ok: true,
    message:
      "Switched to Custom Availability. Current global settings were copied as your independent starting point.",
    error: null,
    state: refreshed,
  };
}

export async function saveTourAvailabilityAction(
  tourIdRaw: string,
  payload: unknown,
): Promise<TourPricingAvailabilityActionResult> {
  const parsedId = parseUuid(tourIdRaw, "Tour id");
  if (!parsedId.ok) {
    return { ok: false, message: null, error: parsedId.error };
  }
  const tourId = parsedId.data;

  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canManageServiceAvailability(staff, "tour")) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage tour availability.",
    };
  }

  const rl = await enforceRateLimit({
    key: `cms:tour-availability:save:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return {
      ok: false,
      message: null,
      error: "Too many updates in a short period. Please wait and try again.",
    };
  }

  const validated = validateTourAvailabilitySaveInput(payload);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }
  const data = validated.data;

  const saveRes = await upsertServiceAvailabilityConfig(supabase, staff, {
    serviceType: "tour",
    serviceId: tourId,
    availabilityMode: "daily",
    useGlobalDefaults: data.useGlobalDefaults,
    timezone: data.timezone,
    cutoffHours: data.cutoffHours,
    defaultCapacity: null, // No daily passenger capacity limits
    operatingDays:
      data.customAvailability && !data.customAvailability.allWeekdays
        ? data.customAvailability.allowedWeekdays
        : [1, 2, 3, 4, 5, 6, 7],
    isActive: data.isActive,
    customSettings: data.customAvailability
      ? (data.customAvailability as unknown as Record<string, unknown>)
      : {},
  });

  if (!saveRes.ok) {
    return { ok: false, message: null, error: saveRes.error };
  }

  const refreshed = await loadTourPricingAvailabilityState(supabase, tourId);
  revalidatePath(pagePath(tourId));

  return {
    ok: true,
    message: data.useGlobalDefaults
      ? "Tour restored to Global Availability inheritance. Audit history has been preserved."
      : "Custom tour availability settings saved.",
    error: null,
    state: refreshed,
  };
}
