"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { CMS_TOURS_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  buildMockTourSeedPlan,
  buildMockTourVariations,
  MOCK_TOURS_TO_SEED,
  MOCK_VARIATIONS_TO_SEED_COUNT,
  resolveMockTourSlugOrSkip,
  type ExistingCmsTourRef,
  type MockTourImportReport,
  type MockTourSeedLookups,
} from "@/lib/cms/mock-tour-seed";
import { mapAdminTourRecord, mapAdminVariantGroup } from "@/lib/cms/tours-content-loader";
import {
  isTourPublicationStatus,
  validateTourSaveInput,
  validateTourVariantGroupSaveInput,
  type RawTourSaveInput,
  type RawTourVariantGroupSaveInput,
} from "@/lib/cms/tours-content-validation";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError, parseUuid } from "@/lib/validation/cms";
import type {
  CmsTourEditorRecord,
  CmsTourVariantGroup,
  TourPublicationStatus,
} from "@/types/cms-tours";
import type { Json } from "@/types/database.types";

export type TourSaveActionResult = {
  ok: boolean;
  message: string | null;
  error: string | null;
  tour?: CmsTourEditorRecord | null;
};

export type TourStatusActionResult = {
  ok: boolean;
  message: string | null;
  error: string | null;
  status?: TourPublicationStatus;
  publishedAt?: string | null;
};

function revalidateTourPaths(tourId?: string | null) {
  revalidateTag(CMS_TOURS_CACHE_TAG, { expire: 0 });
  revalidatePath("/cmsadmin/dashboard/content/tours");
  revalidatePath("/cmsadmin/dashboard/pricing-booking/bulk-price-editor");
  revalidatePath("/");
  revalidatePath("/tours");
  revalidatePath("/tours/search");
  if (tourId) {
    revalidatePath(`/cmsadmin/dashboard/content/tours/${tourId}`);
  }
}

function mapTourRpcError(
  error: { code?: string; message?: string } | null,
  fallback: string,
): string {
  const msg = error?.message ?? "";
  if (msg.includes("publish_requires_title")) {
    return "English tour title is required before publishing.";
  }
  if (msg.includes("publish_requires_short_description")) {
    return "English short description (at least 10 characters) is required before publishing.";
  }
  if (msg.includes("publish_requires_destination")) {
    return "Primary destination is required before publishing.";
  }
  if (msg.includes("publish_requires_category")) {
    return "Tour category is required before publishing.";
  }
  if (msg.includes("publish_requires_tour_type")) {
    return "Tour type is required before publishing.";
  }
  if (error?.code === "23505" && msg.includes("tours_slug_key")) {
    return "Another tour already uses this slug. Please choose a unique slug.";
  }
  if (error?.code === "23505" && msg.includes("tours_service_code_lower_uidx")) {
    return "Another tour already uses this Service Code. Please choose a unique code.";
  }
  if (msg.includes("invalid_service_code")) {
    return "Service Code must be 2–80 characters and use only letters, numbers, hyphens, underscores, dots, or slashes.";
  }
  if (msg.includes("service_code_cannot_be_cleared")) {
    return "Service Code cannot be cleared once assigned. Enter a valid unique code.";
  }
  if (msg.includes("variant_group_min_two_members")) {
    return "A variant group must connect at least two independent tours.";
  }
  if (msg.includes("variant_group_duplicate_tour")) {
    return "Each tour can only appear once in a variant group.";
  }
  if (msg.includes("variant_group_tour_already_grouped")) {
    return "One of the selected tours already belongs to another variant group. Remove it from its existing group first.";
  }
  if (msg.includes("variant_group_requires_single_primary")) {
    return "Select exactly one primary tour for the variant group.";
  }
  if (msg.includes("variant_group_invalid_pill_label")) {
    return "Every grouped tour must have a non-empty variant pill label.";
  }
  if (msg.includes("variant_group_tour_not_found")) {
    return "One of the selected tours could not be found.";
  }
  return mapSafeAdminError(error, fallback);
}

async function requireTourContentManager(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; error: string }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff || !canManageCmsTourMasterData(staff)) {
    return {
      ok: false,
      error: "You do not have permission to manage tour content.",
    };
  }

  const limit = await enforceRateLimit({
    key: `cms:tours-content:${staff.userId}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return {
      ok: false,
      error: "Too many tour content updates. Please try again in a moment.",
    };
  }

  return { ok: true, supabase };
}

export async function saveCmsTourAction(
  input: RawTourSaveInput,
): Promise<TourSaveActionResult> {
  const gate = await requireTourContentManager();
  if (!gate.ok) {
    return { ok: false, message: null, error: gate.error };
  }

  const validated = validateTourSaveInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const { data, error } = await gate.supabase.rpc("admin_save_cms_tour", {
    p_payload: validated.data as unknown as Json,
  });

  if (error || !data) {
    return {
      ok: false,
      message: null,
      error: mapTourRpcError(error, "Unable to save tour content."),
    };
  }

  let mapped = mapAdminTourRecord(data);

  // Sync service_code through dedicated RPC when live DB runs incremental patch
  // without re-creating admin_save_cms_tour, or when service_code differs.
  if (
    mapped &&
    mapped.id &&
    (mapped.serviceCode ?? null) !== (validated.data.service_code ?? null)
  ) {
    const codeRes = await gate.supabase.rpc("admin_update_tour_service_code", {
      p_tour_id: mapped.id,
      p_service_code: validated.data.service_code,
      p_expected_updated_at: null,
    });
    if (codeRes.error) {
      return {
        ok: false,
        message: null,
        error: mapTourRpcError(
          codeRes.error,
          "Tour saved, but the Service Code could not be updated.",
        ),
        tour: mapped,
      };
    }
    const updatedRow =
      codeRes.data && typeof codeRes.data === "object" && !Array.isArray(codeRes.data)
        ? (codeRes.data as Record<string, unknown>)
        : null;
    mapped = {
      ...mapped,
      serviceCode:
        typeof updatedRow?.service_code === "string" ? updatedRow.service_code : null,
      updatedAt:
        typeof updatedRow?.updated_at === "string"
          ? updatedRow.updated_at
          : mapped.updatedAt,
    };
  }

  revalidateTourPaths(mapped?.id);

  return {
    ok: true,
    message: validated.data.id ? "Tour changes saved." : "Tour created as draft.",
    error: null,
    tour: mapped,
  };
}

export async function setCmsTourStatusAction(input: {
  id: string;
  status: TourPublicationStatus;
}): Promise<TourStatusActionResult> {
  const gate = await requireTourContentManager();
  if (!gate.ok) {
    return { ok: false, message: null, error: gate.error };
  }

  const id = parseUuid(input.id, "Tour id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  if (!isTourPublicationStatus(input.status)) {
    return { ok: false, message: null, error: "Invalid publication status." };
  }

  const { data, error } = await gate.supabase.rpc("admin_set_cms_tour_status", {
    p_id: id.data,
    p_status: input.status,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapTourRpcError(error, "Unable to update tour status."),
    };
  }

  const record =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  const publishedAt =
    typeof record?.published_at === "string" ? record.published_at : null;

  revalidateTourPaths(id.data);

  const label =
    input.status === "published"
      ? "Tour published."
      : input.status === "archived"
        ? "Tour archived."
        : "Tour moved to draft.";

  return {
    ok: true,
    message: label,
    error: null,
    status: input.status,
    publishedAt,
  };
}

export type TourVariantGroupActionResult = {
  ok: boolean;
  message: string | null;
  error: string | null;
  variantGroup?: CmsTourVariantGroup | null;
};

export async function saveTourVariantGroupAction(
  input: RawTourVariantGroupSaveInput,
): Promise<TourVariantGroupActionResult> {
  const gate = await requireTourContentManager();
  if (!gate.ok) {
    return { ok: false, message: null, error: gate.error };
  }

  const validated = validateTourVariantGroupSaveInput(input);
  if (!validated.ok) {
    return { ok: false, message: null, error: validated.error };
  }

  const { data, error } = await gate.supabase.rpc(
    "admin_save_tour_variant_group",
    {
      p_payload: validated.data as unknown as Json,
    },
  );

  if (error || !data) {
    return {
      ok: false,
      message: null,
      error: mapTourRpcError(error, "Unable to save variant group."),
    };
  }

  const variantGroup = mapAdminVariantGroup(data);
  revalidateTourPaths();
  for (const m of validated.data.members) {
    revalidatePath(`/cmsadmin/dashboard/content/tours/${m.tour_id}`);
  }

  return {
    ok: true,
    message: "Variant group saved.",
    error: null,
    variantGroup,
  };
}

export async function removeTourFromVariantGroupAction(input: {
  tourId: string;
}): Promise<TourVariantGroupActionResult> {
  const gate = await requireTourContentManager();
  if (!gate.ok) {
    return { ok: false, message: null, error: gate.error };
  }

  const tourId = parseUuid(input.tourId, "Tour id");
  if (!tourId.ok) {
    return { ok: false, message: null, error: tourId.error };
  }

  const { data, error } = await gate.supabase.rpc(
    "admin_remove_tour_from_variant_group",
    {
      p_tour_id: tourId.data,
    },
  );

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapTourRpcError(error, "Unable to remove tour from variant group."),
    };
  }

  const rec =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  const dissolved = rec?.dissolved === true;
  const variantGroup = dissolved ? null : mapAdminVariantGroup(rec?.group);

  revalidateTourPaths(tourId.data);
  revalidatePath("/");
  revalidatePath("/tours");
  revalidatePath("/tours/search");

  return {
    ok: true,
    message: dissolved
      ? "Tour removed from variant group (group dissolved because fewer than 2 tours remained). No tours were deleted."
      : "Tour removed from variant group. The tour itself was not deleted.",
    error: null,
    variantGroup,
  };
}

/**
 * One-time, idempotent import of existing storefront mock tours (`kind === "tour"`)
 * into CMS Tours as `draft` records via the audited `admin_save_cms_tour` RPC.
 * Requires Super Admin or `cms.content.manage`. Never auto-publishes.
 */
export async function importMockToursAsDraftsAction(): Promise<MockTourImportReport> {
  const emptyReport: MockTourImportReport = {
    ok: false,
    message: null,
    error: null,
    mockToursFound: MOCK_TOURS_TO_SEED.length,
    importedCount: 0,
    skippedCount: 0,
    skippedItems: [],
    mockVariationsFound: MOCK_VARIATIONS_TO_SEED_COUNT,
    variationsImported: 0,
    variationsSkipped: 0,
    variationsAlreadyExisting: 0,
    mappedDestinations: 0,
    mappedCategories: 0,
    mappedTourTypes: 0,
    mappedFeatures: 0,
    itineraryDaysImported: 0,
    imagesLinked: 0,
    errors: [],
  };

  const gate = await requireTourContentManager();
  if (!gate.ok) {
    return { ...emptyReport, error: gate.error };
  }

  const [
    existingRes,
    existingVarsRes,
    destinationsRes,
    categoriesRes,
    tourTypesRes,
    featuresRes,
    policiesRes,
    mediaRes,
  ] = await Promise.all([
    gate.supabase.from("tours").select("id, slug, title").limit(500),
    gate.supabase.from("tour_variations").select("id, tour_id").limit(2000),
    gate.supabase.from("cms_destinations").select("id, slug, name").limit(500),
    gate.supabase.from("cms_tour_categories").select("id, slug, name").limit(200),
    gate.supabase.from("cms_tour_types").select("id, slug, name").limit(200),
    gate.supabase.from("cms_service_features").select("id, slug, name, kind").limit(500),
    gate.supabase
      .from("cms_cancellation_policies")
      .select("id, slug, name, summary")
      .limit(200),
    gate.supabase
      .from("cms_media_assets")
      .select("id, object_key, original_filename")
      .eq("status", "ready")
      .limit(500),
  ]);

  if (existingRes.error) {
    return {
      ...emptyReport,
      error: mapTourRpcError(
        existingRes.error,
        "Unable to read existing tours. Ensure the Phase 2/3 SQL patch is applied.",
      ),
    };
  }

  const existingTours: ExistingCmsTourRef[] = (existingRes.data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
  }));

  const existingVarCountsByTourId = new Map<string, number>();
  for (const v of existingVarsRes.data ?? []) {
    existingVarCountsByTourId.set(
      v.tour_id,
      (existingVarCountsByTourId.get(v.tour_id) ?? 0) + 1,
    );
  }

  const lookups: MockTourSeedLookups = {
    destinations: (destinationsRes.data ?? []).map((d) => ({
      id: d.id,
      slug: d.slug,
      name: d.name,
    })),
    categories: (categoriesRes.data ?? []).map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
    })),
    tourTypes: (tourTypesRes.data ?? []).map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
    })),
    features: (featuresRes.data ?? []).map((f) => ({
      id: f.id,
      slug: f.slug,
      name: f.name,
      kind:
        f.kind === "exclusion" || f.kind === "amenity" ? f.kind : "inclusion",
    })),
    cancellationPolicies: (policiesRes.data ?? []).map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.summary ?? "",
    })),
    mediaAssets: (mediaRes.data ?? []).map((m) => ({
      id: m.id,
      objectKey: m.object_key,
      filename: m.original_filename,
    })),
  };

  const report: MockTourImportReport = {
    ...emptyReport,
    ok: true,
  };

  const reservedSlugs = new Set<string>();

  for (const mockTour of MOCK_TOURS_TO_SEED) {
    const decision = resolveMockTourSlugOrSkip(
      mockTour,
      existingTours,
      reservedSlugs,
    );
    if (decision.action === "skip") {
      report.skippedCount += 1;
      report.skippedItems.push({
        mockId: mockTour.id,
        title: mockTour.title,
        reason: decision.reason,
      });

      // Backfill mock variations ONLY if this existing parent tour currently has 0 CMS variations
      const mockVariations = buildMockTourVariations(mockTour, lookups.mediaAssets);
      if (decision.existingTourId && mockVariations.length > 0 && !existingVarsRes.error) {
        const existingVarCount =
          existingVarCountsByTourId.get(decision.existingTourId) ?? 0;
        if (existingVarCount > 0) {
          // Never overwrite existing manual or previously imported CMS variations
          report.variationsAlreadyExisting += existingVarCount;
          report.variationsSkipped += mockVariations.length;
        } else {
          const { data: fullTourData } = await gate.supabase.rpc(
            "admin_get_cms_tour",
            { p_id: decision.existingTourId },
          );
          const existingRecord = mapAdminTourRecord(fullTourData);
          if (existingRecord && existingRecord.variations.length === 0) {
            const backfillValidated = validateTourSaveInput({
              id: existingRecord.id,
              slug: existingRecord.slug,
              title: existingRecord.title,
              destinationId: existingRecord.destinationId,
              additionalDestinationIds: existingRecord.additionalDestinationIds,
              categoryId: existingRecord.categoryId,
              tourTypeId: existingRecord.tourTypeId,
              cancellationPolicyId: existingRecord.cancellationPolicyId,
              themeIds: existingRecord.themeIds,
              featureIds: existingRecord.featureIds,
              guideLanguageIds: existingRecord.guideLanguageIds,
              pickupLocationIds: existingRecord.pickupLocationIds,
              shortDescription: existingRecord.shortDescription,
              fullDescription: existingRecord.fullDescription,
              highlights: existingRecord.highlights,
              durationValue: existingRecord.durationValue,
              durationUnit: existingRecord.durationUnit,
              importantInfo: existingRecord.importantInfo,
              additionalInfo: existingRecord.additionalInfo,
              seoTitle: existingRecord.seoTitle,
              seoDescription: existingRecord.seoDescription,
              translations: existingRecord.translations,
              itineraryDays: existingRecord.itineraryDays.map((d) => ({
                id: d.id,
                title: d.title,
                description: d.description,
                activities: d.activities,
                translations: d.translations,
              })),
              media: existingRecord.media.map((m) => ({
                mediaAssetId: m.mediaAssetId,
                isPrimary: m.isPrimary,
                altText: m.altText,
                translations: m.translations,
              })),
              variations: mockVariations,
            });
            if (backfillValidated.ok) {
              const { error: backfillErr } = await gate.supabase.rpc(
                "admin_save_cms_tour",
                { p_payload: backfillValidated.data as unknown as Json },
              );
              if (backfillErr) {
                report.errors.push(
                  `${mockTour.title} (variations): ${mapTourRpcError(backfillErr, "Unable to import variations.")}`,
                );
              } else {
                report.variationsImported += mockVariations.length;
              }
            }
          }
        }
      } else if (mockVariations.length > 0) {
        report.variationsSkipped += mockVariations.length;
      }
      continue;
    }

    reservedSlugs.add(decision.slug);
    const plan = buildMockTourSeedPlan(
      mockTour,
      decision.slug,
      decision.slugAdjusted,
      lookups,
    );
    const validated = validateTourSaveInput(plan.payload);
    if (!validated.ok) {
      report.errors.push(`${mockTour.title}: ${validated.error}`);
      continue;
    }

    const { error } = await gate.supabase.rpc("admin_save_cms_tour", {
      p_payload: validated.data as unknown as Json,
    });
    if (error) {
      report.errors.push(
        `${mockTour.title}: ${mapTourRpcError(error, "Unable to import tour.")}`,
      );
      continue;
    }

    report.importedCount += 1;
    report.variationsImported += plan.stats.variationsCount;
    if (plan.stats.destinationMapped) report.mappedDestinations += 1;
    if (plan.stats.categoryMapped) report.mappedCategories += 1;
    if (plan.stats.tourTypeMapped) report.mappedTourTypes += 1;
    report.mappedFeatures += plan.stats.featuresMapped;
    report.itineraryDaysImported += plan.stats.itineraryDays;
    report.imagesLinked += plan.stats.imagesLinked;
  }

  revalidateTourPaths();

  if (
    report.errors.length > 0 &&
    report.importedCount === 0 &&
    report.variationsImported === 0
  ) {
    report.ok = false;
    report.error = `Import completed with errors (${report.errors.length}).`;
  } else {
    report.message = `Parent tours: ${report.importedCount} imported, ${report.skippedCount} skipped (of ${report.mockToursFound}). Variations: ${report.variationsImported} imported, ${report.variationsSkipped} skipped (${report.variationsAlreadyExisting} already existing in CMS).`;
  }

  return report;
}
