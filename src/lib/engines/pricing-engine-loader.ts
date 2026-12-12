import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  canManageEngineDefaults,
  canManageServicePricing,
  canViewBulkPriceEditor,
} from "@/lib/engines/permissions";
import {
  classifyTourAvailabilityMode,
  classifyTourPricingMode,
  summarizeTourPricingRows,
  type PricingEngineOverviewData,
  type PricingEngineTourRow,
} from "@/lib/engines/pricing-engine-overview";
import { loadPricingAvailabilitySettings } from "@/lib/engines/settings-loader";

function isMissingRelationError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42703" ||
    Boolean(error.message && error.message.includes("does not exist"))
  );
}

/**
 * Loads the Pricing Engine management overview using the verified caller's SSR
 * Supabase session (RLS enforced; no service_role). Reuses the existing
 * Phase 1–6 global defaults loader and engine tables directly.
 */
export async function loadPricingEngineOverview(
  supabase: SupabaseClient<Database>,
  staff: VerifiedStaffContext,
): Promise<PricingEngineOverviewData> {
  const permissions = {
    canManageGlobalDefaults: canManageEngineDefaults(staff),
    canManageTourPricing: canManageServicePricing(staff, "tour"),
    canViewBulkPriceEditor: canViewBulkPriceEditor(staff),
  };

  const [
    settingsState,
    toursRes,
    destsRes,
    pricingConfigsRes,
    pricingRulesRes,
    availConfigsRes,
  ] = await Promise.all([
    loadPricingAvailabilitySettings(supabase),
    supabase
      .from("tours")
      .select("id, title, slug, status, destination_id, updated_at")
      .order("title", { ascending: true })
      .limit(500),
    supabase
      .from("cms_destinations")
      .select("id, name")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(500),
    supabase
      .from("service_pricing_configs")
      .select(
        "id, tour_id, currency_code, use_global_defaults, tour_pricing_level_count, is_refundable, version, updated_at, is_active",
      )
      .eq("service_type", "tour")
      .eq("is_active", true)
      .limit(500),
    supabase
      .from("tour_pricing_rules")
      .select("id, pricing_config_id, is_active")
      .eq("is_active", true)
      .limit(2000),
    supabase
      .from("service_availability_configs")
      .select("id, tour_id, use_global_defaults, is_active")
      .eq("service_type", "tour")
      .eq("is_active", true)
      .limit(500),
  ]);

  const migrationPending =
    settingsState.migrationPending ||
    isMissingRelationError(pricingConfigsRes.error) ||
    isMissingRelationError(pricingRulesRes.error) ||
    isMissingRelationError(availConfigsRes.error);

  const unexpectedErrors = [
    toursRes.error,
    destsRes.error,
    pricingConfigsRes.error,
    pricingRulesRes.error,
    availConfigsRes.error,
  ].filter((err) => err && !isMissingRelationError(err));

  const loadError =
    unexpectedErrors.length > 0
      ? "Some pricing configuration data could not be loaded. Refresh the page or verify your permissions."
      : null;

  const destinations = (destsRes.data ?? []).map((d) => ({
    id: d.id,
    name: d.name,
  }));
  const destNameById = new Map(destinations.map((d) => [d.id, d.name]));

  const activeRuleCountByConfigId = new Map<string, number>();
  for (const r of pricingRulesRes.data ?? []) {
    activeRuleCountByConfigId.set(
      r.pricing_config_id,
      (activeRuleCountByConfigId.get(r.pricing_config_id) ?? 0) + 1,
    );
  }

  const pricingConfigByTourId = new Map(
    (pricingConfigsRes.data ?? [])
      .filter((c) => c.tour_id !== null)
      .map((c) => [c.tour_id as string, c]),
  );

  const availConfigByTourId = new Map(
    (availConfigsRes.data ?? [])
      .filter((c) => c.tour_id !== null)
      .map((c) => [c.tour_id as string, c]),
  );

  const tours: PricingEngineTourRow[] = (toursRes.data ?? []).map((tour) => {
    const pCfg = pricingConfigByTourId.get(tour.id);
    const aCfg = availConfigByTourId.get(tour.id);

    return {
      tourId: tour.id,
      title: tour.title,
      slug: tour.slug,
      tourStatus: tour.status,
      destinationId: tour.destination_id,
      destinationName: tour.destination_id
        ? (destNameById.get(tour.destination_id) ?? "Unassigned")
        : "Unassigned",
      pricingMode: classifyTourPricingMode(
        pCfg ? { useGlobalDefaults: pCfg.use_global_defaults } : null,
      ),
      availabilityMode: classifyTourAvailabilityMode(
        aCfg ? { useGlobalDefaults: aCfg.use_global_defaults } : null,
      ),
      currencyCode: pCfg ? pCfg.currency_code : null,
      pricingLevelCount: pCfg ? pCfg.tour_pricing_level_count : null,
      isRefundable: pCfg ? pCfg.is_refundable : null,
      activeRuleCount: pCfg ? (activeRuleCountByConfigId.get(pCfg.id) ?? 0) : 0,
      configVersion: pCfg ? pCfg.version : null,
      updatedAt: pCfg ? pCfg.updated_at : tour.updated_at,
    };
  });

  const gd = settingsState.globalDefaults;

  return {
    migrationPending,
    loadError,
    globalSummary: {
      baseCurrency: gd.baseCurrency,
      defaultTimezone: gd.defaultTimezone,
      defaultTourPricingLevels: gd.defaultTourPricingLevels,
      defaultIsRefundable: gd.defaultIsRefundable,
      defaultTaxRateBps: gd.defaultTaxRateBps,
      taxInclusive: gd.taxInclusive,
      defaultCutoffHours: gd.defaultCutoffHours,
      defaultHoldMinutes: gd.defaultHoldMinutes,
      defaultConfirmationMode: gd.defaultConfirmationMode,
      cancellationWindowCount: settingsState.cancellationWindows.length,
      updatedAt: gd.updatedAt,
    },
    destinations,
    tours,
    tourSummary: summarizeTourPricingRows(tours),
    permissions,
  };
}
