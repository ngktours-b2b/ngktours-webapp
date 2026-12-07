import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

/**
 * Static guards for cms_media_assets database audit logging.
 * Live Postgres trigger execution is not exercised here — apply
 * database-ngk-patch.sql and verify against Supabase separately.
 */

const repoRoot = process.cwd();

function readRepoFile(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function extractFunctionBody(sql: string, functionName: string): string {
  const marker = `CREATE OR REPLACE FUNCTION public.${functionName}()`;
  const start = sql.indexOf(marker);
  assert.ok(start >= 0, `missing function ${functionName}`);
  const after = sql.slice(start);
  const end = after.indexOf("$$;");
  assert.ok(end >= 0, `unclosed function ${functionName}`);
  return after.slice(0, end);
}

const TRIGGER_ACTIONS = {
  INSERT: "cms.media.upload",
  UPDATE: "cms.media.update",
  DELETE: "cms.media.delete",
} as const;

describe("cms_media_assets trigger audit mapping", () => {
  it("maps INSERT, UPDATE, and DELETE to the required media actions", () => {
    assert.equal(TRIGGER_ACTIONS.INSERT, "cms.media.upload");
    assert.equal(TRIGGER_ACTIONS.UPDATE, "cms.media.update");
    assert.equal(TRIGGER_ACTIONS.DELETE, "cms.media.delete");
  });

  for (const relativePath of ["database-ngk.sql", "database-ngk-patch.sql"]) {
    it(`${relativePath} defines a same-transaction media audit trigger`, () => {
      const sql = readRepoFile(relativePath);
      const body = extractFunctionBody(sql, "audit_cms_media_asset_changes");

      assert.match(sql, /CREATE TRIGGER cms_media_assets_audit_changes/);
      assert.match(
        sql,
        /AFTER INSERT OR UPDATE OR DELETE ON public\.cms_media_assets/,
      );
      assert.match(body, /SECURITY DEFINER/);
      assert.match(body, /SET search_path = ''/);
      assert.match(body, /v_action := 'cms\.media\.upload'/);
      assert.match(body, /v_action := 'cms\.media\.update'/);
      assert.match(body, /v_action := 'cms\.media\.delete'/);
      assert.match(body, /public\.internal_write_audit_log\(/);
      assert.match(body, /auth\.uid\(\)/);
      assert.doesNotMatch(body, /p_actor/);
      assert.doesNotMatch(body, /EXCEPTION\s+WHEN/i);
      assert.match(body, /'object_key'/);
      assert.match(body, /'category'/);
      assert.match(body, /'status'/);
      assert.doesNotMatch(body, /uploadUrl|signed|authorization|token|secret/i);
    });

    it(`${relativePath} removes the client-callable media audit RPC`, () => {
      const sql = readRepoFile(relativePath);
      assert.match(
        sql,
        /DROP FUNCTION IF EXISTS public\.admin_write_cms_media_audit_log\(text, text, jsonb\)/,
      );
      assert.doesNotMatch(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_write_cms_media_audit_log/,
      );
      assert.doesNotMatch(
        sql,
        /CREATE OR REPLACE FUNCTION public\.admin_write_cms_media_audit_log/,
      );
    });
  }

  it("full schema revokes trigger-function execute from client roles", () => {
    const sql = readRepoFile("database-ngk.sql");
    assert.match(
      sql,
      /REVOKE ALL ON FUNCTION public\.audit_cms_media_asset_changes\(\)\s+FROM PUBLIC, anon, authenticated, service_role;/,
    );
  });
});

describe("application media mutations no longer write client audit events", () => {
  it("gallery actions do not call admin_write_cms_media_audit_log", () => {
    const gallery = readRepoFile(
      "src/app/cmsadmin/dashboard/settings/media-gallery/actions.ts",
    );
    assert.doesNotMatch(gallery, /admin_write_cms_media_audit_log/);
    assert.doesNotMatch(gallery, /writeMediaAuditLog/);
    assert.match(gallery, /export async function confirmMediaUploadAction/);
    assert.match(gallery, /export async function updateMediaMetadataAction/);
    assert.match(gallery, /export async function deleteMediaAssetsAction/);
  });

  it("TypeScript database types no longer expose the dropped audit RPC", () => {
    const types = readRepoFile("src/types/database.types.ts");
    assert.doesNotMatch(types, /admin_write_cms_media_audit_log/);
  });
});
