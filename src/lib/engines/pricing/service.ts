import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CancellationChargeType,
  CancellationPolicyWindow,
  CancellationWindowOwnerType,
  EngineDefaultScope,
  EngineServiceType,
  ServicePricingConfig,
  TourPriceQuoteRequest,
  TourPriceQuoteResult,
  TourPricingLevel,
  TourPricingModel,
  TourPricingRule,
  UpsertCancellationPolicyWindowInput,
  UpsertServicePricingConfigInput,
  UpsertTourPricingLevelInput,
  UpsertTourPricingRuleInput,
} from "@/types/booking-engine";
import type { Database, Json } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import { loadEffectiveEngineDefaults } from "@/lib/engines/defaults";
import {
  canManageEngineDefaults,
  canManageServicePricing,
} from "@/lib/engines/permissions";
import { calculateTourPriceQuote } from "@/lib/engines/pricing/tour-calculator";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { mapSafeAdminError } from "@/lib/validation/cms";

type PricingConfigRow = Database["public"]["Tables"]["service_pricing_configs"]["Row"];
type TourRuleRow = Database["public"]["Tables"]["tour_pricing_rules"]["Row"];
type TourLevelRow = Database["public"]["Tables"]["tour_pricing_levels"]["Row"];
type CancelWindowRow =
  Database["public"]["Tables"]["cancellation_policy_windows"]["Row"];

function asObject(value: Json | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapPricingConfigRow(row: PricingConfigRow): ServicePricingConfig {
  return {
    id: row.id,
    serviceType: row.service_type as EngineServiceType,
    serviceId: row.service_id,
    tourId: row.tour_id,
    currencyCode: row.currency_code,
    useGlobalDefaults: row.use_global_defaults,
    taxRateBps: row.tax_rate_bps,
    taxInclusive: row.tax_inclusive,
    cancellationPolicyId: row.cancellation_policy_id,
    tourPricingLevelCount: row.tour_pricing_level_count,
    isRefundable: row.is_refundable,
    useGlobalCancellationPolicy: row.use_global_cancellation_policy,
    isActive: row.is_active,
    version: row.version,
    overrideSettings: asObject(row.override_settings),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTourRuleRow(row: TourRuleRow): TourPricingRule {
  return {
    id: row.id,
    pricingConfigId: row.pricing_config_id,
    tourId: row.tour_id,
    ruleName: row.rule_name,
    pricingModel: row.pricing_model as TourPricingModel,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    daysOfWeek: row.days_of_week,
    minPax: row.min_pax,
    maxPax: row.max_pax,
    adultPriceMinor: row.adult_price_minor,
    childPriceMinor: row.child_price_minor,
    infantPriceMinor: row.infant_price_minor,
    groupPriceMinor: row.group_price_minor,
    netAdultCostMinor: row.net_adult_cost_minor,
    netChildCostMinor: row.net_child_cost_minor,
    priority: row.priority,
    isActive: row.is_active,
    metadata: asObject(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTourLevelRow(row: TourLevelRow): TourPricingLevel {
  return {
    id: row.id,
    pricingRuleId: row.pricing_rule_id,
    tourId: row.tour_id,
    paxIndex: row.pax_index,
    adultPriceMinor: row.adult_price_minor,
    childPriceMinor: row.child_price_minor,
    infantPriceMinor: row.infant_price_minor,
    netAdultCostMinor: row.net_adult_cost_minor,
    netChildCostMinor: row.net_child_cost_minor,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCancelWindowRow(row: CancelWindowRow): CancellationPolicyWindow {
  return {
    id: row.id,
    ownerType: row.owner_type as CancellationWindowOwnerType,
    defaultScope: (row.default_scope as EngineDefaultScope | null) ?? null,
    pricingConfigId: row.pricing_config_id,
    hoursBeforeStart: row.hours_before_start,
    chargeType: row.charge_type as CancellationChargeType,
    chargePercentageBps: row.charge_percentage_bps,
    chargeFixedMinor: row.charge_fixed_minor,
    currencyCode: row.currency_code,
    description: row.description,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function loadServicePricingConfig(
  supabase: SupabaseClient<Database>,
  serviceType: EngineServiceType,
  serviceId: string,
): Promise<ServicePricingConfig | null> {
  const { data, error } = await supabase
    .from("service_pricing_configs")
    .select("*")
    .eq("service_type", serviceType)
    .eq("service_id", serviceId)
    .maybeSingle();

  if (error || !data) return null;
  return mapPricingConfigRow(data);
}

export async function loadTourPricingRules(
  supabase: SupabaseClient<Database>,
  tourId: string,
): Promise<TourPricingRule[]> {
  const { data, error } = await supabase
    .from("tour_pricing_rules")
    .select("*")
    .eq("tour_id", tourId)
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true });

  if (error || !data) return [];
  return data.map(mapTourRuleRow);
}

export async function loadTourPricingLevels(
  supabase: SupabaseClient<Database>,
  tourId: string,
): Promise<TourPricingLevel[]> {
  const { data, error } = await supabase
    .from("tour_pricing_levels")
    .select("*")
    .eq("tour_id", tourId)
    .order("pax_index", { ascending: true });

  if (error || !data) return [];
  return data.map(mapTourLevelRow);
}

export async function loadCancellationPolicyWindows(
  supabase: SupabaseClient<Database>,
  options:
    | { ownerType: "global_default"; defaultScope: EngineDefaultScope }
    | { ownerType: "service_override"; pricingConfigId: string },
): Promise<CancellationPolicyWindow[]> {
  let query = supabase
    .from("cancellation_policy_windows")
    .select("*")
    .eq("owner_type", options.ownerType);

  if (options.ownerType === "global_default") {
    query = query.eq("default_scope", options.defaultScope);
  } else {
    query = query.eq("pricing_config_id", options.pricingConfigId);
  }

  const { data, error } = await query
    .order("hours_before_start", { ascending: true })
    .order("sort_order", { ascending: true });

  if (error || !data) return [];
  return data.map(mapCancelWindowRow);
}

/**
 * Shared Tour Pricing Engine quote boundary.
 * Uses caller-session RLS + effective defaults + individually entered Adult/Child levels.
 */
export async function quoteTourPricing(
  supabase: SupabaseClient<Database>,
  request: TourPriceQuoteRequest,
): Promise<TourPriceQuoteResult> {
  const [config, rules, levels, effectiveDefaults] = await Promise.all([
    loadServicePricingConfig(supabase, "tour", request.tourId),
    loadTourPricingRules(supabase, request.tourId),
    loadTourPricingLevels(supabase, request.tourId),
    loadEffectiveEngineDefaults(supabase, "tour"),
  ]);

  if (!config) {
    return {
      ok: false,
      code: "pricing_inactive",
      message: "No pricing configuration exists for this tour.",
    };
  }

  return calculateTourPriceQuote({
    request,
    config,
    rules,
    levels,
    effectiveDefaults,
  });
}

export async function upsertServicePricingConfig(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: UpsertServicePricingConfigInput,
): Promise<{ ok: true; data: ServicePricingConfig } | { ok: false; error: string }> {
  if (!canManageServicePricing(actor, input.serviceType)) {
    return { ok: false, error: "You do not have permission to manage pricing for this service." };
  }

  if (input.serviceType === "tour" && typeof input.isRefundable !== "boolean") {
    return {
      ok: false,
      error: "Refundable or non-refundable selection is mandatory for tours.",
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:pricing:config:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_upsert_service_pricing_config", {
    p_service_type: input.serviceType,
    p_service_id: input.serviceId,
    p_currency_code: input.currencyCode?.trim().toUpperCase() ?? null,
    p_use_global_defaults: input.useGlobalDefaults ?? true,
    p_tax_rate_bps: input.taxRateBps ?? null,
    p_tax_inclusive: input.taxInclusive ?? null,
    p_cancellation_policy_id: input.cancellationPolicyId ?? null,
    p_is_active: input.isActive ?? true,
    p_override_settings: (input.overrideSettings ?? {}) as Json,
    p_tour_pricing_level_count: input.tourPricingLevelCount ?? null,
    p_is_refundable: input.isRefundable ?? null,
    p_use_global_cancellation_policy: input.useGlobalCancellationPolicy ?? true,
  });

  if (error || !data) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to save pricing configuration.") };
  }

  return { ok: true, data: mapPricingConfigRow(data) };
}

export async function upsertTourPricingRule(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: UpsertTourPricingRuleInput,
): Promise<{ ok: true; data: TourPricingRule } | { ok: false; error: string }> {
  if (!canManageServicePricing(actor, "tour")) {
    return { ok: false, error: "You do not have permission to manage tour pricing rules." };
  }

  const rl = await enforceRateLimit({
    key: `engine:pricing:tour_rule:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_upsert_tour_pricing_rule", {
    p_pricing_config_id: input.pricingConfigId,
    p_tour_id: input.tourId,
    p_rule_name: input.ruleName.trim(),
    p_pricing_model: input.pricingModel,
    p_adult_price_minor: Math.trunc(input.adultPriceMinor),
    p_child_price_minor: Math.trunc(input.childPriceMinor ?? 0),
    p_infant_price_minor: Math.trunc(input.infantPriceMinor ?? 0),
    p_group_price_minor:
      input.groupPriceMinor !== undefined && input.groupPriceMinor !== null
        ? Math.trunc(input.groupPriceMinor)
        : null,
    p_net_adult_cost_minor:
      input.netAdultCostMinor !== undefined && input.netAdultCostMinor !== null
        ? Math.trunc(input.netAdultCostMinor)
        : null,
    p_net_child_cost_minor:
      input.netChildCostMinor !== undefined && input.netChildCostMinor !== null
        ? Math.trunc(input.netChildCostMinor)
        : null,
    p_valid_from: input.validFrom ?? null,
    p_valid_to: input.validTo ?? null,
    p_days_of_week: input.daysOfWeek ?? null,
    p_min_pax: Math.trunc(input.minPax ?? 1),
    p_max_pax:
      input.maxPax !== undefined && input.maxPax !== null
        ? Math.trunc(input.maxPax)
        : null,
    p_priority: Math.trunc(input.priority ?? 100),
    p_is_active: input.isActive ?? true,
    p_metadata: (input.metadata ?? {}) as Json,
    p_rule_id: input.id ?? null,
  });

  if (error || !data) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to save tour pricing rule.") };
  }

  return { ok: true, data: mapTourRuleRow(data) };
}

export async function upsertTourPricingLevels(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: {
    pricingRuleId: string;
    tourId: string;
    levels: UpsertTourPricingLevelInput[];
  },
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (!canManageServicePricing(actor, "tour")) {
    return { ok: false, error: "You do not have permission to manage tour pricing levels." };
  }

  const rl = await enforceRateLimit({
    key: `engine:pricing:tour_levels:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_upsert_tour_pricing_levels", {
    p_pricing_rule_id: input.pricingRuleId,
    p_tour_id: input.tourId,
    p_levels: input.levels as unknown as Json,
  });

  if (error) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to save tour pricing levels.") };
  }

  return { ok: true, count: Number(data ?? 0) };
}

export async function replaceCancellationPolicyWindows(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input:
    | {
        ownerType: "global_default";
        defaultScope: EngineDefaultScope;
        windows: UpsertCancellationPolicyWindowInput[];
      }
    | {
        ownerType: "service_override";
        serviceType: EngineServiceType;
        pricingConfigId: string;
        windows: UpsertCancellationPolicyWindowInput[];
      },
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const authorized =
    input.ownerType === "global_default"
      ? canManageEngineDefaults(actor)
      : canManageServicePricing(actor, input.serviceType);

  if (!authorized) {
    return {
      ok: false,
      error: "You do not have permission to manage cancellation policy windows.",
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:pricing:cancel_windows:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_replace_cancellation_policy_windows",
    {
      p_owner_type: input.ownerType,
      p_default_scope:
        input.ownerType === "global_default" ? input.defaultScope : null,
      p_pricing_config_id:
        input.ownerType === "service_override" ? input.pricingConfigId : null,
      p_windows: input.windows as unknown as Json,
    },
  );

  if (error) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to save cancellation policy windows."),
    };
  }

  return { ok: true, count: Number(data ?? 0) };
}

export async function deleteTourPricingRule(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  ruleId: string,
): Promise<{ ok: true; deleted: boolean } | { ok: false; error: string }> {
  if (!canManageServicePricing(actor, "tour")) {
    return { ok: false, error: "You do not have permission to delete tour pricing rules." };
  }

  const rl = await enforceRateLimit({
    key: `engine:pricing:tour_rule_del:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_delete_tour_pricing_rule", {
    p_rule_id: ruleId,
  });

  if (error) {
    return { ok: false, error: mapSafeAdminError(error, "Unable to delete tour pricing rule.") };
  }

  return { ok: true, deleted: Boolean(data) };
}
