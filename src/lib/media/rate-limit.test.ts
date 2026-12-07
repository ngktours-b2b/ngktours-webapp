import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  MEDIA_RATE_LIMIT_POLICIES,
  MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE,
  allowsMediaMemoryRateLimitFallback,
  mediaRateLimitErrorMessage,
  mediaRateLimitKey,
  type MediaRateLimitOperation,
} from "@/lib/media/rate-limit-policy";
import { enforceMediaRateLimit } from "@/lib/media/rate-limit-enforce";
import { canManageCmsMedia, canManageMediaStorageSettings } from "@/lib/media/permissions";
import {
  enforceRateLimit,
  resetRateLimitClientsForTests,
  setUpstashErrorForTests,
  setUpstashLimiterForTests,
} from "@/lib/security/rate-limit-enforce";
import type { VerifiedStaffContext } from "@/types/rbac";

const repoRoot = process.cwd();

function readSrc(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function clearUpstashEnv(): void {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
}

afterEach(() => {
  clearUpstashEnv();
  resetRateLimitClientsForTests();
});

describe("media rate-limit policy", () => {
  it("allows memory fallback outside production", () => {
    assert.equal(allowsMediaMemoryRateLimitFallback("development"), true);
    assert.equal(allowsMediaMemoryRateLimitFallback("test"), true);
    assert.equal(allowsMediaMemoryRateLimitFallback(undefined), true);
    assert.equal(allowsMediaMemoryRateLimitFallback("production"), false);
  });

  it("builds stable per-user keys without secrets", () => {
    assert.equal(
      mediaRateLimitKey("presign", "11111111-1111-1111-1111-111111111111"),
      "media-presign:11111111-1111-1111-1111-111111111111",
    );
    assert.equal(
      mediaRateLimitKey("confirm", "22222222-2222-2222-2222-222222222222"),
      "media-confirm:22222222-2222-2222-2222-222222222222",
    );
  });

  it("returns unavailable messaging for fail-closed backend", () => {
    assert.equal(
      mediaRateLimitErrorMessage("unavailable", "presign"),
      MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE,
    );
    assert.equal(
      mediaRateLimitErrorMessage("memory", "presign"),
      MEDIA_RATE_LIMIT_POLICIES.presign.exceededMessage,
    );
  });

  it("preserves existing thresholds for legacy media ops", () => {
    assert.equal(MEDIA_RATE_LIMIT_POLICIES.presign.limit, 30);
    assert.equal(MEDIA_RATE_LIMIT_POLICIES.confirm.limit, 40);
    assert.equal(MEDIA_RATE_LIMIT_POLICIES.delete.limit, 20);
    assert.equal(MEDIA_RATE_LIMIT_POLICIES["storage-test"].limit, 10);
    assert.equal(MEDIA_RATE_LIMIT_POLICIES.presign.windowMs, 60_000);
  });
});

describe("enforceMediaRateLimit (local/dev memory path)", () => {
  it("allows requests under the configured limit then rejects", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const userId = `user-a-${Date.now()}-${Math.random()}`;

    const first = await enforceMediaRateLimit({ operation: "storage-test", userId });
    const second = await enforceMediaRateLimit({
      operation: "storage-test",
      userId,
    });
    assert.equal(first.allowed, true);
    assert.equal(first.backend, "memory");
    assert.equal(second.allowed, true);

    // Use a dedicated tiny window to assert reject-after-limit without burning the real policy.
    const tinyKey = `media-test-tiny:${userId}`;
    const a = await enforceRateLimit({
      key: tinyKey,
      limit: 2,
      windowMs: 60_000,
      fallback: "memory",
    });
    const b = await enforceRateLimit({
      key: tinyKey,
      limit: 2,
      windowMs: 60_000,
      fallback: "memory",
    });
    const c = await enforceRateLimit({
      key: tinyKey,
      limit: 2,
      windowMs: 60_000,
      fallback: "memory",
    });

    assert.equal(a.allowed, true);
    assert.equal(b.allowed, true);
    assert.equal(c.allowed, false);
    assert.ok(c.retryAfterMs > 0);
  });

  it("isolates limits between authenticated users", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const stamp = `${Date.now()}-${Math.random()}`;
    const userA = `user-a-${stamp}`;
    const userB = `user-b-${stamp}`;
    const limit = 2;
    const windowMs = 60_000;

    const a1 = await enforceRateLimit({
      key: mediaRateLimitKey("presign", userA),
      limit,
      windowMs,
      fallback: "memory",
    });
    const a2 = await enforceRateLimit({
      key: mediaRateLimitKey("presign", userA),
      limit,
      windowMs,
      fallback: "memory",
    });
    const a3 = await enforceRateLimit({
      key: mediaRateLimitKey("presign", userA),
      limit,
      windowMs,
      fallback: "memory",
    });
    const b1 = await enforceRateLimit({
      key: mediaRateLimitKey("presign", userB),
      limit,
      windowMs,
      fallback: "memory",
    });

    assert.equal(a1.allowed, true);
    assert.equal(a2.allowed, true);
    assert.equal(a3.allowed, false);
    assert.equal(b1.allowed, true);
  });

  it("uses distinct keys per media operation", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const userId = `user-ops-${Date.now()}-${Math.random()}`;
    const limit = 1;
    const windowMs = 60_000;
    const operations: MediaRateLimitOperation[] = [
      "presign",
      "confirm",
      "delete",
      "update",
      "reorder",
      "storage-test",
      "storage-settings",
      "branding-upload",
      "branding-clear",
    ];

    for (const operation of operations) {
      const first = await enforceRateLimit({
        key: mediaRateLimitKey(operation, userId),
        limit,
        windowMs,
        fallback: "memory",
      });
      const second = await enforceRateLimit({
        key: mediaRateLimitKey(operation, userId),
        limit,
        windowMs,
        fallback: "memory",
      });
      assert.equal(first.allowed, true, `${operation} first`);
      assert.equal(second.allowed, false, `${operation} second`);
    }
  });
});

describe("production fail-closed behaviour", () => {
  it("denies when Upstash is missing in production (no memory fallback)", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();

    const result = await enforceRateLimit({
      key: `media-presign:prod-missing-${Date.now()}`,
      limit: 30,
      windowMs: 60_000,
      fallback: "deny",
    });

    assert.equal(result.allowed, false);
    assert.equal(result.backend, "unavailable");
  });

  it("denies when Upstash throws in deny mode (no unprotected mutation)", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
    resetRateLimitClientsForTests();
    setUpstashErrorForTests(new Error("simulated redis failure"));

    const result = await enforceRateLimit({
      key: `media-confirm:prod-fail-${Date.now()}`,
      limit: 40,
      windowMs: 60_000,
      fallback: "deny",
    });

    assert.equal(result.allowed, false);
    assert.equal(result.backend, "unavailable");
  });

  it("still allows memory fallback for auth-style default when Upstash is missing", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();

    const result = await enforceRateLimit({
      key: `auth:login:ip:test-${Date.now()}`,
      limit: 5,
      windowMs: 60_000,
    });

    assert.equal(result.allowed, true);
    assert.equal(result.backend, "memory");
  });

  it("enforceMediaRateLimit fails closed when NODE_ENV is production without Upstash", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const env = process.env as { NODE_ENV?: string };
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";

    try {
      const result = await enforceMediaRateLimit({
        operation: "presign",
        userId: `prod-user-${Date.now()}`,
      });
      assert.equal(result.allowed, false);
      assert.equal(result.backend, "unavailable");
      assert.equal(result.errorMessage, MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE);
    } finally {
      if (previous === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = previous;
      }
    }
  });
});

describe("CMS media authorization still gates access", () => {
  it("rejects staff without cms.media.manage (or related) permissions", () => {
    const unauthorized: VerifiedStaffContext = {
      userId: "00000000-0000-0000-0000-000000000001",
      email: "agent@example.com",
      fullName: "Agent",
      accountType: "staff",
      status: "active",
      roleSlugs: ["tms_agent"],
      permissions: ["tms.bookings.view"],
    };

    assert.equal(canManageCmsMedia(unauthorized), false);
    assert.equal(canManageMediaStorageSettings(unauthorized), false);
    assert.equal(canManageCmsMedia(null), false);
  });

  it("allows cms.media.manage and super_admin", () => {
    const mediaManager: VerifiedStaffContext = {
      userId: "00000000-0000-0000-0000-000000000002",
      email: "media@example.com",
      fullName: "Media Manager",
      accountType: "staff",
      status: "active",
      roleSlugs: ["cms_editor"],
      permissions: ["cms.media.manage"],
    };
    const superAdmin: VerifiedStaffContext = {
      ...mediaManager,
      userId: "00000000-0000-0000-0000-000000000003",
      roleSlugs: ["super_admin"],
      permissions: [],
    };

    assert.equal(canManageCmsMedia(mediaManager), true);
    assert.equal(canManageCmsMedia(superAdmin), true);
  });
});

describe("media mutation entry points wire distributed rate limiting", () => {
  const gallery = readSrc(
    "src/app/cmsadmin/dashboard/settings/media-gallery/actions.ts",
  );
  const storage = readSrc(
    "src/app/cmsadmin/dashboard/settings/media-storage/actions.ts",
  );
  const branding = readSrc(
    "src/app/cmsadmin/dashboard/content/branding/actions.ts",
  );

  it("gallery mutations call enforceMediaRateLimit after auth gates", () => {
    assert.match(gallery, /enforceMediaRateLimit/);
    assert.doesNotMatch(gallery, /consumeRateLimit\(/);

    for (const action of [
      "createMediaPresignedUploadAction",
      "confirmMediaUploadAction",
      "updateMediaMetadataAction",
      "deleteMediaAssetsAction",
      "reorderGalleryMediaAction",
    ]) {
      assert.match(gallery, new RegExp(`export async function ${action}`));
    }

    // Auth before rate limit for presign
    const presignIdx = gallery.indexOf("export async function createMediaPresignedUploadAction");
    const gateIdx = gallery.indexOf("requireMediaManager(category)", presignIdx);
    const rateIdx = gallery.indexOf('operation: "presign"', gateIdx);
    assert.ok(gateIdx > presignIdx);
    assert.ok(rateIdx > gateIdx);
  });

  it("storage mutations call enforceMediaRateLimit after permission checks", () => {
    assert.match(storage, /enforceMediaRateLimit/);
    assert.doesNotMatch(storage, /consumeRateLimit\(/);
    assert.match(storage, /operation: "storage-test"/);
    assert.match(storage, /operation: "storage-settings"/);

    const saveIdx = storage.indexOf("export async function saveMediaStorageSettingsAction");
    const permIdx = storage.indexOf("canManageMediaStorageSettings(staff)", saveIdx);
    const rateIdx = storage.indexOf('operation: "storage-settings"', permIdx);
    assert.ok(permIdx > saveIdx);
    assert.ok(rateIdx > permIdx);
  });

  it("branding R2 upload/clear paths call enforceMediaRateLimit after permission checks", () => {
    assert.match(branding, /enforceMediaRateLimit/);
    assert.match(branding, /operation: "branding-upload"/);
    assert.match(branding, /operation: "branding-clear"/);

    const updateIdx = branding.indexOf("export async function updateBrandingSettingsAction");
    const permIdx = branding.indexOf("canManageBranding(", updateIdx);
    const uploadRateIdx = branding.indexOf('operation: "branding-upload"', permIdx);
    const clearRateIdx = branding.indexOf('operation: "branding-clear"', permIdx);
    assert.ok(permIdx > updateIdx);
    assert.ok(uploadRateIdx > permIdx);
    // Form reset/delete paths inside updateBrandingSettingsAction must also
    // consume branding-clear (not only clearBrandingLogoSlotAction).
    assert.ok(clearRateIdx > permIdx);
    assert.match(branding, /hasLogoClear/);
  });

  it("covers all nine media mutation operations in policy and action wiring", () => {
    const operations: MediaRateLimitOperation[] = [
      "presign",
      "confirm",
      "update",
      "delete",
      "reorder",
      "storage-settings",
      "storage-test",
      "branding-upload",
      "branding-clear",
    ];
    assert.equal(Object.keys(MEDIA_RATE_LIMIT_POLICIES).length, 9);
    for (const operation of operations) {
      assert.ok(MEDIA_RATE_LIMIT_POLICIES[operation], operation);
      const source =
        operation.startsWith("branding")
          ? branding
          : operation.startsWith("storage")
            ? storage
            : gallery;
      assert.match(source, new RegExp(`operation:\\s*"${operation}"`));
    }
  });
});

type SharedLimitBucket = {
  count: number;
  reset: number;
};

function installSharedUpstashLimiter(): Map<string, SharedLimitBucket> {
  const buckets = new Map<string, SharedLimitBucket>();
  let chain = Promise.resolve();

  setUpstashLimiterForTests(async (key, limit, windowMs) => {
    let release: () => void = () => undefined;
    const previous = chain;
    chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    try {
      const now = Date.now();
      const existing = buckets.get(key);
      const bucket =
        existing && existing.reset > now
          ? existing
          : { count: 0, reset: now + windowMs };
      if (bucket.count >= limit) {
        buckets.set(key, bucket);
        return { success: false, reset: bucket.reset };
      }
      bucket.count += 1;
      buckets.set(key, bucket);
      return { success: true, reset: bucket.reset };
    } finally {
      release();
    }
  });

  return buckets;
}

describe("distributed media rate limiting", () => {
  it("allows requests under the configured Upstash limit then rejects", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    installSharedUpstashLimiter();

    const userId = `upstash-user-${Date.now()}-${Math.random()}`;
    const first = await enforceRateLimit({
      key: mediaRateLimitKey("storage-test", userId),
      limit: 2,
      windowMs: 60_000,
      fallback: "deny",
    });
    const second = await enforceRateLimit({
      key: mediaRateLimitKey("storage-test", userId),
      limit: 2,
      windowMs: 60_000,
      fallback: "deny",
    });
    const third = await enforceRateLimit({
      key: mediaRateLimitKey("storage-test", userId),
      limit: 2,
      windowMs: 60_000,
      fallback: "deny",
    });

    assert.equal(first.allowed, true);
    assert.equal(first.backend, "upstash");
    assert.equal(second.allowed, true);
    assert.equal(third.allowed, false);
    assert.equal(third.backend, "upstash");
    assert.ok(third.retryAfterMs > 0);
  });

  it("enforces a shared counter across concurrent requests", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const buckets = installSharedUpstashLimiter();
    const userId = `concurrent-user-${Date.now()}-${Math.random()}`;
    const key = mediaRateLimitKey("presign", userId);
    const limit = 10;

    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        enforceRateLimit({
          key,
          limit,
          windowMs: 60_000,
          fallback: "deny",
        }),
      ),
    );

    const allowedCount = results.filter((result) => result.allowed).length;
    const deniedCount = results.filter((result) => !result.allowed).length;
    assert.equal(allowedCount, limit);
    assert.equal(deniedCount, 15);
    assert.equal(buckets.get(key)?.count, limit);
    for (const result of results) {
      assert.equal(result.backend, "upstash");
    }
  });

  it("shares one Upstash counter between independent limiter callers", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    installSharedUpstashLimiter();
    const userId = `shared-instance-${Date.now()}-${Math.random()}`;
    const policy = MEDIA_RATE_LIMIT_POLICIES.delete;
    const key = mediaRateLimitKey("delete", userId);

    const fromInstanceA = await enforceMediaRateLimit({
      operation: "delete",
      userId,
    });
    assert.equal(fromInstanceA.allowed, true);
    assert.equal(fromInstanceA.backend, "upstash");

    for (let i = 1; i < policy.limit; i += 1) {
      const next = await enforceRateLimit({
        key,
        limit: policy.limit,
        windowMs: policy.windowMs,
        fallback: "deny",
      });
      assert.equal(next.allowed, true, `shared consume ${i + 1}`);
      assert.equal(next.backend, "upstash");
    }

    const exhausted = await enforceMediaRateLimit({
      operation: "delete",
      userId,
    });
    assert.equal(exhausted.allowed, false);
    assert.equal(exhausted.backend, "upstash");
  });

  it("fails closed when Upstash is unavailable and does not leak the error", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const env = process.env as { NODE_ENV?: string };
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    const secret = "UPSTASH_REDIS_REST_TOKEN=super-secret-token";

    try {
      setUpstashLimiterForTests(async () => {
        throw new Error(`Redis REST failed: ${secret}`);
      });

      const result = await enforceMediaRateLimit({
        operation: "confirm",
        userId: `unavailable-${Date.now()}`,
      });

      assert.equal(result.allowed, false);
      assert.equal(result.backend, "unavailable");
      assert.equal(result.errorMessage, MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE);
      assert.equal(result.errorMessage.includes(secret), false);
      assert.equal(result.errorMessage.toLowerCase().includes("redis"), false);
      assert.equal(result.errorMessage.toLowerCase().includes("upstash"), false);
    } finally {
      if (previous === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = previous;
      }
    }
  });

  it("fails closed on unexpected Upstash limiter results in production", async () => {
    clearUpstashEnv();
    resetRateLimitClientsForTests();
    const env = process.env as { NODE_ENV?: string };
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";

    try {
      setUpstashLimiterForTests(async () => {
        throw new TypeError("Cannot read properties of undefined (reading 'success')");
      });

      const result = await enforceMediaRateLimit({
        operation: "presign",
        userId: `unexpected-${Date.now()}`,
      });

      assert.equal(result.allowed, false);
      assert.equal(result.backend, "unavailable");
      assert.equal(result.errorMessage, MEDIA_RATE_LIMIT_UNAVAILABLE_MESSAGE);
      assert.equal(result.errorMessage.includes("TypeError"), false);
    } finally {
      if (previous === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = previous;
      }
    }
  });
});
