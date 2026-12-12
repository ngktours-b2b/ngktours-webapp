import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const repoRoot = process.cwd();

function readSql(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

describe("cms.locales.manage permission seeds", () => {
  it("full schema seeds cms.locales.manage for super_admin and admin", () => {
    for (const file of ["database-ngk.sql"]) {
      const sql = readSql(file);
      assert.match(sql, /'cms\.locales\.manage'/);
      assert.match(sql, /\('super_admin',\s*'cms\.locales\.manage'\)/);
      assert.match(sql, /\('admin',\s*'cms\.locales\.manage'\)/);
      assert.match(sql, /SET CONSTRAINTS ALL IMMEDIATE/);
      assert.match(sql, /ENABLE ROW LEVEL SECURITY must run BEFORE/);
    }
  });

  it("TypeScript PERMISSION_CODES includes cms.locales.manage", () => {
    const rbac = readFileSync(path.join(repoRoot, "src/types/rbac.ts"), "utf8");
    assert.match(rbac, /"cms\.locales\.manage"/);
  });
});
