type RateBucket = {
  timestamps: number[];
};

const buckets = new Map<string, RateBucket>();

/**
 * Process-local sliding-window limiter.
 * Used as Upstash fallback for auth and for CMS media limits in local/dev/test only.
 * Production media mutations must use Upstash via `enforceMediaRateLimit` (fail-closed).
 */
export function consumeRateLimit(options: {
  key: string;
  limit: number;
  windowMs: number;
}): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const windowStart = now - options.windowMs;
  const existing = buckets.get(options.key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => ts > windowStart);

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    buckets.set(options.key, { timestamps: recent });
    return {
      allowed: false,
      retryAfterMs: Math.max(0, oldest + options.windowMs - now),
    };
  }

  recent.push(now);
  buckets.set(options.key, { timestamps: recent });
  return { allowed: true, retryAfterMs: 0 };
}
