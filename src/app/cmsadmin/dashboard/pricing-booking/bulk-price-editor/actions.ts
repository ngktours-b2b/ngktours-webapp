"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { CMS_TOURS_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { validateServiceCode } from "@/lib/cms/service-code";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import {
  isValidUuid,
  validateBulkPriceDraftInput,
  validateRejectionReason,
} from "@/lib/engines/bulk-pricing/validation";
import {
  canEditBulkPriceDrafts,
  canManageServicePricing,
  canReviewBulkPriceSubmissions,
} from "@/lib/engines/permissions";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { EngineServiceType } from "@/types/booking-engine";
import type {
  BulkPriceCodeDraftItemInput,
  BulkPriceConflictItem,
  BulkPriceDraftItemInput,
} from "@/types/bulk-pricing";
import type { Json } from "@/types/database.types";
import { mapSafeAdminError } from "@/lib/validation/cms";

const PAGE_PATH = "/cmsadmin/dashboard/pricing-booking/bulk-price-editor";

export async function saveBulkPriceDraftAction(input: {
  submissionId?: string | null;
  serviceType?: EngineServiceType;
  title: string;
  notes: string;
  items: BulkPriceDraftItemInput[];
  codeItems?: BulkPriceCodeDraftItemInput[];
}): Promise<
  | { ok: true; submissionId: string; submissionCode: string }
  | { ok: false; error: string }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canEditBulkPriceDrafts(staff)) {
    return {
      ok: false,
      error: "You do not have permission to create or edit bulk price drafts.",
    };
  }

  if (input.submissionId && !isValidUuid(input.submissionId)) {
    return { ok: false, error: "Invalid draft identifier." };
  }

  // Validate service code changes (if any)
  const rawCodeItems = input.codeItems ?? [];
  const validatedCodeItems: BulkPriceCodeDraftItemInput[] = [];
  const seenCodeLower = new Set<string>();
  const seenCodeServiceIds = new Set<string>();

  for (const ci of rawCodeItems) {
    if (!isValidUuid(ci.serviceId)) {
      return { ok: false, error: "Invalid service identifier in service code draft." };
    }
    if (seenCodeServiceIds.has(ci.serviceId)) {
      return { ok: false, error: "Duplicate service code entry in draft." };
    }
    seenCodeServiceIds.add(ci.serviceId);

    const parsedCode = validateServiceCode(ci.proposedServiceCode, {
      allowUnset: false,
    });
    if (!parsedCode.ok || !parsedCode.value) {
      return {
        ok: false,
        error: `${ci.serviceTitleSnapshot}: ${parsedCode.ok ? "Service code cannot be empty." : parsedCode.error}`,
      };
    }

    const origTrimmed = (ci.originalServiceCode ?? "").trim() || null;
    if (origTrimmed === parsedCode.value) continue;

    const lower = parsedCode.value.toLowerCase();
    if (seenCodeLower.has(lower)) {
      return {
        ok: false,
        error: `Duplicate proposed service code "${parsedCode.value}" in this draft.`,
      };
    }
    seenCodeLower.add(lower);

    validatedCodeItems.push({
      ...ci,
      originalServiceCode: origTrimmed,
      proposedServiceCode: parsedCode.value,
    });
  }

  let changedPriceItems: BulkPriceDraftItemInput[] = [];
  if (input.items.length > 0) {
    const validated = validateBulkPriceDraftInput({
      title: input.title,
      notes: input.notes,
      items: input.items,
    });
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }
    changedPriceItems = validated.changedItems;
  }

  if (changedPriceItems.length === 0 && validatedCodeItems.length === 0) {
    return {
      ok: false,
      error: "At least one changed price level or service code is required to save a draft.",
    };
  }

  const rl = await enforceRateLimit({
    key: `cms:bulk-pricing:save:${staff.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const rpcItems = changedPriceItems.map((item) => ({
    service_type: item.serviceType,
    service_id: item.serviceId,
    tour_id: item.tourId,
    pricing_config_id: item.pricingConfigId,
    pricing_rule_id: item.pricingRuleId,
    service_title_snapshot: item.serviceTitleSnapshot,
    pax_index: item.paxIndex,
    currency_code: item.currencyCode,
    original_config_version: item.originalConfigVersion,
    original_adult_price_minor: item.originalAdultPriceMinor,
    original_child_price_minor: item.originalChildPriceMinor,
    original_level_updated_at: item.originalLevelUpdatedAt,
    proposed_adult_price_minor: item.proposedAdultPriceMinor,
    proposed_child_price_minor: item.proposedChildPriceMinor,
  }));

  const rpcCodeItems = validatedCodeItems.map((ci) => ({
    service_type: ci.serviceType,
    service_id: ci.serviceId,
    tour_id: ci.tourId,
    service_title_snapshot: ci.serviceTitleSnapshot,
    original_service_code: ci.originalServiceCode,
    proposed_service_code: ci.proposedServiceCode,
    original_tour_updated_at: ci.originalTourUpdatedAt,
  }));

  const { data, error } = await supabase.rpc("admin_save_bulk_price_draft", {
    p_submission_id: input.submissionId ?? null,
    p_service_type: input.serviceType ?? "tour",
    p_title: input.title.trim() || "Bulk Price Update",
    p_notes: input.notes.trim(),
    p_items: rpcItems as unknown as Json,
    p_code_items: rpcCodeItems as unknown as Json,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to save bulk price draft."),
    };
  }

  revalidatePath(PAGE_PATH);
  return {
    ok: true,
    submissionId: data.id,
    submissionCode: data.submission_code,
  };
}

export async function submitBulkPriceDraftAction(input: {
  submissionId: string;
}): Promise<{ ok: true; submissionCode: string } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canEditBulkPriceDrafts(staff)) {
    return {
      ok: false,
      error: "You do not have permission to submit bulk price drafts.",
    };
  }

  if (!isValidUuid(input.submissionId)) {
    return { ok: false, error: "Invalid submission identifier." };
  }

  const rl = await enforceRateLimit({
    key: `cms:bulk-pricing:submit:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_submit_bulk_price_draft", {
    p_submission_id: input.submissionId,
  });

  if (error || !data) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to submit bulk price draft."),
    };
  }

  revalidatePath(PAGE_PATH);
  return { ok: true, submissionCode: data.submission_code };
}

export interface ApproveSubmissionResult {
  ok: boolean;
  appliedCount?: number;
  conflicts?: BulkPriceConflictItem[];
  error?: string;
}

export async function approveBulkPriceSubmissionAction(input: {
  submissionId: string;
}): Promise<ApproveSubmissionResult> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canReviewBulkPriceSubmissions(staff)) {
    return {
      ok: false,
      error:
        "Only Super Admin or explicitly authorized reviewers can approve bulk price submissions.",
    };
  }

  if (!isValidUuid(input.submissionId)) {
    return { ok: false, error: "Invalid submission identifier." };
  }

  const rl = await enforceRateLimit({
    key: `cms:bulk-pricing:review:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_approve_bulk_price_submission",
    {
      p_submission_id: input.submissionId,
    },
  );

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    if (
      error?.code === "23505" &&
      (error.message ?? "").includes("tours_service_code_lower_uidx")
    ) {
      return {
        ok: false,
        error:
          "Approval blocked: one of the proposed Service Codes is already assigned to another tour.",
      };
    }
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to approve bulk price submission."),
    };
  }

  const payload = data as Record<string, unknown>;
  revalidatePath(PAGE_PATH);

  if (
    payload.ok === false &&
    (payload.reason === "conflict" || payload.error === "conflict")
  ) {
    const rawConflicts = Array.isArray(payload.conflicts)
      ? (payload.conflicts as Array<Record<string, unknown>>)
      : [];
    const conflicts: BulkPriceConflictItem[] = rawConflicts.map((c) => ({
      serviceId: String(c.serviceId ?? c.service_id ?? ""),
      serviceTitle: String(c.serviceTitle ?? c.service_title ?? ""),
      pricingRuleId: String(c.pricingRuleId ?? c.pricing_rule_id ?? ""),
      paxIndex: Number(c.paxIndex ?? c.pax_index ?? 0),
      expectedAdultPriceMinor:
        typeof (c.expectedAdultPriceMinor ?? c.expected_adult_price_minor) ===
        "number"
          ? Number(c.expectedAdultPriceMinor ?? c.expected_adult_price_minor)
          : null,
      liveAdultPriceMinor:
        typeof (c.liveAdultPriceMinor ?? c.live_adult_price_minor) === "number"
          ? Number(c.liveAdultPriceMinor ?? c.live_adult_price_minor)
          : null,
      expectedChildPriceMinor:
        typeof (c.expectedChildPriceMinor ?? c.expected_child_price_minor) ===
        "number"
          ? Number(c.expectedChildPriceMinor ?? c.expected_child_price_minor)
          : null,
      liveChildPriceMinor:
        typeof (c.liveChildPriceMinor ?? c.live_child_price_minor) === "number"
          ? Number(c.liveChildPriceMinor ?? c.live_child_price_minor)
          : null,
    }));
    return {
      ok: false,
      conflicts,
      error:
        "Approval blocked: one or more live prices changed after this draft was created. Prepare a fresh submission based on current live prices.",
    };
  }

  if (payload.ok === false) {
    return {
      ok: false,
      error: "Unable to approve bulk price submission.",
    };
  }

  // Revalidate affected Tour Editor pricing & content routes plus public tours cache
  const [priceItemsRes, codeItemsRes] = await Promise.all([
    supabase
      .from("bulk_price_submission_items")
      .select("tour_id, service_id")
      .eq("submission_id", input.submissionId),
    supabase
      .from("bulk_price_submission_code_items")
      .select("tour_id, service_id")
      .eq("submission_id", input.submissionId),
  ]);

  const affectedTourIds = new Set<string>();
  for (const row of priceItemsRes.data ?? []) {
    const tid = row.tour_id ?? row.service_id;
    if (tid) affectedTourIds.add(tid);
  }
  for (const row of codeItemsRes.data ?? []) {
    const tid = row.tour_id ?? row.service_id;
    if (tid) affectedTourIds.add(tid);
  }

  revalidateTag(CMS_TOURS_CACHE_TAG, { expire: 0 });
  revalidatePath("/cmsadmin/dashboard/content/tours");
  revalidatePath("/cmsadmin/dashboard/pricing-booking/pricing-engine");
  for (const tourId of affectedTourIds) {
    revalidatePath(`/cmsadmin/dashboard/content/tours/${tourId}`);
    revalidatePath(
      `/cmsadmin/dashboard/content/tours/${tourId}/pricing-availability`,
    );
  }

  return {
    ok: true,
    appliedCount:
      typeof payload.applied_count === "number" ? payload.applied_count : 0,
    conflicts: [],
  };
}

export async function rejectBulkPriceSubmissionAction(input: {
  submissionId: string;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff || !canReviewBulkPriceSubmissions(staff)) {
    return {
      ok: false,
      error:
        "Only Super Admin or explicitly authorized reviewers can reject bulk price submissions.",
    };
  }

  if (!isValidUuid(input.submissionId)) {
    return { ok: false, error: "Invalid submission identifier." };
  }

  const validatedReason = validateRejectionReason(input.reason);
  if (!validatedReason.ok) {
    return { ok: false, error: validatedReason.error };
  }

  const rl = await enforceRateLimit({
    key: `cms:bulk-pricing:review:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc(
    "admin_reject_bulk_price_submission",
    {
      p_submission_id: input.submissionId,
      p_reason: validatedReason.value,
    },
  );

  if (error || !data) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to reject bulk price submission."),
    };
  }

  revalidatePath(PAGE_PATH);
  return { ok: true };
}

export async function deleteBulkPriceSubmissionAction(input: {
  submissionId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (
    !staff ||
    (!canReviewBulkPriceSubmissions(staff) && !canEditBulkPriceDrafts(staff))
  ) {
    return {
      ok: false,
      error: "You do not have permission to delete bulk price submissions.",
    };
  }

  if (!isValidUuid(input.submissionId)) {
    return { ok: false, error: "Invalid submission identifier." };
  }

  const rl = await enforceRateLimit({
    key: `cms:bulk-pricing:delete:${staff.userId}`,
    limit: 30,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many requests. Please try again shortly." };
  }

  const { error } = await supabase.rpc("admin_delete_bulk_price_submission", {
    p_submission_id: input.submissionId,
  });

  if (error) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to delete bulk price submission."),
    };
  }

  revalidatePath(PAGE_PATH);
  return { ok: true };
}

export async function updateTourServiceCodeAction(input: {
  tourId: string;
  serviceCode: string;
  expectedUpdatedAt?: string | null;
}): Promise<
  | { ok: true; serviceCode: string | null; updatedAt: string | null }
  | { ok: false; error: string }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (
    !staff ||
    (!canManageCmsTourMasterData(staff) && !canManageServicePricing(staff, "tour"))
  ) {
    return {
      ok: false,
      error: "You do not have permission to edit tour service codes.",
    };
  }

  if (!isValidUuid(input.tourId)) {
    return { ok: false, error: "Invalid tour identifier." };
  }

  const validated = validateServiceCode(input.serviceCode);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const rl = await enforceRateLimit({
    key: `cms:bulk-pricing:service-code:${staff.userId}`,
    limit: 60,
    windowMs: 60_000,
    fallback: process.env.NODE_ENV === "production" ? "deny" : "memory",
  });
  if (!rl.allowed) {
    return { ok: false, error: "Too many code updates. Please try again shortly." };
  }

  const { data, error } = await supabase.rpc("admin_update_tour_service_code", {
    p_tour_id: input.tourId,
    p_service_code: validated.value,
    p_expected_updated_at: input.expectedUpdatedAt ?? null,
  });

  if (error) {
    const msg = error.message ?? "";
    if (error.code === "23505" && msg.includes("tours_service_code_lower_uidx")) {
      return {
        ok: false,
        error: "This service code is already assigned to another tour.",
      };
    }
    if (msg.includes("service_code_conflict")) {
      return {
        ok: false,
        error:
          "This tour was modified by another operator. Refresh to load the latest code before retrying.",
      };
    }
    if (msg.includes("service_code_cannot_be_cleared")) {
      return {
        ok: false,
        error: "Service code cannot be cleared once assigned.",
      };
    }
    if (msg.includes("invalid_service_code")) {
      return {
        ok: false,
        error:
          "Service code must be 2–80 characters using letters, numbers, hyphens, underscores, dots, or slashes.",
      };
    }
    return {
      ok: false,
      error: mapSafeAdminError(error, "Unable to save service code."),
    };
  }

  const row =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;

  revalidatePath("/cmsadmin/dashboard/content/tours");
  revalidatePath(`/cmsadmin/dashboard/content/tours/${input.tourId}`);

  return {
    ok: true,
    serviceCode: typeof row?.service_code === "string" ? row.service_code : null,
    updatedAt: typeof row?.updated_at === "string" ? row.updated_at : null,
  };
}
