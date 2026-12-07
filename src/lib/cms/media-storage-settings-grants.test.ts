import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const repoRoot = process.cwd();

function readRepoFile(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

describe("cms_media_storage_settings authenticated UPDATE revoke", () => {
  it("full schema keeps SELECT and revokes authenticated table UPDATE", () => {
    const sql = readRepoFile("database-ngk.sql");
    assert.match(
      sql,
      /GRANT SELECT ON public\.cms_media_storage_settings TO authenticated;/,
    );
    assert.match(
      sql,
      /REVOKE UPDATE ON public\.cms_media_storage_settings FROM PUBLIC, anon, authenticated;/,
    );
    assert.doesNotMatch(
      sql,
      /GRANT UPDATE ON public\.cms_media_storage_settings TO authenticated;/,
    );
    assert.doesNotMatch(
      sql,
      /GRANT UPDATE\s*\([^)]+\)\s*ON public\.cms_media_storage_settings TO authenticated;/,
    );
  });

  it("operator patch re-asserts SELECT and revokes authenticated UPDATE", () => {
    const patch = readRepoFile("database-ngk-patch.sql");
    assert.match(
      patch,
      /GRANT SELECT ON public\.cms_media_storage_settings TO authenticated;/,
    );
    assert.match(
      patch,
      /REVOKE UPDATE ON public\.cms_media_storage_settings FROM PUBLIC, anon, authenticated;/,
    );
    assert.match(patch, /cms_media_assets_audit_changes/);
    assert.match(patch, /admin_record_cms_media_connection_test/);
    assert.match(patch, /cms_destinations_insert_managers/);
    assert.match(patch, /admin_update_cms_smtp_provider/);
  });

  it("settings saves still use the SECURITY DEFINER RPC", () => {
    const sql = readRepoFile("database-ngk.sql");
    const actions = readRepoFile(
      "src/app/cmsadmin/dashboard/settings/media-storage/actions.ts",
    );
    const media = readRepoFile("src/lib/cms/media.ts");

    assert.match(
      sql,
      /CREATE OR REPLACE FUNCTION public\.admin_update_cms_media_storage_settings/,
    );
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(
      sql,
      /GRANT EXECUTE ON FUNCTION public\.admin_update_cms_media_storage_settings\(integer, text\[\]\) TO authenticated;/,
    );
    assert.match(actions, /admin_update_cms_media_storage_settings/);
    assert.doesNotMatch(
      actions,
      /\.from\("cms_media_storage_settings"\)[\s\S]*\.update\(/,
    );
    assert.match(media, /\.from\("cms_media_storage_settings"\)/);
    assert.match(media, /\.select\(/);
    assert.doesNotMatch(media, /\.update\(/);
  });
});
