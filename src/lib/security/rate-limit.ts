import "server-only";

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { consumeRateLimit as consumeInMemoryRateLimit } from "@/lib/security/rate-limit-memory";

export {
  authRateLimitMessage,
  clientIpFromHeaders,
} from "@/lib/security/rate-limit-format";

export type AuthRateLimitResult = {
  allowed: boolean;
  retryAfterMs: number;
  backend: "upstash" | "memory";
};

type SlidingWindowOptions = {
  /** Unique key, e.g. `auth:login:ip:1.2.3.4` */
  key: string;
  /** Max requests inside the window */
  limit: number;
  /** Window length in milliseconds */
  windowMs: number;
};

let redisClient: Redis | null | undefined;
const upstashLimiters = new Map<string, Ratelimit>();

function getUpstashRedis(): Redis | null {
  if (redisClient !== undefined) {
    return redisClient;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    redisClient = null;
    return null;
  }

  redisClient = new Redis({ url, token });
  return redisClient;
}

function windowToDuration(windowMs: number): `${number} s` | `${number} m` {
  if (windowMs % 60_000 === 0) {
    return `${windowMs / 60_000} m`;
  }
  return `${Math.max(1, Math.ceil(windowMs / 1000))} s`;
}

function getUpstashLimiter(limit: number, windowMs: number): Ratelimit | null {
  const redis = getUpstashRedis();
  if (!redis) return null;

  const cacheKey = `${limit}:${windowMs}`;
  const existing = upstashLimiters.get(cacheKey);
  if (existing) return existing;

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, windowToDuration(windowMs)),
    prefix: "ngk:rl",
    analytics: false,
  });
  upstashLimiters.set(cacheKey, limiter);
  return limiter;
}

/**
 * Distributed sliding-window rate limit (Upstash Redis when configured).
 * Falls back to process-local memory for local/dev when Upstash env is absent.
 */
export async function enforceRateLimit(
  options: SlidingWindowOptions,
): Promise<AuthRateLimitResult> {
  const limiter = getUpstashLimiter(options.limit, options.windowMs);
  if (limiter) {
    const result = await limiter.limit(options.key);
    const retryAfterMs = result.success
      ? 0
      : Math.max(0, result.reset - Date.now());
    return {
      allowed: result.success,
      retryAfterMs,
      backend: "upstash",
    };
  }

  const memory = consumeInMemoryRateLimit({
    key: options.key,
    limit: options.limit,
    windowMs: options.windowMs,
  });
  return {
    allowed: memory.allowed,
    retryAfterMs: memory.retryAfterMs,
    backend: "memory",
  };
}
