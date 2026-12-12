import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const repoRoot = process.cwd();

function readSql(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

describe("cms.search_filters.manage permission seeds", () => {
  it("full schema seeds cms.search_filters.manage for super_admin and admin", () => {
    for (const file of ["database-ngk.sql"]) {
      const sql = readSql(file);
      assert.match(sql, /'cms\.search_filters\.manage'/);
      assert.match(sql, /\('super_admin',\s*'cms\.search_filters\.manage'\)/);
      assert.match(sql, /\('admin',\s*'cms\.search_filters\.manage'\)/);
      assert.match(sql, /cms_search_filter_settings/);
      assert.match(sql, /admin_save_cms_search_filter_draft/);
      assert.match(sql, /admin_publish_cms_search_filter_settings/);
      assert.match(sql, /public_get_published_search_filter_settings/);
      assert.match(sql, /p_expected_draft_version/);
      assert.match(sql, /Draft conflict: reload and retry/);
      assert.match(sql, /always_visible/);
    }
  });

  it("TypeScript PERMISSION_CODES includes cms.search_filters.manage", () => {
    const rbac = readFileSync(path.join(repoRoot, "src/types/rbac.ts"), "utf8");
    assert.match(rbac, /"cms\.search_filters\.manage"/);
  });

  it("database.types.ts exposes search filter settings and RPCs", () => {
    const types = readFileSync(
      path.join(repoRoot, "src/types/database.types.ts"),
      "utf8",
    );
    assert.match(types, /cms_search_filter_settings:/);
    assert.match(types, /admin_save_cms_search_filter_draft:/);
    assert.match(types, /admin_publish_cms_search_filter_settings:/);
    assert.match(types, /public_get_published_search_filter_settings:/);
  });

  it("CMS settings route and nav wire cms.search_filters.manage", () => {
    const page = readFileSync(
      path.join(
        repoRoot,
        "src/app/cmsadmin/dashboard/settings/search-filters/page.tsx",
      ),
      "utf8",
    );
    const actions = readFileSync(
      path.join(
        repoRoot,
        "src/app/cmsadmin/dashboard/settings/search-filters/actions.ts",
      ),
      "utf8",
    );
    const shell = readFileSync(
      path.join(repoRoot, "src/components/cms/CmsDashboardShell.tsx"),
      "utf8",
    );
    assert.match(page, /canManageSearchFiltersSettings/);
    assert.match(actions, /admin_save_cms_search_filter_draft/);
    assert.match(actions, /p_expected_draft_version/);
    assert.match(actions, /admin_publish_cms_search_filter_settings/);
    assert.match(shell, /\/cmsadmin\/dashboard\/settings\/search-filters/);
    assert.match(shell, /cms\.search_filters\.manage/);
  });
});
