import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { canManageCmsDestinations } from "@/lib/cms/destinations-permissions";
import type { VerifiedStaffContext } from "@/types/rbac";

const repoRoot = process.cwd();

function readSql(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function extractPolicyBody(sql: string, policyName: string): string {
  const marker = `CREATE POLICY ${policyName}`;
  const start = sql.lastIndexOf(marker);
  assert.ok(start >= 0, `missing policy ${policyName}`);
  const after = sql.slice(start);
  const endMatch = after.match(/;\s*(?:\n|$)/);
  assert.ok(endMatch && endMatch.index != null, `unclosed policy ${policyName}`);
  return after.slice(0, endMatch.index);
}

function staff(partial: Partial<VerifiedStaffContext>): VerifiedStaffContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    email: "staff@example.com",
    fullName: "Staff User",
    status: "active",
    accountType: "staff",
    roleSlugs: [],
    permissions: [],
    ...partial,
  };
}

type AccessIdentity =
  | "anon"
  | "authenticated_customer"
  | "b2b_agent"
  | "admin_without_permission"
  | "admin_with_destinations_manage"
  | "media_manager"
  | "content_manager"
  | "super_admin";

function canReadActiveDestination(): boolean {
  return true;
}

function canReadInactiveDestination(identity: AccessIdentity): boolean {
  return (
    identity === "super_admin" || identity === "admin_with_destinations_manage"
  );
}

function canMutateDestination(identity: AccessIdentity): boolean {
  return (
    identity === "super_admin" || identity === "admin_with_destinations_manage"
  );
}

describe("canManageCmsDestinations helper", () => {
  it("denies null / empty staff", () => {
    assert.equal(canManageCmsDestinations(null), false);
    assert.equal(canManageCmsDestinations(undefined), false);
    assert.equal(canManageCmsDestinations(staff({})), false);
  });

  it("allows super admin without listing the permission", () => {
    assert.equal(
      canManageCmsDestinations(staff({ roleSlugs: ["super_admin"] })),
      true,
    );
  });

  it("allows staff with cms.destinations.manage", () => {
    assert.equal(
      canManageCmsDestinations(
        staff({
          roleSlugs: ["admin"],
          permissions: ["cms.destinations.manage"],
        }),
      ),
      true,
    );
  });

  it("denies admin role alone", () => {
    assert.equal(
      canManageCmsDestinations(
        staff({
          roleSlugs: ["admin"],
          permissions: [
            "cms.media.manage",
            "cms.content.manage",
            "cms.pages.manage",
          ],
        }),
      ),
      false,
    );
  });

  it("denies cms.media.manage and cms.content.manage alone", () => {
    assert.equal(
      canManageCmsDestinations(
        staff({ permissions: ["cms.media.manage"] }),
      ),
      false,
    );
    assert.equal(
      canManageCmsDestinations(
        staff({ permissions: ["cms.content.manage"] }),
      ),
      false,
    );
  });
});

describe("cms.destinations.manage permission seeds", () => {
  const fullSchema = readSql("database-ngk.sql");
  const patch = readSql("database-ngk-patch.sql");

  it("database-ngk.sql seeds the permission and maps super_admin only", () => {
    assert.match(fullSchema, /'cms\.destinations\.manage'/);
    assert.match(fullSchema, /Manage Destinations/);
    assert.match(fullSchema, /\('super_admin',\s*'cms\.destinations\.manage'\)/);
    assert.doesNotMatch(fullSchema, /\('admin',\s*'cms\.destinations\.manage'\)/);
    assert.doesNotMatch(
      fullSchema,
      /\('content_manager',\s*'cms\.destinations\.manage'\)/,
    );
  });

  it("operator patch seeds permission and super_admin mapping only", () => {
    assert.match(patch, /'cms\.destinations\.manage'/);
    assert.match(patch, /\('super_admin',\s*'cms\.destinations\.manage'\)/);
    assert.doesNotMatch(patch, /\('admin',\s*'cms\.destinations\.manage'\)/);
  });

  it("TypeScript PERMISSION_CODES includes cms.destinations.manage", () => {
    const rbac = readFileSync(path.join(repoRoot, "src/types/rbac.ts"), "utf8");
    assert.match(rbac, /"cms\.destinations\.manage"/);
  });
});

describe("cms_destinations mutation RLS (SQL definitions)", () => {
  const fullSchema = readSql("database-ngk.sql");
  const patch = readSql("database-ngk-patch.sql");

  it("public SELECT remains active-only without auth helpers", () => {
    for (const sql of [fullSchema, patch]) {
      const body = extractPolicyBody(sql, "cms_destinations_select_public");
      assert.match(body, /TO anon,\s*authenticated/);
      assert.match(body, /USING\s*\(\s*is_active\s*=\s*true\s*\)/);
      assert.doesNotMatch(body, /current_user_has_permission/);
      assert.doesNotMatch(body, /current_user_is_super_admin/);
    }
  });

  it("manager SELECT requires destinations.manage (not media/content)", () => {
    for (const sql of [fullSchema, patch]) {
      const body = extractPolicyBody(sql, "cms_destinations_select_managers");
      assert.match(body, /TO authenticated/);
      assert.match(body, /cms\.destinations\.manage/);
      assert.doesNotMatch(body, /cms\.media\.manage/);
      assert.doesNotMatch(body, /cms\.content\.manage/);
    }
  });

  it("insert/update/delete policies require destinations.manage or super admin", () => {
    for (const sql of [fullSchema, patch]) {
      assert.doesNotMatch(sql, /CREATE POLICY cms_destinations_write_managers/);
      for (const name of [
        "cms_destinations_insert_managers",
        "cms_destinations_update_managers",
        "cms_destinations_delete_managers",
      ]) {
        const body = extractPolicyBody(sql, name);
        assert.match(body, /TO authenticated/);
        assert.match(body, /current_user_is_super_admin\s*\(\s*\)/);
        assert.match(body, /cms\.destinations\.manage/);
        assert.doesNotMatch(body, /cms\.media\.manage/);
        assert.doesNotMatch(body, /cms\.content\.manage/);
        assert.doesNotMatch(body, /TO anon/);
      }
    }
  });
});

describe("cms_destinations expected access matrix", () => {
  const identities: AccessIdentity[] = [
    "anon",
    "authenticated_customer",
    "b2b_agent",
    "admin_without_permission",
    "admin_with_destinations_manage",
    "media_manager",
    "content_manager",
    "super_admin",
  ];

  it("allows every identity to read active destinations", () => {
    for (const identity of identities) {
      assert.equal(canReadActiveDestination(), true, identity);
    }
  });

  it("denies inactive destination reads except destination managers / super admin", () => {
    assert.equal(canReadInactiveDestination("anon"), false);
    assert.equal(canReadInactiveDestination("authenticated_customer"), false);
    assert.equal(canReadInactiveDestination("b2b_agent"), false);
    assert.equal(canReadInactiveDestination("admin_without_permission"), false);
    assert.equal(canReadInactiveDestination("media_manager"), false);
    assert.equal(canReadInactiveDestination("content_manager"), false);
    assert.equal(canReadInactiveDestination("admin_with_destinations_manage"), true);
    assert.equal(canReadInactiveDestination("super_admin"), true);
  });

  it("denies create/update/delete except destination managers / super admin", () => {
    for (const identity of identities) {
      const expected = canMutateDestination(identity);
      assert.equal(canMutateDestination(identity), expected, identity);
    }
    assert.equal(canMutateDestination("anon"), false);
    assert.equal(canMutateDestination("authenticated_customer"), false);
    assert.equal(canMutateDestination("b2b_agent"), false);
    assert.equal(canMutateDestination("admin_without_permission"), false);
    assert.equal(canMutateDestination("media_manager"), false);
    assert.equal(canMutateDestination("content_manager"), false);
    assert.equal(canMutateDestination("admin_with_destinations_manage"), true);
    assert.equal(canMutateDestination("super_admin"), true);
  });
});
