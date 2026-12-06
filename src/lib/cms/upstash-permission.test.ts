import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const repoRoot = process.cwd();

function readSql(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

describe("cms.upstash.manage permission seeds", () => {
  const fullSchema = readSql("database-ngk.sql");
  const patch = readSql("database-ngk-patch.sql");

  for (const [label, sql] of [
    ["database-ngk.sql", fullSchema],
    ["database-ngk-patch.sql", patch],
  ] as const) {
    it(`${label} seeds cms.upstash.manage for super_admin and admin`, () => {
      assert.match(sql, /'cms\.upstash\.manage'/);
      assert.match(sql, /Manage Upstash Redis/);
      assert.match(sql, /\('super_admin',\s*'cms\.upstash\.manage'\)/);
      assert.match(sql, /\('admin',\s*'cms\.upstash\.manage'\)/);
    });
  }

  it("TypeScript PERMISSION_CODES includes cms.upstash.manage", () => {
    const rbac = readFileSync(
      path.join(repoRoot, "src/types/rbac.ts"),
      "utf8",
    );
    assert.match(rbac, /"cms\.upstash\.manage"/);
  });
});
