import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { canManageCmsDestinations } from "@/lib/cms/destinations-permissions";
import { isTourPublicationStatus } from "@/lib/cms/tours-content-validation";
import {
  computeToursManagerDashboard,
  type RawAvailabilityConfigRow,
  type RawPricingConfigRow,
  type RawPricingLevelRow,
  type RawPricingRuleRow,
  type RawTourDashboardRow,
  type RawVariantMemberRow,
  type ToursManagerDashboardData,
} from "@/lib/cms/tours-manager-dashboard";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import {
  canManageEngineDefaults,
  canManageServicePricing,
  canViewBulkPriceEditor,
  canViewPricingEngine,
} from "@/lib/engines/permissions";
import { loadPricingAvailabilitySettings } from "@/lib/engines/settings-loader";
import type { Database } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";

function isMissingRelationError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42703" ||
    Boolean(error.message && /does not exist/i.test(error.message))
  );
}

/**
 * Loads live operational data for the Tours Manager Dashboard using the
 * verified caller's SSR Supabase session (RLS enforced; no service_role).
 */
export async function loadToursManagerDashboardData(
  supabase: SupabaseClient<Database>,
  staff: VerifiedStaffContext,
): Promise<ToursManagerDashboardData> {
  const permissions = {
    canManageTours: canManageCmsTourMasterData(staff),
    canManageTourPricing: canManageServicePricing(staff, "tour"),
    canViewBulkPriceEditor: canViewBulkPriceEditor(staff),
    canViewPricingEngine: canViewPricingEngine(staff),
    canManageDestinations: canManageCmsDestinations(staff),
    canManageEngineDefaults: canManageEngineDefaults(staff),
  };

  const canSeePricing =
    permissions.canManageTourPricing ||
    permissions.canViewPricingEngine ||
    permissions.canViewBulkPriceEditor;

  const [
    toursRes,
    variantMembersRes,
    destsRes,
    categoriesRes,
    pricingBundle,
  ] = await Promise.all([
    supabase
      .from("tours")
      .select(
        "id, title, slug, status, short_description, destination_id, category_id, tour_type_id, published_at, updated_at",
      )
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase
      .from("tour_variant_group_members")
      .select("group_id, tour_id, is_primary, sort_order")
      .limit(2000),
    supabase
      .from("cms_destinations")
      .select("id, name")
      .limit(500),
    supabase
      .from("cms_tour_categories")
      .select("id, name")
      .limit(500),
    canSeePricing
      ? Promise.all([
          loadPricingAvailabilitySettings(supabase),
          supabase
            .from("service_pricing_configs")
            .select(
              "id, tour_id, use_global_defaults, tour_pricing_level_count, override_settings",
            )
            .eq("service_type", "tour")
            .eq("is_active", true)
            .limit(1000),
          supabase
            .from("tour_pricing_rules")
            .select(
              "id, pricing_config_id, priority, pricing_model, adult_price_minor, child_price_minor, infant_price_minor, group_price_minor, metadata",
            )
            .eq("is_active", true)
            .order("priority", { ascending: true })
            .limit(2000),
          supabase
            .from("tour_pricing_levels")
            .select(
              "pricing_rule_id, pax_index, adult_price_minor, child_price_minor, infant_price_minor",
            )
            .limit(25000),
          supabase
            .from("service_availability_configs")
            .select("id, tour_id")
            .eq("service_type", "tour")
            .eq("is_active", true)
            .limit(1000),
        ])
      : Promise.resolve(null),
  ]);

  const migrationPending = isMissingRelationError(toursRes.error);

  const pricingMigrationPending = pricingBundle
    ? pricingBundle[0].migrationPending ||
      isMissingRelationError(pricingBundle[1].error) ||
      isMissingRelationError(pricingBundle[2].error) ||
      isMissingRelationError(pricingBundle[3].error) ||
      isMissingRelationError(pricingBundle[4].error)
    : false;

  const unexpectedErrors = [
    toursRes.error,
    variantMembersRes.error,
    destsRes.error,
    categoriesRes.error,
    pricingBundle?.[1].error ?? null,
    pricingBundle?.[2].error ?? null,
    pricingBundle?.[3].error ?? null,
    pricingBundle?.[4].error ?? null,
  ].filter((err) => err && !isMissingRelationError(err));

  const loadError =
    unexpectedErrors.length > 0
      ? "Some tour operational data could not be loaded. Refresh the page or verify your permissions."
      : null;

  const tours: RawTourDashboardRow[] = (toursRes.data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: isTourPublicationStatus(row.status) ? row.status : "draft",
    shortDescription: row.short_description ?? "",
    destinationId: row.destination_id,
    categoryId: row.category_id,
    tourTypeId: row.tour_type_id,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  }));

  const variantMembers: RawVariantMemberRow[] = (
    variantMembersRes.data ?? []
  ).map((m) => ({
    groupId: m.group_id,
    tourId: m.tour_id,
    isPrimary: m.is_primary,
    sortOrder: m.sort_order,
  }));

  const destinationNameById = new Map(
    (destsRes.data ?? []).map((d) => [d.id, d.name]),
  );
  const categoryNameById = new Map(
    (categoriesRes.data ?? []).map((c) => [c.id, c.name]),
  );

  const includePricing = canSeePricing && !pricingMigrationPending && pricingBundle !== null;

  const pricingConfigs: RawPricingConfigRow[] = includePricing
    ? (pricingBundle[1].data ?? [])
        .filter((c): c is typeof c & { tour_id: string } => c.tour_id !== null)
        .map((c) => ({
          id: c.id,
          tourId: c.tour_id,
          useGlobalDefaults: c.use_global_defaults,
          tourPricingLevelCount: c.tour_pricing_level_count,
          overrideSettings:
            c.override_settings &&
            typeof c.override_settings === "object" &&
            !Array.isArray(c.override_settings)
              ? (c.override_settings as Record<string, unknown>)
              : null,
        }))
    : [];

  const pricingRules: RawPricingRuleRow[] = includePricing
    ? (pricingBundle[2].data ?? []).map((r) => ({
        id: r.id,
        pricingConfigId: r.pricing_config_id,
        priority: r.priority,
        pricingModel: r.pricing_model,
        adultPriceMinor: r.adult_price_minor,
        childPriceMinor: r.child_price_minor,
        infantPriceMinor: r.infant_price_minor,
        groupPriceMinor: r.group_price_minor,
        metadata:
          r.metadata &&
          typeof r.metadata === "object" &&
          !Array.isArray(r.metadata)
            ? (r.metadata as Record<string, unknown>)
            : null,
      }))
    : [];

  const pricingLevels: RawPricingLevelRow[] = includePricing
    ? (pricingBundle[3].data ?? []).map((l) => ({
        pricingRuleId: l.pricing_rule_id,
        paxIndex: l.pax_index,
        adultPriceMinor: l.adult_price_minor,
        childPriceMinor: l.child_price_minor,
        infantPriceMinor: l.infant_price_minor,
      }))
    : [];

  const availabilityConfigs: RawAvailabilityConfigRow[] = includePricing
    ? (pricingBundle[4].data ?? [])
        .filter((a): a is typeof a & { tour_id: string } => a.tour_id !== null)
        .map((a) => ({
          id: a.id,
          tourId: a.tour_id,
        }))
    : [];

  const defaultTourPricingLevels = pricingBundle
    ? pricingBundle[0].globalDefaults.defaultTourPricingLevels
    : 45;

  const computed = computeToursManagerDashboard({
    tours,
    variantMembers,
    destinationNameById,
    categoryNameById,
    defaultTourPricingLevels,
    includePricing,
    pricingConfigs,
    pricingRules,
    pricingLevels,
    availabilityConfigs,
  });

  return {
    migrationPending,
    pricingMigrationPending,
    loadError,
    permissions,
    ...computed,
  };
}
