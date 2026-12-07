import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

/**
 * Static guards for Phase 4.1 anonymous media / destination RLS.
 * Live Postgres RLS is not exercised here — apply database-ngk-patch.sql and
 * verify against Supabase separately.
 */

const repoRoot = process.cwd();

function readSql(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function extractPolicyBody(sql: string, policyName: string): string {
  const marker = `CREATE POLICY ${policyName}`;
  const start = sql.indexOf(marker);
  assert.ok(start >= 0, `missing policy ${policyName}`);
  const after = sql.slice(start);
  const endMatch = after.match(/;\s*(?:\n|$)/);
  assert.ok(endMatch && endMatch.index != null, `unclosed policy ${policyName}`);
  return after.slice(0, endMatch.index);
}

type MediaStatus = "pending" | "ready" | "orphaned" | "failed";

type AccessIdentity =
  | "anon"
  | "authenticated_customer"
  | "b2b_agent"
  | "cms_staff_media"
  | "cms_staff_unrelated"
  | "super_admin";

/**
 * Expected SELECT semantics after the split policies (mirrors SQL USING clauses).
 * Public publication gate in schema: status = 'ready' (no separate is_public column).
 */
function canSelectMediaAsset(
  identity: AccessIdentity,
  status: MediaStatus,
): boolean {
  if (status === "ready") return true;

  return identity === "cms_staff_media" || identity === "super_admin";
}

function canMutateMediaAsset(identity: AccessIdentity): boolean {
  return identity === "cms_staff_media" || identity === "super_admin";
}

function canSelectDestination(
  identity: AccessIdentity,
  isActive: boolean,
): boolean {
  if (isActive) return true;
  // Inactive rows require destination managers / super admin (not media.manage).
  return identity === "super_admin";
}

describe("cms_media_assets anonymous SELECT RLS (SQL definitions)", () => {
  const fullSchema = readSql("database-ngk.sql");

  it("database-ngk.sql: public ready policy uses status=ready only (no auth helpers)", () => {
    const body = extractPolicyBody(fullSchema, "cms_media_assets_select_ready_public");
    assert.match(body, /FOR SELECT/);
    assert.match(body, /TO anon,\s*authenticated/);
    assert.match(body, /USING\s*\(\s*status\s*=\s*'ready'\s*\)/);
    assert.doesNotMatch(body, /current_user_is_super_admin/);
    assert.doesNotMatch(body, /current_user_has_permission/);
  });

  it("database-ngk.sql: manager SELECT policy is authenticated-only with RBAC helpers", () => {
    const body = extractPolicyBody(fullSchema, "cms_media_assets_select_managers");
    assert.match(body, /FOR SELECT/);
    assert.match(body, /TO authenticated/);
    assert.doesNotMatch(body, /TO anon/);
    assert.match(body, /current_user_is_super_admin\s*\(\s*\)/);
    assert.match(body, /current_user_has_permission\s*\(\s*'cms\.media\.manage'\s*\)/);
    assert.match(body, /current_user_has_permission\s*\(\s*'cms\.content\.manage'\s*\)/);
  });

  it("full schema still grants SELECT to anon/authenticated and mutations only to authenticated", () => {
    assert.match(
      fullSchema,
      /GRANT SELECT ON public\.cms_media_assets TO anon, authenticated;/,
    );
    assert.match(
      fullSchema,
      /GRANT INSERT, UPDATE, DELETE ON public\.cms_media_assets TO authenticated;/,
    );
    assert.doesNotMatch(
      fullSchema,
      /GRANT\s+(INSERT|UPDATE|DELETE).*ON public\.cms_media_assets TO anon/,
    );
  });

  it("full schema does not grant EXECUTE on privileged helpers to anon", () => {
    // Narrow to the Migration 02 helper privilege section (avoids earlier
    // REVOKE ALL ON FUNCTIONS default-privilege statements).
    const sectionStart = fullSchema.indexOf("-- 4. Explicit Function Execute Privileges");
    assert.ok(sectionStart >= 0, "missing function execute privileges section");
    const section = fullSchema.slice(sectionStart, sectionStart + 3500);

    assert.match(
      section,
      /REVOKE ALL ON FUNCTION[\s\S]*current_user_is_super_admin\(\)[\s\S]*FROM PUBLIC, anon, authenticated, service_role;/,
    );
    assert.match(
      section,
      /GRANT EXECUTE ON FUNCTION[\s\S]*current_user_is_super_admin\(\)[\s\S]*TO authenticated;/,
    );
    assert.doesNotMatch(section, /GRANT EXECUTE ON FUNCTION[\s\S]*\bTO anon\b/);
  });

  it("cms_media_storage_settings is not granted to anon", () => {
    assert.doesNotMatch(
      fullSchema,
      /GRANT\s+SELECT\s+ON public\.cms_media_storage_settings TO anon/,
    );
    assert.match(
      fullSchema,
      /GRANT SELECT ON public\.cms_media_storage_settings TO authenticated;/,
    );
    assert.match(
      fullSchema,
      /REVOKE UPDATE ON public\.cms_media_storage_settings FROM PUBLIC, anon, authenticated;/,
    );
    assert.doesNotMatch(
      fullSchema,
      /GRANT UPDATE ON public\.cms_media_storage_settings TO authenticated;/,
    );
  });
});

describe("cms_destinations anonymous SELECT RLS (SQL definitions)", () => {
  const fullSchema = readSql("database-ngk.sql");
  const patch = readSql("database-ngk-patch.sql");

  it("public active policy uses is_active=true only (no auth helpers)", () => {
    const body = extractPolicyBody(fullSchema, "cms_destinations_select_public");
    assert.match(body, /FOR SELECT/);
    assert.match(body, /TO anon,\s*authenticated/);
    assert.match(body, /USING\s*\(\s*is_active\s*=\s*true\s*\)/);
    assert.doesNotMatch(body, /current_user_is_super_admin/);
    assert.doesNotMatch(body, /current_user_has_permission/);
  });

  it("manager SELECT policy is authenticated-only with destinations.manage", () => {
    const body = extractPolicyBody(fullSchema, "cms_destinations_select_managers");
    assert.match(body, /TO authenticated/);
    assert.doesNotMatch(body, /TO anon/);
    assert.match(
      body,
      /current_user_has_permission\s*\(\s*'cms\.destinations\.manage'\s*\)/,
    );
    assert.doesNotMatch(body, /cms\.media\.manage/);
    assert.doesNotMatch(body, /cms\.content\.manage/);
  });

  it("operator patch mirrors destination SELECT and mutation policies", () => {
    const publicBody = extractPolicyBody(patch, "cms_destinations_select_public");
    const managerBody = extractPolicyBody(patch, "cms_destinations_select_managers");
    assert.match(publicBody, /USING\s*\(\s*is_active\s*=\s*true\s*\)/);
    assert.doesNotMatch(publicBody, /current_user_has_permission/);
    assert.match(managerBody, /TO authenticated/);
    assert.match(managerBody, /cms\.destinations\.manage/);
    assert.match(patch, /CREATE POLICY cms_destinations_insert_managers/);
    assert.match(patch, /CREATE POLICY cms_destinations_update_managers/);
    assert.match(patch, /CREATE POLICY cms_destinations_delete_managers/);
    assert.doesNotMatch(patch, /CREATE POLICY cms_destinations_write_managers/);
  });
});

describe("cms_media_assets expected SELECT access matrix", () => {
  const identities: AccessIdentity[] = [
    "anon",
    "authenticated_customer",
    "b2b_agent",
    "cms_staff_media",
    "cms_staff_unrelated",
    "super_admin",
  ];

  it("allows every identity to read ready (public) media", () => {
    for (const identity of identities) {
      assert.equal(canSelectMediaAsset(identity, "ready"), true, identity);
    }
  });

  it("denies non-managers from pending/orphaned/failed media", () => {
    for (const status of ["pending", "orphaned", "failed"] as const) {
      assert.equal(canSelectMediaAsset("anon", status), false);
      assert.equal(canSelectMediaAsset("authenticated_customer", status), false);
      assert.equal(canSelectMediaAsset("b2b_agent", status), false);
      assert.equal(canSelectMediaAsset("cms_staff_unrelated", status), false);
      assert.equal(canSelectMediaAsset("cms_staff_media", status), true);
      assert.equal(canSelectMediaAsset("super_admin", status), true);
    }
  });

  it("denies anonymous and non-CMS identities from mutating media", () => {
    assert.equal(canMutateMediaAsset("anon"), false);
    assert.equal(canMutateMediaAsset("authenticated_customer"), false);
    assert.equal(canMutateMediaAsset("b2b_agent"), false);
    assert.equal(canMutateMediaAsset("cms_staff_unrelated"), false);
    assert.equal(canMutateMediaAsset("cms_staff_media"), true);
    assert.equal(canMutateMediaAsset("super_admin"), true);
  });
});

describe("cms_destinations expected SELECT access matrix", () => {
  it("allows every identity to read active destinations", () => {
    for (const identity of [
      "anon",
      "authenticated_customer",
      "b2b_agent",
      "cms_staff_media",
      "cms_staff_unrelated",
      "super_admin",
    ] as const) {
      assert.equal(canSelectDestination(identity, true), true, identity);
    }
  });

  it("denies non-destination-managers from inactive destinations", () => {
    assert.equal(canSelectDestination("anon", false), false);
    assert.equal(canSelectDestination("authenticated_customer", false), false);
    assert.equal(canSelectDestination("b2b_agent", false), false);
    assert.equal(canSelectDestination("cms_staff_unrelated", false), false);
    assert.equal(canSelectDestination("cms_staff_media", false), false);
    assert.equal(canSelectDestination("super_admin", false), true);
  });
});
