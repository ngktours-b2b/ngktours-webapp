import {
  MEDIA_RATE_LIMIT_POLICIES,
  allowsMediaMemoryRateLimitFallback,
  mediaRateLimitErrorMessage,
  mediaRateLimitKey,
  type MediaRateLimitOperation,
} from "@/lib/media/rate-limit-policy";
import {
  enforceRateLimit,
  type RateLimitResult,
} from "@/lib/security/rate-limit-enforce";

export type MediaRateLimitResult = RateLimitResult & {
  errorMessage: string;
};

/**
 * Distributed media mutation rate limit (Upstash when configured).
 * Production: missing/unavailable Redis rejects the mutation (fail-closed).
 * Local/dev/test: falls back to process-local memory.
 */
export async function enforceMediaRateLimit(options: {
  operation: MediaRateLimitOperation;
  userId: string;
}): Promise<MediaRateLimitResult> {
  const policy = MEDIA_RATE_LIMIT_POLICIES[options.operation];
  const result = await enforceRateLimit({
    key: mediaRateLimitKey(options.operation, options.userId),
    limit: policy.limit,
    windowMs: policy.windowMs,
    fallback: allowsMediaMemoryRateLimitFallback() ? "memory" : "deny",
  });

  return {
    ...result,
    errorMessage: mediaRateLimitErrorMessage(result.backend, options.operation),
  };
}
