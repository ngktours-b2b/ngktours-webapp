import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  canRecordMediaStorageConnectionTest,
} from "@/lib/media/permissions";
import {
  MEDIA_STORAGE_CONNECTION_CLASSIFICATIONS,
  isMediaStorageConnectionClassification,
  mediaStorageConnectionMessage,
  mediaStorageConnectionOk,
} from "@/lib/media/r2-service";
import type { VerifiedStaffContext } from "@/types/rbac";

const repoRoot = process.cwd();

function readRepoFile(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function staff(overrides: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "00000000-0000-0000-0000-000000000010",
    email: "staff@example.com",
    fullName: "Staff",
    accountType: "staff",
    status: "active",
    roleSlugs: [],
    permissions: [],
    ...overrides,
  };
}

describe("media storage connection-test classifications", () => {
  it("allowlists only the fixed classifications", () => {
    assert.deepEqual([...MEDIA_STORAGE_CONNECTION_CLASSIFICATIONS], [
      "connected",
      "missing_config",
      "bucket_unreachable",
      "public_domain_unverified",
      "unknown",
    ]);
    assert.equal(isMediaStorageConnectionClassification("connected"), true);
    assert.equal(isMediaStorageConnectionClassification("raw aws error"), false);
  });

  it("maps classifications to safe operator messages and status", () => {
    assert.equal(mediaStorageConnectionOk("connected"), true);
    assert.equal(mediaStorageConnectionOk("public_domain_unverified"), true);
    assert.equal(mediaStorageConnectionOk("bucket_unreachable"), false);
    assert.equal(
      mediaStorageConnectionMessage("bucket_unreachable"),
      "Could not access the media storage bucket.",
    );
    assert.equal(
      mediaStorageConnectionMessage("missing_config").includes("R2_SECRET"),
      false,
    );
  });
});

describe("media storage connection-test authorization helper", () => {
  it("rejects unauthorized actors and allows super admin or cms.media.manage", () => {
    assert.equal(canRecordMediaStorageConnectionTest(null), false);
    assert.equal(
      canRecordMediaStorageConnectionTest(
        staff({ permissions: ["cms.content.manage"], roleSlugs: ["admin"] }),
      ),
      false,
    );
    assert.equal(
      canRecordMediaStorageConnectionTest(
        staff({ permissions: ["cms.media.manage"] }),
      ),
      true,
    );
    assert.equal(
      canRecordMediaStorageConnectionTest(staff({ roleSlugs: ["super_admin"] })),
      true,
    );
  });
});

describe("connection-test SQL recording RPC", () => {
  for (const relativePath of ["database-ngk.sql", "database-ngk-patch.sql"]) {
    it(`${relativePath} keeps a service-role-only recording RPC`, () => {
      const sql = readRepoFile(relativePath);
      assert.match(
        sql,
        /DROP FUNCTION IF EXISTS public\.admin_record_cms_media_connection_test\(boolean, text\)/,
      );
      assert.match(
        sql,
        /CREATE OR REPLACE FUNCTION public\.admin_record_cms_media_connection_test\(\s*p_actor_id uuid,\s*p_classification text\s*\)/,
      );
      assert.match(sql, /SECURITY DEFINER/);
      assert.match(sql, /SET search_path = ''/);
      assert.match(
        sql,
        /REVOKE ALL ON FUNCTION public\.admin_record_cms_media_connection_test\(uuid, text\)\s+FROM PUBLIC, anon, authenticated;/,
      );
      assert.match(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_record_cms_media_connection_test\(uuid, text\) TO service_role;/,
      );
      assert.doesNotMatch(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_record_cms_media_connection_test\(uuid, text\) TO authenticated;/,
      );
      assert.doesNotMatch(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_record_cms_media_connection_test\(boolean, text\) TO authenticated;/,
      );
    });

    it(`${relativePath} validates actor permission and allowlisted classifications`, () => {
      const sql = readRepoFile(relativePath);
      const start = sql.lastIndexOf(
        "CREATE OR REPLACE FUNCTION public.admin_record_cms_media_connection_test(",
      );
      assert.ok(start >= 0);
      const body = sql.slice(start, sql.indexOf("$$;", start));
      assert.match(body, /p_actor_id/);
      assert.match(body, /cms\.media\.manage/);
      assert.match(body, /super_admin/);
      assert.match(body, /internal_write_audit_log\(\s*p_actor_id,/);
      assert.match(body, /'classification', v_classification/);
      assert.match(body, /connected/);
      assert.match(body, /missing_config/);
      assert.match(body, /bucket_unreachable/);
      assert.match(body, /public_domain_unverified/);
      assert.match(body, /unknown/);
      assert.match(body, /invalid_connection_test_classification/);
      assert.doesNotMatch(body, /p_message/);
      assert.doesNotMatch(body, /Error\.message/);
    });
  }
});

describe("connection-test Server Action wiring", () => {
  const actions = readRepoFile(
    "src/app/cmsadmin/dashboard/settings/media-storage/actions.ts",
  );
  const r2 = readRepoFile("src/lib/media/r2-service.ts");

  it("records through the service-role client with the verified actor id", () => {
    const testIdx = actions.indexOf(
      "export async function testMediaStorageConnectionAction",
    );
    assert.ok(testIdx >= 0);
    const body = actions.slice(testIdx);
    assert.match(body, /getVerifiedCmsContext/);
    assert.match(body, /canRecordMediaStorageConnectionTest\(staff\)/);
    assert.match(body, /operation: "storage-test"/);
    assert.match(body, /testR2Connection\(\)/);
    assert.match(body, /createSupabaseAdminClient\(\)/);
    assert.match(body, /p_actor_id: staff!\.userId/);
    assert.match(body, /p_classification: classification/);
    assert.match(body, /if \(recordError\)/);
    assert.match(body, /Unable to record the storage connection test/);
    assert.doesNotMatch(body, /admin_record_cms_media_connection_test[\s\S]*p_ok/);
    assert.doesNotMatch(body, /p_message:/);
  });

  it("does not persist or return raw R2 infrastructure errors", () => {
    const testFn = r2.slice(r2.indexOf("export async function testR2Connection"));
    const nextFn = testFn.indexOf("export async function createPresignedUploadUrl");
    const body = nextFn >= 0 ? testFn.slice(0, nextFn) : testFn;
    assert.doesNotMatch(body, /error\.message/);
    assert.doesNotMatch(body, /Could not access bucket/);
    assert.doesNotMatch(body, /Missing: \$\{configured\.missing/);
    assert.match(body, /classification: "missing_config"/);
    assert.match(body, /classification: "bucket_unreachable"/);
    assert.match(body, /classification: "unknown"/);
  });

  it("keeps storage-test rate limiting after the permission gate", () => {
    const testIdx = actions.indexOf(
      "export async function testMediaStorageConnectionAction",
    );
    const permIdx = actions.indexOf(
      "canRecordMediaStorageConnectionTest(staff)",
      testIdx,
    );
    const rateIdx = actions.indexOf('operation: "storage-test"', permIdx);
    assert.ok(permIdx > testIdx);
    assert.ok(rateIdx > permIdx);
  });
});
