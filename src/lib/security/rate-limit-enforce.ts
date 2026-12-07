import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { consumeRateLimit as consumeInMemoryRateLimit } from "@/lib/security/rate-limit-memory";

export type RateLimitFallbackMode = "memory" | "deny";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterMs: number;
  backend: "upstash" | "memory" | "unavailable";
};

/** @deprecated Prefer RateLimitResult — kept for existing auth call sites. */
export type AuthRateLimitResult = RateLimitResult;

type SlidingWindowOptions = {
  /** Unique key, e.g. `auth:login:ip:1.2.3.4` or `media-presign:<userId>` */
  key: string;
  /** Max requests inside the window */
  limit: number;
  /** Window length in milliseconds */
  windowMs: number;
  /**
   * When Upstash is missing or errors:
   * - `memory` (default): process-local fallback (auth / local-dev)
   * - `deny`: reject as unavailable (production media mutations)
   */
  fallback?: RateLimitFallbackMode;
};

type UpstashLimitResult = {
  success: boolean;
  reset: number;
};

type UpstashLimiterForTests = (
  key: string,
  limit: number,
  windowMs: number,
) => Promise<UpstashLimitResult>;

let redisClient: Redis | null | undefined;
const upstashLimiters = new Map<string, Ratelimit>();
let upstashErrorForTests: Error | null = null;
let upstashLimiterForTests: UpstashLimiterForTests | null = null;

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

function memoryResult(options: SlidingWindowOptions): RateLimitResult {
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

function unavailableResult(): RateLimitResult {
  return {
    allowed: false,
    retryAfterMs: 0,
    backend: "unavailable",
  };
}

async function consumeUpstashLimit(
  options: SlidingWindowOptions,
): Promise<UpstashLimitResult> {
  if (upstashErrorForTests) {
    throw upstashErrorForTests;
  }

  if (upstashLimiterForTests) {
    return upstashLimiterForTests(options.key, options.limit, options.windowMs);
  }

  const limiter = getUpstashLimiter(options.limit, options.windowMs);
  if (!limiter) {
    throw new Error("Upstash limiter is not configured");
  }

  return limiter.limit(options.key);
}

function hasDistributedLimiter(): boolean {
  return Boolean(upstashLimiterForTests) || getUpstashRedis() !== null;
}

/**
 * Sliding-window rate limit.
 * Uses Upstash Redis when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set.
 * Default fallback is process-local memory (auth / local-dev). Pass `fallback: "deny"`
 * for production media mutations that must not proceed unprotected.
 */
export async function enforceRateLimit(
  options: SlidingWindowOptions,
): Promise<RateLimitResult> {
  const fallback: RateLimitFallbackMode = options.fallback ?? "memory";

  if (hasDistributedLimiter()) {
    try {
      const result = await consumeUpstashLimit(options);
      const retryAfterMs = result.success
        ? 0
        : Math.max(0, result.reset - Date.now());
      return {
        allowed: result.success,
        retryAfterMs,
        backend: "upstash",
      };
    } catch {
      if (fallback === "deny") {
        return unavailableResult();
      }
      return memoryResult(options);
    }
  }

  if (fallback === "deny") {
    return unavailableResult();
  }

  return memoryResult(options);
}

/** Clears cached Redis/limiter clients. For automated tests only. */
export function resetRateLimitClientsForTests(): void {
  redisClient = undefined;
  upstashLimiters.clear();
  upstashErrorForTests = null;
  upstashLimiterForTests = null;
}

/**
 * Forces the next Upstash `limit()` path to throw (still requires Upstash env
 * unless a test limiter is installed).
 * For automated tests only — never use in application code.
 */
export function setUpstashErrorForTests(error: Error | null): void {
  upstashErrorForTests = error;
}

/**
 * Replaces the live Upstash `limit()` implementation with an in-process stand-in.
 * For automated tests only — never use in application code.
 */
export function setUpstashLimiterForTests(
  limiter: UpstashLimiterForTests | null,
): void {
  upstashLimiterForTests = limiter;
}
