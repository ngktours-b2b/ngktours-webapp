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

  // Latest database-ngk-patch.sql is incremental and may cover unrelated deltas
  // (e.g. media RLS). Upstash permission remains seeded in the full schema.
  it("database-ngk.sql seeds cms.upstash.manage for super_admin and admin", () => {
    assert.match(fullSchema, /'cms\.upstash\.manage'/);
    assert.match(fullSchema, /Manage Upstash Redis/);
    assert.match(fullSchema, /\('super_admin',\s*'cms\.upstash\.manage'\)/);
    assert.match(fullSchema, /\('admin',\s*'cms\.upstash\.manage'\)/);
  });

  it("TypeScript PERMISSION_CODES includes cms.upstash.manage", () => {
    const rbac = readFileSync(
      path.join(repoRoot, "src/types/rbac.ts"),
      "utf8",
    );
    assert.match(rbac, /"cms\.upstash\.manage"/);
  });
});
