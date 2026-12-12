"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageEngineDefaults } from "@/lib/engines";
import {
  loadEngineGlobalDefaultsRow,
  upsertEngineGlobalDefaults,
} from "@/lib/engines/defaults";
import { replaceCancellationPolicyWindows } from "@/lib/engines/pricing/service";
import {
  loadPricingAvailabilitySettings,
  type PricingAvailabilitySettingsState,
} from "@/lib/engines/settings-loader";
import {
  validateGeneralAvailabilityInput,
  validateGeneralPricingInput,
} from "@/lib/engines/settings-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface PricingAvailabilityActionResult {
  ok: boolean;
  message: string | null;
  error: string | null;
  state?: PricingAvailabilitySettingsState;
}

const SETTINGS_PATH = "/cmsadmin/dashboard/settings/pricing-availability";

async function gateSettingsMutation(actionKey: string) {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canManageEngineDefaults(staff)) {
    return {
      ok: false as const,
      result: {
        ok: false,
        message: null,
        error:
          "You do not have permission to update pricing and availability settings.",
      },
    };
  }

  const rate = await enforceRateLimit({
    key: `cms:engine-settings:${actionKey}:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rate.allowed) {
    return {
      ok: false as const,
      result: {
        ok: false,
        message: null,
        error:
          "Too many updates in a short period. Please wait a moment and try again.",
      },
    };
  }

  return { ok: true as const, supabase, staff };
}

export async function saveGeneralPricingSettingsAction(
  payload: unknown
): Promise<PricingAvailabilityActionResult> {
  const gate = await gateSettingsMutation("pricing");
  if (!gate.ok) return gate.result;

  const validated = validateGeneralPricingInput(payload);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const { row: existing } = await loadEngineGlobalDefaultsRow(
    gate.supabase,
    "global"
  );
  const data = validated.data;

  const upsertResult = await upsertEngineGlobalDefaults(
    gate.supabase,
    gate.staff,
    {
      scope: "global",
      baseCurrency: data.baseCurrency,
      defaultTimezone: existing?.defaultTimezone ?? "UTC",
      defaultCancellationPolicyId: existing?.defaultCancellationPolicyId ?? null,
      defaultHoldMinutes: data.defaultHoldMinutes,
      defaultCutoffHours: existing?.defaultCutoffHours ?? 24,
      defaultTaxRateBps: data.defaultTaxRateBps,
      taxInclusive: data.taxInclusive,
      defaultConfirmationMode: data.defaultConfirmationMode,
      defaultTourPricingLevels: data.defaultTourPricingLevels,
      defaultIsRefundable: data.defaultIsRefundable,
      pricingDefaults: {
        ...(existing?.pricingDefaults ?? {}),
        priceAdjustments: data.pricingDefaults.priceAdjustments,
        discounts: data.pricingDefaults.discounts,
      },
      availabilityDefaults: existing?.availabilityDefaults ?? {},
      bookingDefaults: existing?.bookingDefaults ?? {},
    }
  );

  if (!upsertResult.ok) {
    return { ok: false, message: null, error: upsertResult.error };
  }

  const windowsResult = await replaceCancellationPolicyWindows(
    gate.supabase,
    gate.staff,
    {
      ownerType: "global_default",
      defaultScope: "global",
      windows: data.cancellationWindows,
    }
  );

  if (!windowsResult.ok) {
    return { ok: false, message: null, error: windowsResult.error };
  }

  const refreshed = await loadPricingAvailabilitySettings(gate.supabase);
  revalidatePath(SETTINGS_PATH);

  return {
    ok: true,
    message: "General pricing settings and cancellation windows saved.",
    error: null,
    state: refreshed,
  };
}

export async function saveGeneralAvailabilitySettingsAction(
  payload: unknown
): Promise<PricingAvailabilityActionResult> {
  const gate = await gateSettingsMutation("availability");
  if (!gate.ok) return gate.result;

  const validated = validateGeneralAvailabilityInput(payload);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const { row: existing } = await loadEngineGlobalDefaultsRow(
    gate.supabase,
    "global"
  );
  const data = validated.data;

  const upsertResult = await upsertEngineGlobalDefaults(
    gate.supabase,
    gate.staff,
    {
      scope: "global",
      baseCurrency: existing?.baseCurrency ?? "USD",
      defaultTimezone: data.defaultTimezone,
      defaultCancellationPolicyId: existing?.defaultCancellationPolicyId ?? null,
      defaultHoldMinutes: existing?.defaultHoldMinutes ?? 15,
      defaultCutoffHours: data.defaultCutoffHours,
      defaultTaxRateBps: existing?.defaultTaxRateBps ?? 0,
      taxInclusive: existing?.taxInclusive ?? true,
      defaultConfirmationMode: existing?.defaultConfirmationMode ?? "instant",
      defaultTourPricingLevels: existing?.defaultTourPricingLevels ?? 45,
      defaultIsRefundable: existing?.defaultIsRefundable ?? true,
      pricingDefaults: existing?.pricingDefaults ?? {},
      availabilityDefaults: {
        ...(existing?.availabilityDefaults ?? {}),
        defaultOpenStatus: data.availabilityDefaults.defaultOpenStatus,
        allWeekdays: data.availabilityDefaults.allWeekdays,
        allowedWeekdays: data.availabilityDefaults.allowedWeekdays,
        allMonths: data.availabilityDefaults.allMonths,
        allowedMonths: data.availabilityDefaults.allowedMonths,
        periodRules: data.availabilityDefaults.periodRules,
        recurringRules: data.availabilityDefaults.recurringRules,
        closureRules: data.availabilityDefaults.closureRules,
      },
      bookingDefaults: existing?.bookingDefaults ?? {},
    }
  );

  if (!upsertResult.ok) {
    return { ok: false, message: null, error: upsertResult.error };
  }

  const refreshed = await loadPricingAvailabilitySettings(gate.supabase);
  revalidatePath(SETTINGS_PATH);

  return {
    ok: true,
    message: "General availability settings saved.",
    error: null,
    state: refreshed,
  };
}
