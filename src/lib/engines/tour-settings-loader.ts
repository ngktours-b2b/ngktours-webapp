import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type {
  CancellationPolicyWindow,
  EngineSettingsAuditEntry,
  GlobalAvailabilityDefaultsPayload,
  ResolvedEngineDefaults,
  ServiceAvailabilityConfig,
  ServicePricingConfig,
  TourPricingLevel,
  TourPricingOverrideSettings,
  TourPricingRule,
} from "@/types/booking-engine";
import { loadServiceAvailabilityConfig } from "@/lib/engines/availability/service";
import { loadEffectiveEngineDefaults } from "@/lib/engines/defaults";
import {
  loadCancellationPolicyWindows,
  loadServicePricingConfig,
  loadTourPricingLevels,
  loadTourPricingRules,
} from "@/lib/engines/pricing/service";
import type { CurrencyOption } from "@/lib/engines/settings-loader";
import { parseGlobalAvailabilityDefaults } from "@/lib/engines/settings-validation";
import { resolveAdultIndexedMatrixForEditor } from "@/lib/engines/pricing/adult-indexed-matrix";
import {
  hasStructuredAvailabilityPayload,
  parseTourPricingOverrideSettings,
} from "@/lib/engines/tour-settings-validation";

export interface TourSummaryInfo {
  id: string;
  title: string;
  slug: string;
  status: string;
}

export interface TourPricingAvailabilityState {
  tour: TourSummaryInfo | null;
  migrationPending: boolean;
  /** Tour Manager global Tour Card Reference Pax Tier (display-only; default 20). */
  globalTourCardReferencePaxTier: number;
  globalDefaults: ResolvedEngineDefaults;
  globalCancellationWindows: CancellationPolicyWindow[];
  pricingConfig: ServicePricingConfig | null;
  primaryRule: TourPricingRule | null;
  pricingLevels: TourPricingLevel[];
  overrideSettings: TourPricingOverrideSettings;
  tourCancellationWindows: CancellationPolicyWindow[];
  availabilityConfig: ServiceAvailabilityConfig | null;
  customAvailability: GlobalAvailabilityDefaultsPayload;
  currencies: CurrencyOption[];
  recentAuditLogs: EngineSettingsAuditEntry[];
}

export async function loadTourPricingAvailabilityState(
  supabase: SupabaseClient<Database>,
  tourId: string,
): Promise<TourPricingAvailabilityState> {
  const [
    tourRes,
    currenciesRes,
    globalDefaults,
    globalCancellationWindows,
    pricingConfig,
    rules,
    levels,
    availabilityConfig,
    tourManagerSettingsRes,
  ] = await Promise.all([
    supabase
      .from("tours")
      .select("id, title, slug, status")
      .eq("id", tourId)
      .maybeSingle(),
    supabase
      .from("cms_currencies")
      .select("code, name, symbol, is_base, is_enabled, sort_order")
      .eq("is_enabled", true)
      .order("is_base", { ascending: false })
      .order("sort_order", { ascending: true }),
    loadEffectiveEngineDefaults(supabase, "tour"),
    loadCancellationPolicyWindows(supabase, {
      ownerType: "global_default",
      defaultScope: "global",
    }),
    loadServicePricingConfig(supabase, "tour", tourId),
    loadTourPricingRules(supabase, tourId),
    loadTourPricingLevels(supabase, tourId),
    loadServiceAvailabilityConfig(supabase, "tour", tourId),
    supabase
      .from("cms_tour_manager_settings")
      .select("tour_card_reference_pax_tier")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  const currencies: CurrencyOption[] =
    !currenciesRes.error && currenciesRes.data && currenciesRes.data.length > 0
      ? currenciesRes.data.map((row) => ({
          code: row.code,
          name: row.name,
          symbol: row.symbol,
          isBase: row.is_base,
        }))
      : [{ code: "USD", name: "US Dollar", symbol: "$", isBase: true }];

  const tour: TourSummaryInfo | null =
    !tourRes.error && tourRes.data
      ? {
          id: tourRes.data.id,
          title: tourRes.data.title,
          slug: tourRes.data.slug,
          status: tourRes.data.status,
        }
      : null;

  // Check if engine tables are missing
  const probe = await supabase
    .from("engine_global_defaults")
    .select("id")
    .limit(1);
  const migrationPending =
    Boolean(probe.error) &&
    (probe.error?.code === "42P01" ||
      probe.error?.code === "PGRST205" ||
      probe.error?.code === "42703");

  // Exactly one active adult_indexed matrix per tour (DB unique index).
  // Prefer that active matrix; if only inactive history exists, load it for reuse on save.
  const matrixResolution = resolveAdultIndexedMatrixForEditor(rules);
  const primaryRule =
    matrixResolution.status === "active" ||
    matrixResolution.status === "inactive"
      ? matrixResolution.rule
      : matrixResolution.status === "duplicate_active"
        ? matrixResolution.rules[0] ?? null
        : null;

  const tourCancellationWindows = pricingConfig
    ? await loadCancellationPolicyWindows(supabase, {
        ownerType: "service_override",
        pricingConfigId: pricingConfig.id,
      })
    : [];

  const overrideSettings = parseTourPricingOverrideSettings(
    pricingConfig?.overrideSettings,
  );

  const customAvailability =
    availabilityConfig &&
    !availabilityConfig.useGlobalDefaults &&
    hasStructuredAvailabilityPayload(availabilityConfig.customSettings)
      ? parseGlobalAvailabilityDefaults(availabilityConfig.customSettings)
      : globalDefaults.availabilityDefaults;

  // Load recent audit logs for this tour's pricing/availability changes
  const resourceIds = [
    pricingConfig?.id,
    primaryRule?.id,
    availabilityConfig?.id,
  ].filter((id): id is string => Boolean(id));

  let recentAuditLogs: EngineSettingsAuditEntry[] = [];
  if (resourceIds.length > 0) {
    const auditRes = await supabase
      .from("audit_logs")
      .select(
        "id, created_at, actor_user_id, actor_email, action, resource_type, resource_id, metadata",
      )
      .in("resource_id", resourceIds)
      .order("created_at", { ascending: false })
      .limit(15);

    recentAuditLogs = (auditRes.data ?? []).map((row) => {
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
  }

  const rawCardTier = tourManagerSettingsRes.data?.tour_card_reference_pax_tier;
  const globalTourCardReferencePaxTier =
    typeof rawCardTier === "number" &&
    Number.isInteger(rawCardTier) &&
    rawCardTier >= 1 &&
    rawCardTier <= 500
      ? rawCardTier
      : 20;

  return {
    tour,
    migrationPending,
    globalTourCardReferencePaxTier,
    globalDefaults,
    globalCancellationWindows,
    pricingConfig,
    primaryRule,
    pricingLevels: primaryRule
      ? levels.filter((l) => l.pricingRuleId === primaryRule.id)
      : [],
    overrideSettings,
    tourCancellationWindows,
    availabilityConfig,
    customAvailability,
    currencies,
    recentAuditLogs,
  };
}
