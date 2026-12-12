import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  EngineConfirmationMode,
  EngineDefaultScope,
  EngineGlobalDefaults,
  EngineServiceType,
  ResolvedEngineDefaults,
  UpsertEngineGlobalDefaultsInput,
} from "@/types/booking-engine";
import type { Database, Json } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import { resolveEffectiveEngineDefaults } from "@/lib/engines/defaults-resolver";
import { canManageEngineDefaults } from "@/lib/engines/permissions";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { mapSafeAdminError } from "@/lib/validation/cms";

type DefaultsRow = Database["public"]["Tables"]["engine_global_defaults"]["Row"];

function asObject(value: Json | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapDefaultsRow(row: DefaultsRow): EngineGlobalDefaults {
  return {
    id: row.id,
    scope: row.scope as EngineDefaultScope,
    baseCurrency: row.base_currency,
    defaultTimezone: row.default_timezone,
    defaultCancellationPolicyId: row.default_cancellation_policy_id,
    defaultHoldMinutes: row.default_hold_minutes,
    defaultCutoffHours: row.default_cutoff_hours,
    defaultTaxRateBps: row.default_tax_rate_bps,
    taxInclusive: row.tax_inclusive,
    defaultConfirmationMode: row.default_confirmation_mode as EngineConfirmationMode,
    defaultTourPricingLevels: row.default_tour_pricing_levels,
    defaultIsRefundable: row.default_is_refundable,
    pricingDefaults: asObject(row.pricing_defaults),
    availabilityDefaults: asObject(row.availability_defaults),
    bookingDefaults: asObject(row.booking_defaults),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function loadEngineGlobalDefaultsRow(
  supabase: SupabaseClient<Database>,
  scope: EngineGlobalDefaults["scope"] = "global",
): Promise<{
  row: EngineGlobalDefaults | null;
  errorCode: string | null;
}> {
  const { data, error } = await supabase
    .from("engine_global_defaults")
    .select("*")
    .eq("scope", scope)
    .maybeSingle();

  if (error) {
    return { row: null, errorCode: error.code ?? "UNKNOWN" };
  }

  return { row: data ? mapDefaultsRow(data) : null, errorCode: null };
}

export async function loadEffectiveEngineDefaults(
  supabase: SupabaseClient<Database>,
  _serviceType?: EngineServiceType,
): Promise<ResolvedEngineDefaults> {
  void _serviceType;
  const { row: globalRow, errorCode } = await loadEngineGlobalDefaultsRow(
    supabase,
    "global",
  );

  if (errorCode || !globalRow) {
    return resolveEffectiveEngineDefaults({});
  }

  return resolveEffectiveEngineDefaults({ globalRow });
}

export async function upsertEngineGlobalDefaults(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: UpsertEngineGlobalDefaultsInput,
): Promise<{ ok: true; data: EngineGlobalDefaults } | { ok: false; error: string }> {
  if (!canManageEngineDefaults(actor)) {
    return { ok: false, error: "You do not have permission to manage engine defaults." };
  }

  const rl = await enforceRateLimit({
    key: `engine:defaults:upsert:${actor!.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_upsert_engine_global_defaults", {
    p_scope: input.scope,
    p_base_currency: input.baseCurrency.trim().toUpperCase(),
    p_default_timezone: input.defaultTimezone.trim(),
    p_default_cancellation_policy_id: input.defaultCancellationPolicyId ?? null,
    p_default_hold_minutes: Math.trunc(input.defaultHoldMinutes),
    p_default_cutoff_hours: Math.trunc(input.defaultCutoffHours),
    p_default_tax_rate_bps: Math.trunc(input.defaultTaxRateBps),
    p_tax_inclusive: input.taxInclusive,
    p_default_confirmation_mode: input.defaultConfirmationMode,
    p_pricing_defaults: (input.pricingDefaults ?? {}) as Json,
    p_availability_defaults: (input.availabilityDefaults ?? {}) as Json,
    p_booking_defaults: (input.bookingDefaults ?? {}) as Json,
    p_default_tour_pricing_levels: Math.trunc(input.defaultTourPricingLevels ?? 45),
    p_default_is_refundable: input.defaultIsRefundable ?? true,
  });

  if (error || !data) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to save engine defaults.") };
  }

  return { ok: true, data: mapDefaultsRow(data) };
}
