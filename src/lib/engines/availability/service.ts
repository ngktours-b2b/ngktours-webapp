import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AvailabilityCheckRequest,
  AvailabilityCheckResult,
  AvailabilityMode,
  AvailabilityRuleType,
  EngineServiceType,
  ServiceAvailabilityConfig,
  ServiceAvailabilityRule,
  UpsertServiceAvailabilityConfigInput,
  UpsertServiceAvailabilityRuleInput,
} from "@/types/booking-engine";
import type { Database, Json } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import { evaluateServiceAvailability } from "@/lib/engines/availability/evaluator";
import { loadEffectiveEngineDefaults } from "@/lib/engines/defaults";
import { canManageServiceAvailability } from "@/lib/engines/permissions";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { mapSafeAdminError } from "@/lib/validation/cms";

type AvailConfigRow =
  Database["public"]["Tables"]["service_availability_configs"]["Row"];
type AvailRuleRow =
  Database["public"]["Tables"]["service_availability_rules"]["Row"];

function asObject(value: Json | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapAvailConfigRow(row: AvailConfigRow): ServiceAvailabilityConfig {
  return {
    id: row.id,
    serviceType: row.service_type as EngineServiceType,
    serviceId: row.service_id,
    tourId: row.tour_id,
    availabilityMode: row.availability_mode as AvailabilityMode,
    useGlobalDefaults: row.use_global_defaults,
    timezone: row.timezone,
    cutoffHours: row.cutoff_hours,
    minAdvanceDays: row.min_advance_days,
    maxAdvanceDays: row.max_advance_days,
    defaultCapacity: row.default_capacity,
    operatingDays: row.operating_days,
    isActive: row.is_active,
    customSettings: asObject(row.custom_settings),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAvailRuleRow(row: AvailRuleRow): ServiceAvailabilityRule {
  return {
    id: row.id,
    availabilityConfigId: row.availability_config_id,
    ruleType: row.rule_type as AvailabilityRuleType,
    startDate: row.start_date,
    endDate: row.end_date,
    daysOfWeek: row.days_of_week,
    capacityOverride: row.capacity_override,
    cutoffHoursOverride: row.cutoff_hours_override,
    priority: row.priority,
    reason: row.reason,
    isActive: row.is_active,
    metadata: asObject(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function loadServiceAvailabilityConfig(
  supabase: SupabaseClient<Database>,
  serviceType: EngineServiceType,
  serviceId: string,
): Promise<ServiceAvailabilityConfig | null> {
  const { data, error } = await supabase
    .from("service_availability_configs")
    .select("*")
    .eq("service_type", serviceType)
    .eq("service_id", serviceId)
    .maybeSingle();

  if (error || !data) return null;
  return mapAvailConfigRow(data);
}

export async function loadServiceAvailabilityRules(
  supabase: SupabaseClient<Database>,
  availabilityConfigId: string,
): Promise<ServiceAvailabilityRule[]> {
  const { data, error } = await supabase
    .from("service_availability_rules")
    .select("*")
    .eq("availability_config_id", availabilityConfigId)
    .order("priority", { ascending: true })
    .order("start_date", { ascending: true });

  if (error || !data) return [];
  return data.map(mapAvailRuleRow);
}

/**
 * Shared Availability Engine evaluation boundary.
 */
export async function checkServiceAvailability(
  supabase: SupabaseClient<Database>,
  request: AvailabilityCheckRequest,
): Promise<AvailabilityCheckResult> {
  const [config, effectiveDefaults] = await Promise.all([
    loadServiceAvailabilityConfig(supabase, request.serviceType, request.serviceId),
    loadEffectiveEngineDefaults(supabase, request.serviceType),
  ]);

  if (!config) {
    // Default: services without a custom row automatically inherit global availability
    const inheritedConfig: ServiceAvailabilityConfig = {
      id: "",
      serviceType: request.serviceType,
      serviceId: request.serviceId,
      tourId: request.serviceType === "tour" ? request.serviceId : null,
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
    return evaluateServiceAvailability({
      request,
      config: inheritedConfig,
      rules: [],
      effectiveDefaults,
    });
  }

  const rules = await loadServiceAvailabilityRules(supabase, config.id);

  return evaluateServiceAvailability({
    request,
    config,
    rules,
    effectiveDefaults,
  });
}

export async function upsertServiceAvailabilityConfig(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  input: UpsertServiceAvailabilityConfigInput,
): Promise<{ ok: true; data: ServiceAvailabilityConfig } | { ok: false; error: string }> {
  if (!canManageServiceAvailability(actor, input.serviceType)) {
    return {
      ok: false,
      error: "You do not have permission to manage availability for this service.",
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:avail:config:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_upsert_service_availability_config",
    {
      p_service_type: input.serviceType,
      p_service_id: input.serviceId,
      p_availability_mode: input.availabilityMode,
      p_use_global_defaults: input.useGlobalDefaults ?? true,
      p_timezone: input.timezone?.trim() ?? null,
      p_cutoff_hours: input.cutoffHours ?? null,
      p_min_advance_days: Math.trunc(input.minAdvanceDays ?? 0),
      p_max_advance_days: Math.trunc(input.maxAdvanceDays ?? 365),
      p_default_capacity: input.defaultCapacity ?? null,
      p_operating_days: input.operatingDays ?? [1, 2, 3, 4, 5, 6, 7],
      p_is_active: input.isActive ?? true,
      p_custom_settings: (input.customSettings ?? {}) as Json,
    },
  );

  if (error || !data) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to save availability configuration."),
    };
  }

  return { ok: true, data: mapAvailConfigRow(data) };
}

export async function upsertServiceAvailabilityRule(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  serviceType: EngineServiceType,
  input: UpsertServiceAvailabilityRuleInput,
): Promise<{ ok: true; data: ServiceAvailabilityRule } | { ok: false; error: string }> {
  if (!canManageServiceAvailability(actor, serviceType)) {
    return {
      ok: false,
      error: "You do not have permission to manage availability rules for this service.",
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:avail:rule:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_upsert_service_availability_rule",
    {
      p_availability_config_id: input.availabilityConfigId,
      p_rule_type: input.ruleType,
      p_start_date: input.startDate,
      p_end_date: input.endDate,
      p_days_of_week: input.daysOfWeek ?? null,
      p_capacity_override: input.capacityOverride ?? null,
      p_cutoff_hours_override: input.cutoffHoursOverride ?? null,
      p_priority: Math.trunc(input.priority ?? 100),
      p_reason: input.reason?.trim() ?? "",
      p_is_active: input.isActive ?? true,
      p_metadata: (input.metadata ?? {}) as Json,
      p_rule_id: input.id ?? null,
    },
  );

  if (error || !data) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to save availability rule."),
    };
  }

  return { ok: true, data: mapAvailRuleRow(data) };
}

export async function deleteServiceAvailabilityRule(
  supabase: SupabaseClient<Database>,
  actor: VerifiedStaffContext | null | undefined,
  serviceType: EngineServiceType,
  ruleId: string,
): Promise<{ ok: true; deleted: boolean } | { ok: false; error: string }> {
  if (!canManageServiceAvailability(actor, serviceType)) {
    return {
      ok: false,
      error: "You do not have permission to delete availability rules for this service.",
    };
  }

  const rl = await enforceRateLimit({
    key: `engine:avail:rule_del:${actor!.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_delete_service_availability_rule",
    { p_rule_id: ruleId },
  );

  if (error) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to delete availability rule."),
    };
  }

  return { ok: true, deleted: Boolean(data) };
}
