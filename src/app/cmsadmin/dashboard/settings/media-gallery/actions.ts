"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  findMediaByFilenameCategory,
  getMediaAssetById,
  listMediaAssets,
  loadCmsDestinations,
  loadMediaStorageSettings,
  mapMediaRow,
} from "@/lib/cms/media";
import {
  canManageBrandingMedia,
  canManageCmsMedia,
} from "@/lib/media/permissions";
import {
  detectMimeFromBytes,
  isAllowedMimeType,
  mediaKindFromMime,
  mimeMatchesDeclared,
} from "@/lib/media/mime";
import { buildMediaObjectKey, isValidSlug, toKebabSlug } from "@/lib/media/object-keys";
import { enforceMediaRateLimit } from "@/lib/media/rate-limit";
import {
  createPresignedUploadUrl,
  deleteR2Object,
  deleteR2Objects,
  headR2Object,
  readR2ObjectPrefix,
} from "@/lib/media/r2-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError, parseUuid } from "@/lib/validation/cms";
import type { Database, Json } from "@/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MEDIA_CATEGORIES,
  MEDIA_ROLES,
  type ConfirmUploadInput,
  type MediaAsset,
  type MediaCategory,
  type MediaListFilters,
  type MediaListResult,
  type MediaRole,
  type PresignUploadInput,
  type PresignUploadResult,
} from "@/types/media";

export type MediaActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  media?: MediaAsset | null;
  deletedIds?: string[];
};

function revalidateMediaPaths() {
  revalidatePath("/cmsadmin/dashboard/settings/media-gallery");
  revalidatePath("/cmsadmin/dashboard/settings/media-storage");
  revalidatePath("/cmsadmin/dashboard/content/branding");
}

async function writeMediaAuditLog(
  supabase: SupabaseClient<Database>,
  action: "cms.media.upload" | "cms.media.update" | "cms.media.delete" | "cms.media.replace",
  resourceId: string,
  metadata: Record<string, Json | undefined>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanMetadata = Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => value !== undefined),
  ) as Record<string, Json>;

  const { error } = await supabase.rpc("admin_write_cms_media_audit_log", {
    p_action: action,
    p_resource_id: resourceId,
    p_metadata: cleanMetadata,
  });

  if (error) {
    return {
      ok: false,
      error: mapSafeAdminError(error, "Media change saved but audit logging failed."),
    };
  }
  return { ok: true };
}

async function verifyUploadedObjectMime(
  objectKey: string,
  declaredMime: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const prefix = await readR2ObjectPrefix(objectKey, 512);
  if (!prefix.ok) {
    return { ok: false, error: prefix.message };
  }

  const detected = detectMimeFromBytes(prefix.bytes);
  if (!mimeMatchesDeclared(declaredMime.trim().toLowerCase(), detected)) {
    await deleteR2Object(objectKey);
    return {
      ok: false,
      error: detected
        ? `File content MIME (${detected}) does not match declared type (${declaredMime}).`
        : "Unable to verify file content type from magic bytes.",
    };
  }

  return { ok: true };
}

function parseCategory(value: unknown): MediaCategory | null {
  return typeof value === "string" &&
    (MEDIA_CATEGORIES as readonly string[]).includes(value)
    ? (value as MediaCategory)
    : null;
}

function parseRole(value: unknown): MediaRole {
  if (typeof value === "string" && (MEDIA_ROLES as readonly string[]).includes(value)) {
    return value as MediaRole;
  }
  return "other";
}

function categoryRequiresDestination(category: MediaCategory): boolean {
  return (
    category === "tours" ||
    category === "hotels" ||
    category === "transfers" ||
    category === "packages" ||
    category === "destinations"
  );
}

async function requireMediaManager(category?: MediaCategory | "all" | null) {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);
  if (!staff) {
    return { ok: false as const, error: "You do not have permission to manage media." };
  }
  if (canManageCmsMedia(staff)) {
    return { ok: true as const, supabase, staff };
  }
  // Branding managers may browse/upload branding assets (and "all" is scoped to branding).
  if (
    canManageBrandingMedia(staff) &&
    (!category || category === "branding" || category === "all")
  ) {
    return { ok: true as const, supabase, staff };
  }
  return { ok: false as const, error: "You do not have permission to manage media." };
}

export async function searchMediaAssetsAction(
  filters: MediaListFilters,
): Promise<{ ok: true; result: MediaListResult } | { ok: false; error: string }> {
  const categoryFilter = filters.category ?? "all";
  const gate = await requireMediaManager(categoryFilter);
  if (!gate.ok) return { ok: false, error: gate.error };

  // Branding-only managers are restricted to branding assets even if "all" is requested.
  const scopedFilters: MediaListFilters =
    !canManageCmsMedia(gate.staff) && categoryFilter !== "branding"
      ? { ...filters, category: "branding" }
      : filters;

  const { result, migrationPending } = await listMediaAssets(gate.supabase, scopedFilters);
  if (migrationPending) {
    return {
      ok: false,
      error:
        "Media tables are not available yet. Apply the CMS media storage SQL from database-ngk.sql.",
    };
  }
  return { ok: true, result };
}

export async function createMediaPresignedUploadAction(
  input: PresignUploadInput,
): Promise<
  | { ok: true; upload: PresignUploadResult; warning?: string }
  | { ok: false; error: string }
> {
  const category = parseCategory(input.category);
  if (!category) {
    return { ok: false, error: "Select a valid media category." };
  }

  const gate = await requireMediaManager(category);
  if (!gate.ok) return { ok: false, error: gate.error };

  const rate = await enforceMediaRateLimit({
    operation: "presign",
    userId: gate.staff.userId,
  });
  if (!rate.allowed) {
    return { ok: false, error: rate.errorMessage };
  }

  const { settings, migrationPending } = await loadMediaStorageSettings(gate.supabase);
  if (migrationPending) {
    return {
      ok: false,
      error:
        "Media storage settings are unavailable. Apply the CMS media SQL from database-ngk.sql.",
    };
  }

  const mimeType = input.mimeType.trim().toLowerCase();
  if (!isAllowedMimeType(mimeType, settings.allowedMimeTypes)) {
    return { ok: false, error: `File type "${mimeType}" is not allowed.` };
  }

  if (
    !Number.isFinite(input.fileSize) ||
    input.fileSize <= 0 ||
    input.fileSize > settings.maxUploadBytes
  ) {
    return {
      ok: false,
      error: `File must be between 1 byte and ${Math.round(settings.maxUploadBytes / (1024 * 1024))} MB.`,
    };
  }

  const originalFilename = input.originalFilename.trim().slice(0, 255);
  if (!originalFilename) {
    return { ok: false, error: "Filename is required." };
  }

  const destinationSlugRaw = input.destinationSlug?.trim() || null;
  if (categoryRequiresDestination(category)) {
    if (!destinationSlugRaw || !isValidSlug(toKebabSlug(destinationSlugRaw))) {
      return { ok: false, error: "A destination is required for this media category." };
    }
  }

  const destinationSlug = destinationSlugRaw
    ? toKebabSlug(destinationSlugRaw)
    : null;
  const contentSlug = input.contentSlug?.trim()
    ? toKebabSlug(input.contentSlug)
    : null;
  const mediaRole = parseRole(input.mediaRole);

  const duplicate = await findMediaByFilenameCategory(
    gate.supabase,
    originalFilename,
    category,
    destinationSlug,
    contentSlug,
  );
  if (duplicate) {
    return {
      ok: false,
      error:
        "A media file with this filename already exists in the same category/folder. Rename the file or replace the existing asset.",
    };
  }

  const objectKey = buildMediaObjectKey({
    category,
    destinationSlug,
    contentSlug,
    mediaRole,
    originalFilename,
    mimeType,
  });

  const presign = await createPresignedUploadUrl({
    objectKey,
    mimeType,
    fileSize: input.fileSize,
  });

  if (!presign.ok) {
    return { ok: false, error: presign.message };
  }

  return {
    ok: true,
    upload: {
      uploadUrl: presign.uploadUrl,
      objectKey: presign.objectKey,
      bucketName: presign.bucketName,
      publicUrl: presign.publicUrl,
      expiresInSeconds: presign.expiresInSeconds,
      requiredHeaders: presign.requiredHeaders,
    },
  };
}

export async function confirmMediaUploadAction(
  input: ConfirmUploadInput,
): Promise<MediaActionState> {
  const category = parseCategory(input.category);
  if (!category) {
    return { ok: false, message: null, error: "Invalid media category." };
  }

  const gate = await requireMediaManager(category);
  if (!gate.ok) return { ok: false, message: null, error: gate.error };

  const rate = await enforceMediaRateLimit({
    operation: "confirm",
    userId: gate.staff.userId,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: rate.errorMessage,
    };
  }

  const objectKey = input.objectKey.trim();
  const head = await headR2Object(objectKey);
  if (!head.ok) {
    return { ok: false, message: null, error: head.message };
  }
  if (!head.exists) {
    return {
      ok: false,
      message: null,
      error: "Uploaded object was not found in R2. The upload may have failed.",
    };
  }

  const remoteSize = Number(head.metadata.ContentLength ?? 0);
  const remoteType = (head.metadata.ContentType ?? "").split(";")[0]?.trim().toLowerCase();
  if (remoteSize <= 0) {
    return { ok: false, message: null, error: "Uploaded object has an invalid size." };
  }
  if (remoteType && remoteType !== input.mimeType.trim().toLowerCase()) {
    await deleteR2Object(objectKey);
    return {
      ok: false,
      message: null,
      error: "Uploaded Content-Type does not match the authorized request.",
    };
  }

  const mimeCheck = await verifyUploadedObjectMime(objectKey, input.mimeType);
  if (!mimeCheck.ok) {
    return { ok: false, message: null, error: mimeCheck.error };
  }

  const { settings } = await loadMediaStorageSettings(gate.supabase);
  if (!isAllowedMimeType(input.mimeType, settings.allowedMimeTypes)) {
    await deleteR2Object(objectKey);
    return { ok: false, message: null, error: "MIME type is not allowed." };
  }

  const destinationSlug = input.destinationSlug?.trim()
    ? toKebabSlug(input.destinationSlug)
    : null;
  let destinationId: string | null = null;
  if (destinationSlug) {
    const { destinations } = await loadCmsDestinations(gate.supabase);
    destinationId = destinations.find((d) => d.slug === destinationSlug)?.id ?? null;
  }

  const mediaRole = parseRole(input.mediaRole);
  const contentSlug = input.contentSlug?.trim()
    ? toKebabSlug(input.contentSlug)
    : null;

  if (input.replaceMediaId) {
    const existing = await getMediaAssetById(gate.supabase, input.replaceMediaId);
    if (!existing) {
      await deleteR2Object(objectKey);
      return { ok: false, message: null, error: "Media asset to replace was not found." };
    }

    const oldKey = existing.objectKey;
    const { data, error } = await gate.supabase
      .from("cms_media_assets")
      .update({
        bucket_name: head.bucketName,
        object_key: objectKey,
        original_filename: input.originalFilename.trim().slice(0, 255),
        mime_type: input.mimeType.trim().toLowerCase(),
        media_kind: mediaKindFromMime(input.mimeType),
        file_size: remoteSize,
        width: input.width ?? null,
        height: input.height ?? null,
        status: "ready",
      })
      .eq("id", existing.id)
      .select("*, cms_destinations(name, slug)")
      .single();

    if (error || !data) {
      await deleteR2Object(objectKey);
      return {
        ok: false,
        message: null,
        error: mapSafeAdminError(error, "Failed to update the media record."),
      };
    }

    if (oldKey !== objectKey) {
      await deleteR2Object(oldKey);
    }

    await gate.supabase.rpc("admin_touch_cms_media_last_upload");
    const audit = await writeMediaAuditLog(gate.supabase, "cms.media.replace", data.id, {
      object_key: objectKey,
      mime_type: input.mimeType,
      file_size: remoteSize,
    });
    if (!audit.ok) {
      return { ok: false, message: null, error: audit.error, media: mapMediaRow(data) };
    }
    revalidateMediaPaths();

    return {
      ok: true,
      message: "Media file replaced successfully.",
      error: null,
      media: mapMediaRow(data),
    };
  }

  const { data, error } = await gate.supabase
    .from("cms_media_assets")
    .insert({
      bucket_name: head.bucketName,
      object_key: objectKey,
      original_filename: input.originalFilename.trim().slice(0, 255),
      mime_type: input.mimeType.trim().toLowerCase(),
      media_kind: mediaKindFromMime(input.mimeType),
      file_size: remoteSize,
      width: input.width ?? null,
      height: input.height ?? null,
      category,
      destination_id: destinationId,
      destination_slug: destinationSlug,
      content_type: input.contentType?.trim() || null,
      content_id: input.contentId || null,
      content_slug: contentSlug,
      content_title: input.contentTitle?.trim().slice(0, 200) || null,
      media_role: mediaRole,
      alt_text: (input.altText ?? "").trim().slice(0, 300),
      description: (input.description ?? "").trim().slice(0, 1000),
      is_primary: Boolean(input.isPrimary),
      status: "ready",
      uploaded_by: gate.staff.userId,
    })
    .select("*, cms_destinations(name, slug)")
    .single();

  if (error || !data) {
    // Keep the R2 object for manual recovery; mark as orphaned if insert race/unique fails.
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(
        error,
        "Upload reached R2 but saving metadata failed. The object may need cleanup.",
      ),
    };
  }

  await gate.supabase.rpc("admin_touch_cms_media_last_upload");

  const audit = await writeMediaAuditLog(gate.supabase, "cms.media.upload", data.id, {
    object_key: objectKey,
    category,
    mime_type: input.mimeType,
    file_size: remoteSize,
  });
  if (!audit.ok) {
    return { ok: false, message: null, error: audit.error, media: mapMediaRow(data) };
  }

  revalidateMediaPaths();

  return {
    ok: true,
    message: "Media uploaded and saved to the gallery.",
    error: null,
    media: mapMediaRow(data),
  };
}

export async function updateMediaMetadataAction(input: {
  id: string;
  altText?: string;
  description?: string;
  category?: MediaCategory;
  destinationSlug?: string | null;
  contentType?: string | null;
  contentSlug?: string | null;
  contentTitle?: string | null;
  mediaRole?: MediaRole;
  isPrimary?: boolean;
  sortOrder?: number;
}): Promise<MediaActionState> {
  const gate = await requireMediaManager();
  if (!gate.ok) return { ok: false, message: null, error: gate.error };

  const rate = await enforceMediaRateLimit({
    operation: "update",
    userId: gate.staff.userId,
  });
  if (!rate.allowed) {
    return { ok: false, message: null, error: rate.errorMessage };
  }

  const idResult = parseUuid(input.id, "Media id");
  if (!idResult.ok) return { ok: false, message: null, error: idResult.error };

  const destinationSlug = input.destinationSlug?.trim()
    ? toKebabSlug(input.destinationSlug)
    : null;
  let destinationId: string | null = null;
  if (destinationSlug) {
    const { destinations } = await loadCmsDestinations(gate.supabase);
    destinationId = destinations.find((d) => d.slug === destinationSlug)?.id ?? null;
  }

  const { data, error } = await gate.supabase
    .from("cms_media_assets")
    .update({
      alt_text: (input.altText ?? "").trim().slice(0, 300),
      description: (input.description ?? "").trim().slice(0, 1000),
      category: input.category,
      destination_id: destinationId,
      destination_slug: destinationSlug,
      content_type: input.contentType?.trim() || null,
      content_slug: input.contentSlug?.trim()
        ? toKebabSlug(input.contentSlug)
        : null,
      content_title: input.contentTitle?.trim().slice(0, 200) || null,
      media_role: input.mediaRole,
      is_primary: input.isPrimary,
      sort_order: input.sortOrder,
    })
    .eq("id", idResult.data)
    .select("*, cms_destinations(name, slug)")
    .single();

  if (error || !data) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to update media metadata."),
    };
  }

  const audit = await writeMediaAuditLog(gate.supabase, "cms.media.update", data.id, {
    object_key: data.object_key,
  });
  if (!audit.ok) {
    return { ok: false, message: null, error: audit.error, media: mapMediaRow(data) };
  }

  revalidateMediaPaths();
  return {
    ok: true,
    message: "Media metadata updated.",
    error: null,
    media: mapMediaRow(data),
  };
}

export async function deleteMediaAssetsAction(input: {
  ids: string[];
  force?: boolean;
}): Promise<MediaActionState> {
  const gate = await requireMediaManager("branding");
  if (!gate.ok) return { ok: false, message: null, error: gate.error };

  const rate = await enforceMediaRateLimit({
    operation: "delete",
    userId: gate.staff.userId,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: rate.errorMessage,
    };
  }

  const ids = [...new Set(input.ids)].filter(Boolean);
  if (ids.length === 0) {
    return { ok: false, message: null, error: "No media selected." };
  }
  if (ids.length > 50) {
    return { ok: false, message: null, error: "You can delete at most 50 items at once." };
  }

  const { data: rows, error } = await gate.supabase
    .from("cms_media_assets")
    .select("*")
    .in("id", ids);

  if (error || !rows) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to load media for deletion."),
    };
  }

  if (!canManageCmsMedia(gate.staff)) {
    const nonBranding = rows.filter((row) => row.category !== "branding");
    if (nonBranding.length > 0) {
      return {
        ok: false,
        message: null,
        error: "Branding managers can only delete branding media assets.",
      };
    }
  }

  const referenced = rows.filter(
    (row) =>
      row.is_primary ||
      row.content_id ||
      (row.content_slug && row.content_slug.trim()) ||
      (row.content_title && row.content_title.trim()) ||
      row.category === "branding",
  );

  if (referenced.length > 0 && !input.force) {
    return {
      ok: false,
      message: null,
      error: `${referenced.length} selected item(s) appear to be associated with content or branding. Confirm forced deletion to proceed.`,
    };
  }

  const objectKeys = rows.map((row) => row.object_key);
  const { error: deleteError } = await gate.supabase
    .from("cms_media_assets")
    .delete()
    .in(
      "id",
      rows.map((row) => row.id),
    );

  if (deleteError) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(deleteError, "Database delete failed. R2 objects were not removed."),
    };
  }

  const r2Result = await deleteR2Objects(objectKeys);
  if (!r2Result.ok) {
    return {
      ok: true,
      message:
        "Media records were deleted from the database, but some R2 objects could not be removed automatically.",
      error: null,
      deletedIds: rows.map((row) => row.id),
    };
  }

  const audit = await writeMediaAuditLog(
    gate.supabase,
    "cms.media.delete",
    rows.map((row) => row.id).join(","),
    {
      count: rows.length,
      forced: Boolean(input.force),
      object_keys: objectKeys,
    },
  );
  if (!audit.ok) {
    return {
      ok: false,
      message: null,
      error: audit.error,
      deletedIds: rows.map((row) => row.id),
    };
  }

  revalidateMediaPaths();
  return {
    ok: true,
    message: `Deleted ${rows.length} media item(s).`,
    error: null,
    deletedIds: rows.map((row) => row.id),
  };
}

export async function reorderGalleryMediaAction(input: {
  contentType: string;
  contentSlug: string;
  orderedIds: string[];
}): Promise<MediaActionState> {
  const gate = await requireMediaManager();
  if (!gate.ok) return { ok: false, message: null, error: gate.error };

  const rate = await enforceMediaRateLimit({
    operation: "reorder",
    userId: gate.staff.userId,
  });
  if (!rate.allowed) {
    return { ok: false, message: null, error: rate.errorMessage };
  }

  const contentSlug = toKebabSlug(input.contentSlug);
  const updates = input.orderedIds.map((id, index) =>
    gate.supabase
      .from("cms_media_assets")
      .update({ sort_order: index, is_primary: index === 0 })
      .eq("id", id)
      .eq("content_type", input.contentType)
      .eq("content_slug", contentSlug),
  );

  const results = await Promise.all(updates);
  const failed = results.find((result) => result.error);
  if (failed?.error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(failed.error, "Unable to reorder gallery media."),
    };
  }

  revalidateMediaPaths();
  return { ok: true, message: "Gallery order updated.", error: null };
}
