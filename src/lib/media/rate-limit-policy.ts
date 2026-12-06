/**
 * CMS media mutation rate-limit policy (thresholds, keys, fallback rules).
 * Pure helpers — safe to import from automated tests without `server-only`.
 */

export type MediaRateLimitOperation =
  | "presign"
  | "confirm"
  | "delete"
  | "update"
  | "reorder"
  | "storage-test"
  | "storage-settings"
  | "branding-upload"
  | "branding-clear";

export type MediaRateLimitPolicy = {
  /** Redis / memory key prefix (no PII beyond opaque user UUID). */
  keyPrefix: string;
  limit: number;
  windowMs: number;
  /** User-facing message when the sliding window is exceeded. */
  exceededMessage: string;
};

/**
 * Existing thresholds preserved for ops that already had limits.
 * New ops (update / reorder / branding / storage-settings) use conservative
 * per-user windows that still allow multi-image CMS workflows.
 */
export const MEDIA_RATE_LIMIT_POLICIES: Record<
  MediaRateLimitOperation,
  MediaRateLimitPolicy
> = {
  presign: {
    keyPrefix: "media-presign",
    limit: 30,
    windowMs: 60_000,
    exceededMessage: "Upload rate limit reached. Please wait and try again.",
  },
  confirm: {
    keyPrefix: "media-confirm",
    limit: 40,
    windowMs: 60_000,
    exceededMessage:
      "Too many upload confirmations. Please wait and try again.",
  },
  delete: {
    keyPrefix: "media-delete",
    limit: 20,
    windowMs: 60_000,
    exceededMessage: "Delete rate limit reached. Please wait and try again.",
  },
  update: {
    keyPrefix: "media-update",
    limit: 60,
    windowMs: 60_000,
    exceededMessage:
      "Too many media metadata updates. Please wait and try again.",
  },
  reorder: {
    keyPrefix: "media-reorder",
    limit: 30,
    windowMs: 60_000,
    exceededMessage: "Too many gallery reorder requests. Please wait and try again.",
  },
  "storage-test": {
    keyPrefix: "media-storage-test",
    limit: 10,
    windowMs: 60_000,
    exceededMessage:
      "Too many connection tests. Please wait a moment and try again.",
  },
  "storage-settings": {
    keyPrefix: "media-storage-settings",
    limit: 10,
    windowMs: 60_000,
    exceededMessage:
      "Too many storage settings changes. Please wait and try again.",
  },
  "branding-upload": {
    keyPrefix: "media-branding-upload",
    limit: 20,
    windowMs: 60_000,
    exceededMessage:
      "Logo upload rate limit reached. Please wait and try again.",
  },
  "branding-clear": {
    keyPrefix: "media-branding-clear",
    limit: 20,
    windowMs: 60_000,
    exceededMessage:
      "Too many branding logo clear requests. Please wait and try again.",
  },
};

/** Controlled response when distributed limiting cannot be enforced in production. */
export const MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE =
  "Media operations are temporarily unavailable. Please try again shortly.";

/**
 * Local/dev and automated tests may use process-local memory.
 * Production (`NODE_ENV === "production"`, including Vercel) must not.
 */
export function allowsMediaMemoryRateLimitFallback(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv !== "production";
}

/** Stable per-user key — userId is an opaque UUID, never tokens or emails. */
export function mediaRateLimitKey(
  operation: MediaRateLimitOperation,
  userId: string,
): string {
  const policy = MEDIA_RATE_LIMIT_POLICIES[operation];
  return `${policy.keyPrefix}:${userId}`;
}

export function mediaRateLimitErrorMessage(
  backend: "upstash" | "memory" | "unavailable",
  operation: MediaRateLimitOperation,
): string {
  if (backend === "unavailable") {
    return MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE;
  }
  return MEDIA_RATE_LIMIT_POLICIES[operation].exceededMessage;
}
