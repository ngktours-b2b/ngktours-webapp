import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type {
  CancellationPolicyWindow,
  EngineGlobalDefaults,
  EngineSettingsAuditEntry,
  GlobalAvailabilityDefaultsPayload,
  GlobalPricingDefaultsPayload,
} from "@/types/booking-engine";
import { loadEngineGlobalDefaultsRow } from "@/lib/engines/defaults";
import {
  DEFAULT_GLOBAL_AVAILABILITY_DEFAULTS,
  DEFAULT_GLOBAL_PRICING_DEFAULTS,
  parseGlobalAvailabilityDefaults,
  parseGlobalPricingDefaults,
} from "@/lib/engines/settings-validation";

export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  isBase: boolean;
}

export interface PricingAvailabilitySettingsState {
  migrationPending: boolean;
  globalDefaults: EngineGlobalDefaults;
  pricingDefaults: GlobalPricingDefaultsPayload;
  availabilityDefaults: GlobalAvailabilityDefaultsPayload;
  cancellationWindows: CancellationPolicyWindow[];
  currencies: CurrencyOption[];
  recentAuditLogs: EngineSettingsAuditEntry[];
}

function fallbackGlobalDefaults(): EngineGlobalDefaults {
  const now = new Date().toISOString();
  return {
    id: "",
    scope: "global",
    baseCurrency: "USD",
    defaultTimezone: "UTC",
    defaultCancellationPolicyId: null,
    defaultHoldMinutes: 15,
    defaultCutoffHours: 24,
    defaultTaxRateBps: 0,
    taxInclusive: true,
    defaultConfirmationMode: "instant",
    defaultTourPricingLevels: 45,
    defaultIsRefundable: true,
    pricingDefaults: {},
    availabilityDefaults: {},
    bookingDefaults: {},
    createdAt: now,
    updatedAt: now,
  };
}

function isMissingTableOrColumnError(code: string | undefined): boolean {
  return code === "42P01" || code === "PGRST205" || code === "42703";
}

export async function loadPricingAvailabilitySettings(
  supabase: SupabaseClient<Database>
): Promise<PricingAvailabilitySettingsState> {
  // 1. Load currencies from cms_currencies (fallback to USD if table not yet seeded)
  const currenciesResult = await supabase
    .from("cms_currencies")
    .select("code, name, symbol, is_base, is_enabled, sort_order")
    .eq("is_enabled", true)
    .order("is_base", { ascending: false })
    .order("sort_order", { ascending: true });

  const currencies: CurrencyOption[] =
    !currenciesResult.error &&
    currenciesResult.data &&
    currenciesResult.data.length > 0
      ? currenciesResult.data.map((row) => ({
          code: row.code,
          name: row.name,
          symbol: row.symbol,
          isBase: row.is_base,
        }))
      : [{ code: "USD", name: "US Dollar", symbol: "$", isBase: true }];

  // 2. Load global defaults from engine_global_defaults
  const loadedDefaults = await loadEngineGlobalDefaultsRow(supabase, "global");
  const globalDefaults = loadedDefaults.row;
  let migrationPending =
    loadedDefaults.errorCode !== null &&
    isMissingTableOrColumnError(loadedDefaults.errorCode);

  if (migrationPending || !globalDefaults) {
    return {
      migrationPending: true,
      globalDefaults: fallbackGlobalDefaults(),
      pricingDefaults: DEFAULT_GLOBAL_PRICING_DEFAULTS,
      availabilityDefaults: DEFAULT_GLOBAL_AVAILABILITY_DEFAULTS,
      cancellationWindows: [],
      currencies,
      recentAuditLogs: [],
    };
  }

  // 3. Load global cancellation policy windows
  const windowsResult = await supabase
    .from("cancellation_policy_windows")
    .select("*")
    .eq("owner_type", "global_default")
    .eq("default_scope", "global")
    .order("hours_before_start", { ascending: true })
    .order("sort_order", { ascending: true });

  if (windowsResult.error && isMissingTableOrColumnError(windowsResult.error.code)) {
    migrationPending = true;
  }

  const cancellationWindows: CancellationPolicyWindow[] = (
    windowsResult.data ?? []
  ).map((row) => ({
    id: row.id,
    ownerType: row.owner_type as "global_default" | "service_override",
    defaultScope: row.default_scope as EngineGlobalDefaults["scope"] | null,
    pricingConfigId: row.pricing_config_id,
    hoursBeforeStart: row.hours_before_start,
    chargeType: row.charge_type as "percentage" | "fixed_amount",
    chargePercentageBps: row.charge_percentage_bps,
    chargeFixedMinor: row.charge_fixed_minor,
    currencyCode: row.currency_code,
    description: row.description,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  // 4. Load recent audit log entries for global settings changes
  const auditResult = await supabase
    .from("audit_logs")
    .select(
      "id, created_at, actor_user_id, actor_email, action, resource_type, resource_id, metadata"
    )
    .in("action", [
      "engine.defaults.upsert",
      "engine.cancellation_windows.replace",
    ])
    .order("created_at", { ascending: false })
    .limit(12);

  const recentAuditLogs: EngineSettingsAuditEntry[] = (
    auditResult.data ?? []
  ).map((row) => {
    const meta =
      row.metadata &&
      typeof row.metadata === "object" &&
      !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    return {
      id: row.id,
      createdAt: row.created_at,
      actorUserId: row.actor_user_id,
      actorEmail: row.actor_email,
      action: row.action,
      targetType: row.resource_type,
      targetId: row.resource_id,
      before: meta.before ?? null,
      after: meta.after ?? null,
    };
  });

  return {
    migrationPending,
    globalDefaults,
    pricingDefaults: parseGlobalPricingDefaults(globalDefaults.pricingDefaults),
    availabilityDefaults: parseGlobalAvailabilityDefaults(
      globalDefaults.availabilityDefaults
    ),
    cancellationWindows,
    currencies,
    recentAuditLogs,
  };
}
