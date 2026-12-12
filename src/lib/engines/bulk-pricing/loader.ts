import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { EngineServiceType } from "@/types/booking-engine";
import type {
  BulkEditableServiceRow,
  BulkPriceEditorInitialData,
  BulkPriceHistoryAction,
  BulkPriceHistoryRecord,
  BulkPriceSubmissionCodeItemRecord,
  BulkPriceSubmissionItemRecord,
  BulkPriceSubmissionRecord,
  BulkPriceSubmissionStatus,
} from "@/types/bulk-pricing";
import type { Database, Json } from "@/types/database.types";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  canEditBulkPriceDrafts,
  canManageServicePricing,
  canReviewBulkPriceSubmissions,
} from "@/lib/engines/permissions";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { loadEffectiveEngineDefaults } from "@/lib/engines/defaults";

function asObject(value: Json | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message && error.message.includes("does not exist"))
  );
}

/**
 * Loads all tours (including independent variant tours) with active pricing configs,
 * their primary pricing rule and Adult/Child levels, destinations, and all bulk price
 * submissions + items + review history.
 */
export async function loadBulkPriceEditorData(
  supabase: SupabaseClient<Database>,
  staff: VerifiedStaffContext,
): Promise<BulkPriceEditorInitialData> {
  const canEdit = canEditBulkPriceDrafts(staff);
  const canReview = canReviewBulkPriceSubmissions(staff);
  const canEditServiceCode =
    canManageCmsTourMasterData(staff) || canManageServicePricing(staff, "tour");

  const [
    defaults,
    toursRes,
    destsRes,
    configsRes,
    rulesRes,
    levelsRes,
    subsRes,
  ] = await Promise.all([
    loadEffectiveEngineDefaults(supabase, "tour"),
    supabase
      .from("tours")
      .select("id, title, slug, service_code, destination_id, updated_at")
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
      .select("id, service_type, service_id, tour_id, currency_code, use_global_defaults, tour_pricing_level_count, version, is_active")
      .eq("service_type", "tour")
      .eq("is_active", true)
      .limit(500),
    supabase
      .from("tour_pricing_rules")
      .select("id, pricing_config_id, tour_id, rule_name, priority, is_active")
      .eq("is_active", true)
      .order("priority", { ascending: true })
      .limit(1000),
    supabase
      .from("tour_pricing_levels")
      .select("pricing_rule_id, tour_id, pax_index, adult_price_minor, child_price_minor, updated_at")
      .order("pax_index", { ascending: true })
      .limit(25000),
    supabase
      .from("bulk_price_submissions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const destinations = (destsRes.data ?? []).map((d) => ({
    id: d.id,
    name: d.name,
  }));
  const destNameById = new Map(destinations.map((d) => [d.id, d.name]));

  // Map primary active pricing rule per config
  const primaryRuleByConfigId = new Map<
    string,
    { id: string; ruleName: string }
  >();
  for (const r of rulesRes.data ?? []) {
    if (!primaryRuleByConfigId.has(r.pricing_config_id)) {
      primaryRuleByConfigId.set(r.pricing_config_id, {
        id: r.id,
        ruleName: r.rule_name,
      });
    }
  }

  // Group levels by pricing_rule_id
  const levelsByRuleId = new Map<
    string,
    Array<{
      paxIndex: number;
      adultPriceMinor: number;
      childPriceMinor: number;
      updatedAt: string | null;
    }>
  >();
  for (const l of levelsRes.data ?? []) {
    const arr = levelsByRuleId.get(l.pricing_rule_id) ?? [];
    arr.push({
      paxIndex: l.pax_index,
      adultPriceMinor: l.adult_price_minor,
      childPriceMinor: l.child_price_minor,
      updatedAt: l.updated_at,
    });
    levelsByRuleId.set(l.pricing_rule_id, arr);
  }

  const configByTourId = new Map(
    (configsRes.data ?? [])
      .filter((c) => c.tour_id !== null)
      .map((c) => [c.tour_id as string, c]),
  );

  // Graceful fallback if service_code column is pending SQL patch apply
  let tourRows: Array<{
    id: string;
    title: string;
    slug: string;
    service_code: string | null;
    destination_id: string | null;
    updated_at: string | null;
  }> = (toursRes.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    slug: t.slug,
    service_code: t.service_code ?? null,
    destination_id: t.destination_id,
    updated_at: t.updated_at ?? null,
  }));

  if (
    toursRes.error &&
    (toursRes.error.code === "42703" ||
      toursRes.error.message.includes("service_code"))
  ) {
    const fallbackToursRes = await supabase
      .from("tours")
      .select("id, title, slug, destination_id, updated_at")
      .order("title", { ascending: true })
      .limit(500);
    tourRows = (fallbackToursRes.data ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      slug: t.slug,
      service_code: null,
      destination_id: t.destination_id,
      updated_at: t.updated_at ?? null,
    }));
  }

  const services: BulkEditableServiceRow[] = [];
  for (const tour of tourRows) {
    const config = configByTourId.get(tour.id);
    if (!config) continue;
    const rule = primaryRuleByConfigId.get(config.id);
    if (!rule) continue;

    services.push({
      serviceType: "tour",
      serviceId: tour.id,
      tourId: tour.id,
      title: tour.title,
      slug: tour.slug,
      serviceCode: tour.service_code,
      tourUpdatedAt: tour.updated_at,
      destinationId: tour.destination_id,
      destinationName: tour.destination_id
        ? destNameById.get(tour.destination_id) ?? "Unassigned"
        : "Unassigned",
      pricingConfigId: config.id,
      pricingConfigVersion: config.version,
      pricingRuleId: rule.id,
      pricingRuleName: rule.ruleName,
      currencyCode: config.currency_code ?? defaults.currencyCode,
      useGlobalDefaults: config.use_global_defaults,
      levelCount: config.tour_pricing_level_count ?? defaults.tourPricingLevels,
      levels: levelsByRuleId.get(rule.id) ?? [],
    });
  }

  if (isMissingRelationError(subsRes.error)) {
    return {
      migrationPending: true,
      canEdit,
      canReview,
      canEditServiceCode,
      services,
      destinations,
      submissions: [],
    };
  }

  const subRows = subsRes.data ?? [];
  const subIds = subRows.map((s) => s.id);

  let itemsBySubId = new Map<string, BulkPriceSubmissionItemRecord[]>();
  let codeItemsBySubId = new Map<string, BulkPriceSubmissionCodeItemRecord[]>();
  let historyBySubId = new Map<string, BulkPriceHistoryRecord[]>();

  if (subIds.length > 0) {
    const [itemsRes, codeItemsRes, historyRes] = await Promise.all([
      supabase
        .from("bulk_price_submission_items")
        .select("*")
        .in("submission_id", subIds)
        .order("service_title_snapshot", { ascending: true })
        .order("pax_index", { ascending: true }),
      supabase
        .from("bulk_price_submission_code_items")
        .select("*")
        .in("submission_id", subIds)
        .order("service_title_snapshot", { ascending: true }),
      supabase
        .from("bulk_price_submission_history")
        .select("*")
        .in("submission_id", subIds)
        .order("created_at", { ascending: false }),
    ]);

    codeItemsBySubId = new Map<string, BulkPriceSubmissionCodeItemRecord[]>();
    if (!codeItemsRes.error) {
      for (const row of codeItemsRes.data ?? []) {
        const list = codeItemsBySubId.get(row.submission_id) ?? [];
        list.push({
          id: row.id,
          submissionId: row.submission_id,
          serviceType: row.service_type as EngineServiceType,
          serviceId: row.service_id,
          tourId: row.tour_id,
          serviceTitleSnapshot: row.service_title_snapshot,
          originalServiceCode: row.original_service_code,
          proposedServiceCode: row.proposed_service_code,
          originalTourUpdatedAt: row.original_tour_updated_at,
        });
        codeItemsBySubId.set(row.submission_id, list);
      }
    }

    itemsBySubId = new Map<string, BulkPriceSubmissionItemRecord[]>();
    for (const row of itemsRes.data ?? []) {
      const list = itemsBySubId.get(row.submission_id) ?? [];
      list.push({
        id: row.id,
        submissionId: row.submission_id,
        serviceType: row.service_type as EngineServiceType,
        serviceId: row.service_id,
        tourId: row.tour_id,
        pricingConfigId: row.pricing_config_id,
        pricingRuleId: row.pricing_rule_id,
        serviceTitleSnapshot: row.service_title_snapshot,
        paxIndex: row.pax_index,
        currencyCode: row.currency_code,
        originalConfigVersion: row.original_config_version,
        originalAdultPriceMinor: row.original_adult_price_minor,
        originalChildPriceMinor: row.original_child_price_minor,
        originalLevelUpdatedAt: row.original_level_updated_at,
        proposedAdultPriceMinor: row.proposed_adult_price_minor,
        proposedChildPriceMinor: row.proposed_child_price_minor,
      });
      itemsBySubId.set(row.submission_id, list);
    }

    historyBySubId = new Map<string, BulkPriceHistoryRecord[]>();
    for (const row of historyRes.data ?? []) {
      const list = historyBySubId.get(row.submission_id) ?? [];
      list.push({
        id: row.id,
        submissionId: row.submission_id,
        action: row.action as BulkPriceHistoryAction,
        previousStatus: row.previous_status as BulkPriceSubmissionStatus | null,
        newStatus: row.new_status as BulkPriceSubmissionStatus,
        actorUserId: row.actor_user_id,
        actorEmail: row.actor_email,
        reason: row.reason,
        metadata: asObject(row.metadata),
        createdAt: row.created_at,
      });
      historyBySubId.set(row.submission_id, list);
    }
  }

  const submissions: BulkPriceSubmissionRecord[] = subRows.map((row) => ({
    id: row.id,
    submissionCode: row.submission_code,
    serviceType: row.service_type as EngineServiceType,
    title: row.title,
    notes: row.notes,
    status: row.status as BulkPriceSubmissionStatus,
    affectedServiceCount: row.affected_service_count,
    changedItemCount: row.changed_item_count,
    createdBy: row.created_by,
    createdByEmail: row.created_by_email,
    submittedBy: row.submitted_by,
    submittedAt: row.submitted_at,
    reviewedBy: row.reviewed_by,
    reviewedByEmail: row.reviewed_by_email,
    reviewedAt: row.reviewed_at,
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: itemsBySubId.get(row.id) ?? [],
    codeItems: codeItemsBySubId.get(row.id) ?? [],
    history: historyBySubId.get(row.id) ?? [],
  }));

  return {
    migrationPending: false,
    canEdit,
    canReview,
    canEditServiceCode,
    services,
    destinations,
    submissions,
  };
}
