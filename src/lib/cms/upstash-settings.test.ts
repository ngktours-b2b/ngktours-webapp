import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VerifiedStaffContext } from "@/types/rbac";

/**
 * Pure permission / env-status helpers without importing server-only modules.
 * Mirrors canManageUpstashSettings + getUpstashEnvStatus host masking rules.
 */

function canManageUpstashSettings(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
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

function getUpstashEnvStatusFromEnv(env: {
  url?: string;
  token?: string;
}): {
  configured: boolean;
  restUrlConfigured: boolean;
  restTokenConfigured: boolean;
  restUrlHost: string | null;
} {
  const url = env.url?.trim();
  const token = env.token?.trim();
  return {
    configured: Boolean(url && token),
    restUrlConfigured: Boolean(url),
    restTokenConfigured: Boolean(token),
    restUrlHost: safeHostFromUrl(url),
  };
}

describe("Upstash CMS settings permissions", () => {
  it("allows super_admin without the explicit permission row", () => {
    const staff: VerifiedStaffContext = {
      userId: "00000000-0000-0000-0000-000000000001",
      email: "admin@example.com",
      fullName: "Super Admin",
      accountType: "staff",
      status: "active",
      roleSlugs: ["super_admin"],
      permissions: [],
    };
    assert.equal(canManageUpstashSettings(staff), true);
  });

  it("allows admin role without the explicit permission row", () => {
    const staff: VerifiedStaffContext = {
      userId: "00000000-0000-0000-0000-000000000002",
      email: "ops@example.com",
      fullName: "Ops Admin",
      accountType: "staff",
      status: "active",
      roleSlugs: ["admin"],
      permissions: ["users.manage"],
    };
    assert.equal(canManageUpstashSettings(staff), true);
  });

  it("allows staff with cms.upstash.manage", () => {
    const staff: VerifiedStaffContext = {
      userId: "00000000-0000-0000-0000-000000000004",
      email: "redis@example.com",
      fullName: "Redis Manager",
      accountType: "staff",
      status: "active",
      roleSlugs: ["operations_staff"],
      permissions: ["cms.upstash.manage"],
    };
    assert.equal(canManageUpstashSettings(staff), true);
  });

  it("rejects staff without the permission", () => {
    const staff: VerifiedStaffContext = {
      userId: "00000000-0000-0000-0000-000000000003",
      email: "editor@example.com",
      fullName: "Editor",
      accountType: "staff",
      status: "active",
      roleSlugs: ["content_manager"],
      permissions: ["cms.media.manage"],
    };
    assert.equal(canManageUpstashSettings(staff), false);
    assert.equal(canManageUpstashSettings(null), false);
  });
});

describe("Upstash env status helpers", () => {
  it("reports configured only when both URL and token are present", () => {
    assert.deepEqual(
      getUpstashEnvStatusFromEnv({
        url: "https://example.upstash.io",
        token: "secret",
      }),
      {
        configured: true,
        restUrlConfigured: true,
        restTokenConfigured: true,
        restUrlHost: "example.upstash.io",
      },
    );

    assert.equal(
      getUpstashEnvStatusFromEnv({ url: "https://example.upstash.io" }).configured,
      false,
    );
    assert.equal(getUpstashEnvStatusFromEnv({ token: "secret" }).configured, false);
  });

  it("masks to hostname only and never requires the token in status", () => {
    const status = getUpstashEnvStatusFromEnv({
      url: "https://example.upstash.io/path",
      token: "should-not-appear",
    });
    assert.equal(status.restUrlHost, "example.upstash.io");
    assert.equal(JSON.stringify(status).includes("should-not-appear"), false);
  });
});
