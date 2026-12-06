import "server-only";

/**
 * CMS media mutation rate limiting.
 * Application code should use `enforceMediaRateLimit`.
 *
 * `consumeRateLimit` remains re-exported for legacy non-media callers that still
 * import this module (SMTP / login MFA) — those paths are intentionally unchanged.
 */
export { consumeRateLimit } from "@/lib/security/rate-limit-memory";

export {
  enforceMediaRateLimit,
  type MediaRateLimitResult,
} from "@/lib/media/rate-limit-enforce";

export {
  MEDIA_RATE_LIMIT_POLICIES,
  MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE,
  allowsMediaMemoryRateLimitFallback,
  mediaRateLimitErrorMessage,
  mediaRateLimitKey,
  type MediaRateLimitOperation,
  type MediaRateLimitPolicy,
} from "@/lib/media/rate-limit-policy";
