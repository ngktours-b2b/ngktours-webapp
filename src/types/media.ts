import type { DestinationType } from "@/types/tours-master";
import type { TranslationMap } from "@/types/translations";

export const MEDIA_CATEGORIES = [
  "branding",
  "tours",
  "hotels",
  "transfers",
  "packages",
  "destinations",
  "banners",
  "other",
] as const;

export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const MEDIA_ROLES = [
  "cover",
  "gallery",
  "thumbnail",
  "hero",
  "logo",
  "banner",
  "vehicle",
  "icon",
  "favicon",
  "mark",
  "other",
] as const;

export type MediaRole = (typeof MEDIA_ROLES)[number];

export const MEDIA_KINDS = ["image", "video", "document", "other"] as const;

export type MediaKind = (typeof MEDIA_KINDS)[number];

export const MEDIA_STATUSES = ["pending", "ready", "orphaned", "failed"] as const;

export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const DEFAULT_ALLOWED_MEDIA_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
] as const;

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const MEDIA_SORT_OPTIONS = [
  "newest",
  "oldest",
  "filename_asc",
  "filename_desc",
  "size_asc",
  "size_desc",
] as const;

export type MediaSortOption = (typeof MEDIA_SORT_OPTIONS)[number];

export type CmsDestination = {
  id: string;
  slug: string;
  name: string;
  countryCode: string;
  isActive: boolean;
  sortOrder: number;
  parentId?: string | null;
  destinationType?: DestinationType;
  translations?: TranslationMap;
  coverMediaAssetId?: string | null;
};

export type MediaAsset = {
  id: string;
  bucketName: string;
  objectKey: string;
  originalFilename: string;
  mimeType: string;
  mediaKind: MediaKind;
  fileSize: number;
  width: number | null;
  height: number | null;
  category: MediaCategory;
  destinationId: string | null;
  destinationSlug: string | null;
  destinationName: string | null;
  contentType: string | null;
  contentId: string | null;
  contentSlug: string | null;
  contentTitle: string | null;
  mediaRole: MediaRole;
  altText: string;
  description: string;
  sortOrder: number;
  isPrimary: boolean;
  status: MediaStatus;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
  publicUrl: string;
  isReferenced: boolean;
};

export type MediaStorageOperationalSettings = {
  maxUploadBytes: number;
  allowedMimeTypes: string[];
  lastConnectionTestAt: string | null;
  lastConnectionTestOk: boolean | null;
  lastConnectionTestMessage: string | null;
  lastUploadAt: string | null;
  updatedAt: string | null;
};

export type MediaStorageEnvStatus = {
  provider: "Cloudflare R2";
  configured: boolean;
  accountIdConfigured: boolean;
  accessKeyIdConfigured: boolean;
  secretAccessKeyConfigured: boolean;
  bucketName: string | null;
  endpoint: string | null;
  publicUrl: string | null;
  defaultVisibility: "public";
  maskedAccessKeyId: string | null;
};

export type MediaLibraryStats = {
  totalRecords: number;
  totalBytes: number;
  imageCount: number;
  /** Counts grouped by media_kind (from DB aggregation). */
  countsByKind: Partial<Record<MediaKind, number>>;
  source: "database_metadata";
};

export type MediaListFilters = {
  category?: MediaCategory | "all";
  destinationSlug?: string | "all";
  mediaKind?: MediaKind | "all";
  mimeType?: string;
  search?: string;
  associatedOnly?: boolean;
  unusedOnly?: boolean;
  uploadedAfter?: string;
  uploadedBefore?: string;
  minFileSize?: number;
  maxFileSize?: number;
  sort?: MediaSortOption;
  page?: number;
  pageSize?: number;
};

export type MediaListResult = {
  items: MediaAsset[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type PresignUploadInput = {
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  category: MediaCategory;
  destinationSlug?: string | null;
  contentType?: string | null;
  contentId?: string | null;
  contentSlug?: string | null;
  contentTitle?: string | null;
  mediaRole?: MediaRole;
  altText?: string;
  description?: string;
  width?: number | null;
  height?: number | null;
  isPrimary?: boolean;
};

export type PresignUploadResult = {
  uploadUrl: string;
  objectKey: string;
  bucketName: string;
  publicUrl: string;
  expiresInSeconds: number;
  requiredHeaders: Record<string, string>;
};

export type ConfirmUploadInput = {
  objectKey: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  category: MediaCategory;
  destinationSlug?: string | null;
  contentType?: string | null;
  contentId?: string | null;
  contentSlug?: string | null;
  contentTitle?: string | null;
  mediaRole?: MediaRole;
  altText?: string;
  description?: string;
  width?: number | null;
  height?: number | null;
  isPrimary?: boolean;
  replaceMediaId?: string | null;
};
