import "server-only";

import { Redis } from "@upstash/redis";
import { getOptionalUpstashEnv } from "@/lib/env";
import type { VerifiedStaffContext } from "@/types/rbac";
import type {
  UpstashConnectionTestResult,
  UpstashEnvStatus,
} from "@/types/upstash";

export type { UpstashConnectionTestResult, UpstashEnvStatus };

export function canManageUpstashSettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  // Match Database settings: elevated operators can access before/without a
  // freshly seeded cms.upstash.manage row (common on Vercel until patch apply).
  if (staff.roleSlugs.includes("super_admin")) return true;
  if (staff.roleSlugs.includes("admin")) return true;
  return staff.permissions.includes("cms.upstash.manage");
}

function safeHostFromUrl(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    return new URL(raw.trim()).host || null;
  } catch {
    return null;
  }
}

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error) || !error.message.trim()) {
    return "Upstash Redis connection test failed.";
  }
  // Never echo tokens or full connection strings from provider errors.
  const trimmed = error.message.replace(/\s+/g, " ").trim().slice(0, 240);
  if (/token|password|authorization|bearer/i.test(trimmed)) {
    return "Upstash Redis rejected the request. Check UPSTASH_REDIS_REST_TOKEN.";
  }
  return trimmed;
}

export function getUpstashEnvStatus(): UpstashEnvStatus {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  return {
    configured: Boolean(url && token),
    restUrlConfigured: Boolean(url),
    restTokenConfigured: Boolean(token),
    restUrlHost: safeHostFromUrl(url),
  };
}

/**
 * Live PING + short write/read/delete probe against Upstash Redis REST.
 * Credentials stay server-side; responses never include secrets.
 */
export async function testUpstashConnection(): Promise<UpstashConnectionTestResult> {
  const testedAt = new Date().toISOString();
  const env = getOptionalUpstashEnv();
  if (!env) {
    return {
      ok: false,
      testedAt,
      message:
        "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not configured in this runtime.",
      pingOk: false,
      readWriteOk: false,
      latencyMs: null,
    };
  }

  const started = Date.now();
  try {
    const redis = new Redis({
      url: env.redisRestUrl,
      token: env.redisRestToken,
    });

    const pong = await redis.ping();
    const pingOk =
      pong === "PONG" ||
      pong === "pong" ||
      (typeof pong === "string" && pong.toUpperCase() === "PONG");

    if (!pingOk) {
      return {
        ok: false,
        testedAt,
        message: "Upstash Redis PING did not return PONG.",
        pingOk: false,
        readWriteOk: false,
        latencyMs: Date.now() - started,
      };
    }

    const key = `ngk:health:cms:${Date.now()}`;
    await redis.set(key, "ok", { ex: 30 });
    const value = await redis.get<string>(key);
    await redis.del(key);
    const readWriteOk = value === "ok";

    if (!readWriteOk) {
      return {
        ok: false,
        testedAt,
        message:
          "Upstash Redis PING succeeded, but the short write/read check failed.",
        pingOk: true,
        readWriteOk: false,
        latencyMs: Date.now() - started,
      };
    }

    return {
      ok: true,
      testedAt,
      message:
        "Upstash Redis is reachable. PING and a short write/read check succeeded.",
      pingOk: true,
      readWriteOk: true,
      latencyMs: Date.now() - started,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      testedAt,
      message: safeErrorMessage(error),
      pingOk: false,
      readWriteOk: false,
      latencyMs: Date.now() - started,
    };
  }
}
