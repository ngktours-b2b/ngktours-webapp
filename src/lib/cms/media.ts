import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getR2RuntimeConfig, maskAccessKeyId } from "@/lib/media/r2-config";
import { buildPublicMediaUrl } from "@/lib/media/media-url";
import {
  DEFAULT_ALLOWED_MEDIA_MIME_TYPES,
  DEFAULT_MAX_UPLOAD_BYTES,
  MEDIA_CATEGORIES,
  MEDIA_KINDS,
  MEDIA_ROLES,
  MEDIA_SORT_OPTIONS,
  MEDIA_STATUSES,
  type CmsDestination,
  type MediaAsset,
  type MediaCategory,
  type MediaKind,
  type MediaLibraryStats,
  type MediaListFilters,
  type MediaListResult,
  type MediaRole,
  type MediaSortOption,
  type MediaStatus,
  type MediaStorageEnvStatus,
  type MediaStorageOperationalSettings,
} from "@/types/media";
import {
  emptyMediaLibraryStats,
  mapMediaLibraryStatsPayload,
} from "@/lib/cms/media-stats";
import type { Database, PublicTables } from "@/types/database.types";

type MediaRow = PublicTables<"cms_media_assets"> & {
  cms_destinations?: { name: string; slug: string } | null;
};

function isMediaCategory(value: string): value is MediaCategory {
  return (MEDIA_CATEGORIES as readonly string[]).includes(value);
}

function isMediaRole(value: string): value is MediaRole {
  return (MEDIA_ROLES as readonly string[]).includes(value);
}

function isMediaKind(value: string): value is MediaKind {
  return (MEDIA_KINDS as readonly string[]).includes(value);
}

function isMediaStatus(value: string): value is MediaStatus {
  return (MEDIA_STATUSES as readonly string[]).includes(value);
}

function isMediaSort(value: string): value is MediaSortOption {
  return (MEDIA_SORT_OPTIONS as readonly string[]).includes(value);
}

function getPublicBase(): string {
  const config = getR2RuntimeConfig();
  return config.ok ? config.config.publicUrl : "";
}

function isReferencedAsset(row: MediaRow): boolean {
  return Boolean(
    row.is_primary ||
      row.content_id ||
      (row.content_slug && row.content_slug.trim()) ||
      (row.content_title && row.content_title.trim()) ||
      row.category === "branding",
  );
}

export function mapMediaRow(row: MediaRow, publicBase = getPublicBase()): MediaAsset {
  const category = isMediaCategory(row.category) ? row.category : "other";
  const mediaRole = isMediaRole(row.media_role) ? row.media_role : "other";
  const mediaKind = isMediaKind(row.media_kind) ? row.media_kind : "other";
  const status = isMediaStatus(row.status) ? row.status : "ready";

  return {
    id: row.id,
    bucketName: row.bucket_name,
    objectKey: row.object_key,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    mediaKind,
    fileSize: Number(row.file_size),
    width: row.width,
    height: row.height,
    category,
    destinationId: row.destination_id,
    destinationSlug: row.destination_slug,
    destinationName: row.cms_destinations?.name ?? null,
    contentType: row.content_type,
    contentId: row.content_id,
    contentSlug: row.content_slug,
    contentTitle: row.content_title,
    mediaRole,
    altText: row.alt_text,
    description: row.description,
    sortOrder: row.sort_order,
    isPrimary: row.is_primary,
    status,
    uploadedBy: row.uploaded_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publicUrl: buildPublicMediaUrl(row.object_key, publicBase),
    isReferenced: isReferencedAsset(row),
  };
}

export function getMediaStorageEnvStatus(): MediaStorageEnvStatus {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secret = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || "ngk-media";
  const publicUrl = process.env.R2_PUBLIC_URL?.trim() || null;
  const endpointExplicit = process.env.R2_ENDPOINT?.trim() || "";
  const endpoint =
    endpointExplicit ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : null);

  const configured = Boolean(
    accountId && accessKeyId && secret && bucketName && publicUrl && endpoint,
  );

  return {
    provider: "Cloudflare R2",
    configured,
    accountIdConfigured: Boolean(accountId),
    accessKeyIdConfigured: Boolean(accessKeyId),
    secretAccessKeyConfigured: Boolean(secret),
    bucketName: bucketName || null,
    endpoint,
    publicUrl,
    defaultVisibility: "public",
    maskedAccessKeyId: maskAccessKeyId(accessKeyId || null),
  };
}

export async function loadMediaStorageSettings(
  supabase: SupabaseClient<Database>,
): Promise<{
  settings: MediaStorageOperationalSettings;
  migrationPending: boolean;
}> {
  const defaults: MediaStorageOperationalSettings = {
    maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
    allowedMimeTypes: [...DEFAULT_ALLOWED_MEDIA_MIME_TYPES],
    lastConnectionTestAt: null,
    lastConnectionTestOk: null,
    lastConnectionTestMessage: null,
    lastUploadAt: null,
    updatedAt: null,
  };

  const { data, error } = await supabase
    .from("cms_media_storage_settings")
    .select(
      "max_upload_bytes, allowed_mime_types, last_connection_test_at, last_connection_test_ok, last_connection_test_message, last_upload_at, updated_at",
    )
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return { settings: defaults, migrationPending: true };
  }

  return {
    settings: {
      maxUploadBytes: data.max_upload_bytes,
      allowedMimeTypes:
        data.allowed_mime_types?.length > 0
          ? data.allowed_mime_types
          : [...DEFAULT_ALLOWED_MEDIA_MIME_TYPES],
      lastConnectionTestAt: data.last_connection_test_at,
      lastConnectionTestOk: data.last_connection_test_ok,
      lastConnectionTestMessage: data.last_connection_test_message,
      lastUploadAt: data.last_upload_at,
      updatedAt: data.updated_at,
    },
    migrationPending: false,
  };
}

function mapDestinationRows(
  rows: Array<{
    id: string;
    slug: string;
    name: string;
    country_code: string;
    is_active: boolean;
    sort_order: number;
  }>,
): CmsDestination[] {
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    countryCode: row.country_code,
    isActive: row.is_active,
    sortOrder: row.sort_order,
  }));
}

/** Active destinations only — safe for media gallery / public filter lists. */
export async function loadCmsDestinations(
  supabase: SupabaseClient<Database>,
): Promise<{ destinations: CmsDestination[]; migrationPending: boolean }> {
  const { data, error } = await supabase
    .from("cms_destinations")
    .select("id, slug, name, country_code, is_active, sort_order")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    return { destinations: [], migrationPending: true };
  }

  return {
    destinations: mapDestinationRows(data ?? []),
    migrationPending: false,
  };
}

/**
 * All destinations visible to the caller under RLS.
 * Inactive rows require super admin or cms.destinations.manage.
 */
export async function loadAllCmsDestinations(
  supabase: SupabaseClient<Database>,
): Promise<{ destinations: CmsDestination[]; migrationPending: boolean }> {
  const { data, error } = await supabase
    .from("cms_destinations")
    .select("id, slug, name, country_code, is_active, sort_order")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    return { destinations: [], migrationPending: true };
  }

  return {
    destinations: mapDestinationRows(data ?? []),
    migrationPending: false,
  };
}

export async function loadMediaLibraryStats(
  supabase: SupabaseClient<Database>,
): Promise<{ stats: MediaLibraryStats; migrationPending: boolean }> {
  const empty = emptyMediaLibraryStats();

  // Aggregate in PostgreSQL — never pull every ready asset into Node.
  const { data, error } = await supabase.rpc("admin_get_cms_media_library_stats");

  if (error) {
    return { stats: empty, migrationPending: true };
  }

  return {
    stats: mapMediaLibraryStatsPayload(data),
    migrationPending: false,
  };
}

export async function listMediaAssets(
  supabase: SupabaseClient<Database>,
  filters: MediaListFilters = {},
): Promise<{ result: MediaListResult; migrationPending: boolean }> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 24));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const sort = filters.sort && isMediaSort(filters.sort) ? filters.sort : "newest";

  let query = supabase
    .from("cms_media_assets")
    .select(
      "*, cms_destinations(name, slug)",
      { count: "exact" },
    )
    .eq("status", "ready");

  if (filters.category && filters.category !== "all" && isMediaCategory(filters.category)) {
    query = query.eq("category", filters.category);
  }

  if (filters.destinationSlug && filters.destinationSlug !== "all") {
    query = query.eq("destination_slug", filters.destinationSlug);
  }

  if (filters.mediaKind && filters.mediaKind !== "all" && isMediaKind(filters.mediaKind)) {
    query = query.eq("media_kind", filters.mediaKind);
  }

  if (filters.mimeType) {
    query = query.eq("mime_type", filters.mimeType);
  }

  if (filters.uploadedAfter) {
    query = query.gte("created_at", filters.uploadedAfter);
  }

  if (filters.uploadedBefore) {
    query = query.lte("created_at", filters.uploadedBefore);
  }

  if (typeof filters.minFileSize === "number") {
    query = query.gte("file_size", filters.minFileSize);
  }

  if (typeof filters.maxFileSize === "number") {
    query = query.lte("file_size", filters.maxFileSize);
  }

  if (filters.associatedOnly) {
    query = query.or(
      "is_primary.eq.true,content_id.not.is.null,and(content_slug.not.is.null,content_slug.neq.),category.eq.branding",
    );
  }

  if (filters.unusedOnly) {
    query = query
      .eq("is_primary", false)
      .is("content_id", null)
      .is("content_slug", null)
      .neq("category", "branding");
  }

  const search = filters.search?.trim();
  if (search) {
    const escaped = search.replace(/[%_,]/g, "");
    query = query.or(
      `original_filename.ilike.%${escaped}%,content_title.ilike.%${escaped}%,alt_text.ilike.%${escaped}%,object_key.ilike.%${escaped}%`,
    );
  }

  switch (sort) {
    case "oldest":
      query = query.order("created_at", { ascending: true });
      break;
    case "filename_asc":
      query = query.order("original_filename", { ascending: true });
      break;
    case "filename_desc":
      query = query.order("original_filename", { ascending: false });
      break;
    case "size_asc":
      query = query.order("file_size", { ascending: true });
      break;
    case "size_desc":
      query = query.order("file_size", { ascending: false });
      break;
    case "newest":
    default:
      query = query.order("created_at", { ascending: false });
      break;
  }

  const { data, error, count } = await query.range(from, to);

  if (error) {
    return {
      result: { items: [], total: 0, page, pageSize, totalPages: 0 },
      migrationPending: true,
    };
  }

  const total = count ?? 0;
  const publicBase = getPublicBase();

  return {
    result: {
      items: ((data ?? []) as MediaRow[]).map((row) => mapMediaRow(row, publicBase)),
      total,
      page,
      pageSize,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    },
    migrationPending: false,
  };
}

export async function getMediaAssetById(
  supabase: SupabaseClient<Database>,
  id: string,
): Promise<MediaAsset | null> {
  const { data, error } = await supabase
    .from("cms_media_assets")
    .select("*, cms_destinations(name, slug)")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;
  return mapMediaRow(data as MediaRow);
}

export async function findMediaByFilenameCategory(
  supabase: SupabaseClient<Database>,
  originalFilename: string,
  category: MediaCategory,
  destinationSlug?: string | null,
  contentSlug?: string | null,
): Promise<MediaAsset | null> {
  let query = supabase
    .from("cms_media_assets")
    .select("*, cms_destinations(name, slug)")
    .eq("original_filename", originalFilename)
    .eq("category", category)
    .eq("status", "ready")
    .limit(1);

  if (destinationSlug) {
    query = query.eq("destination_slug", destinationSlug);
  }
  if (contentSlug) {
    query = query.eq("content_slug", contentSlug);
  }

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  return mapMediaRow(data as MediaRow);
}

export async function findMediaByObjectKey(
  supabase: SupabaseClient<Database>,
  objectKey: string,
): Promise<MediaAsset | null> {
  const key = objectKey.trim();
  if (!key) return null;

  const { data, error } = await supabase
    .from("cms_media_assets")
    .select("*, cms_destinations(name, slug)")
    .eq("object_key", key)
    .maybeSingle();

  if (error || !data) return null;
  return mapMediaRow(data as MediaRow);
}
