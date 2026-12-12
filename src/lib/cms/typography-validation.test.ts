import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { canManageTypographySettings } from "@/lib/cms/typography-permissions";
import {
  buildTypographyCssVars,
  resolveTypographySettingsWithFallback,
  validateTypographyScopeConfig,
  validateTypographySettingsInput,
} from "@/lib/cms/typography-validation";
import type { VerifiedStaffContext } from "@/types/rbac";
import {
  DEFAULT_CMS_TYPOGRAPHY_CONFIG,
  DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
  DEFAULT_TYPOGRAPHY_SETTINGS,
  TYPOGRAPHY_FONT_REGISTRY,
  TYPOGRAPHY_SUPPORTED_WEIGHTS,
  type TypographyScopeConfig,
} from "@/types/typography";

function makeStaff(overrides: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    email: "staff@ngktours.com",
    fullName: "Staff User",
    status: "active",
    accountType: "staff",
    roleSlugs: [],
    permissions: [],
    ...overrides,
  };
}

describe("Typography defaults & font registry", () => {
  it("exposes only Alexandria in TYPOGRAPHY_FONT_REGISTRY with weights 100..900", () => {
    assert.deepEqual(Object.keys(TYPOGRAPHY_FONT_REGISTRY), ["alexandria"]);
    assert.equal(TYPOGRAPHY_FONT_REGISTRY.alexandria.label, "Alexandria");
    assert.equal(
      TYPOGRAPHY_FONT_REGISTRY.alexandria.cssStack,
      "var(--font-app), ui-sans-serif, system-ui, sans-serif",
    );
    assert.deepEqual(
      TYPOGRAPHY_FONT_REGISTRY.alexandria.supportedWeights,
      [...TYPOGRAPHY_SUPPORTED_WEIGHTS],
    );
  });

  it("matches exact storefront and CMS default configurations (font family only)", () => {
    assert.deepEqual(DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, {
      fontFamily: "alexandria",
    });

    assert.deepEqual(DEFAULT_CMS_TYPOGRAPHY_CONFIG, {
      fontFamily: "alexandria",
    });

    const validated = validateTypographySettingsInput({
      storefront: DEFAULT_TYPOGRAPHY_SETTINGS.storefront,
      cms: DEFAULT_TYPOGRAPHY_SETTINGS.cms,
    });
    assert.equal(validated.ok, true);
  });
});

describe("Typography scope & settings validation", () => {
  it("validates independent storefront and CMS font-family configurations", () => {
    const storefront: TypographyScopeConfig = { fontFamily: "alexandria" };
    const cms: TypographyScopeConfig = { fontFamily: "alexandria" };

    const result = validateTypographySettingsInput({ storefront, cms });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.deepEqual(result.value.storefront, storefront);
      assert.deepEqual(result.value.cms, cms);
    }
  });

  it("rejects arbitrary font families, URLs, and raw CSS stacks", () => {
    for (const badFont of [
      "inter",
      "Alexandria",
      "Roboto, sans-serif",
      "https://fonts.googleapis.com/css2?family=Inter",
      "var(--font-app)",
      "",
      123,
      null,
    ]) {
      const res = validateTypographyScopeConfig(
        { fontFamily: badFont },
        "storefront",
      );
      assert.equal(res.ok, false, `Expected fontFamily=${String(badFont)} to fail`);
    }
  });

  it("rejects legacy size/weight keys on save payloads", () => {
    const withLegacy = validateTypographyScopeConfig(
      {
        fontFamily: "alexandria",
        bodyWeight: 400,
        h1SizePx: 36,
      },
      "storefront",
    );
    assert.equal(withLegacy.ok, false);
  });

  it("rejects malformed structures and unknown keys", () => {
    for (const badPayload of [null, undefined, [], "invalid", 42, {}]) {
      assert.equal(validateTypographyScopeConfig(badPayload, "storefront").ok, false);
      assert.equal(validateTypographySettingsInput(badPayload).ok, false);
    }

    const withExtraScopeKey = validateTypographyScopeConfig(
      { fontFamily: "alexandria", customCss: "body{color:red}" },
      "storefront",
    );
    assert.equal(withExtraScopeKey.ok, false);

    const withExtraTopKey = validateTypographySettingsInput({
      storefront: DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
      cms: DEFAULT_CMS_TYPOGRAPHY_CONFIG,
      extra: {},
    });
    assert.equal(withExtraTopKey.ok, false);
  });

  it("falls back safely to defaults when stored data is missing or invalid", () => {
    const missing = resolveTypographySettingsWithFallback(null);
    assert.deepEqual(missing.storefront, DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG);
    assert.deepEqual(missing.cms, DEFAULT_CMS_TYPOGRAPHY_CONFIG);
    assert.equal(missing.updatedAt, null);
    assert.equal(missing.updatedBy, null);

    const partial = resolveTypographySettingsWithFallback({
      storefront_config: { fontFamily: "evil-font" },
      cms_config: { fontFamily: "alexandria" },
      updated_at: "2026-12-12T00:00:00Z",
      updated_by: "00000000-0000-4000-8000-000000000001",
    });
    assert.deepEqual(partial.storefront, DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG);
    assert.deepEqual(partial.cms, { fontFamily: "alexandria" });
    assert.equal(partial.updatedAt, "2026-12-12T00:00:00Z");
  });

  it("preserves fontFamily from legacy stored configs and ignores size/weight keys", () => {
    const resolved = resolveTypographySettingsWithFallback({
      storefront_config: {
        fontFamily: "alexandria",
        bodyWeight: 400,
        headingWeight: 700,
        bodySizePx: 16,
        h1SizePx: 48,
        letterSpacingEm: 0.02,
      },
      cms_config: {
        fontFamily: "alexandria",
        headingWeight: 600,
        h1SizePx: 28,
      },
    });
    assert.deepEqual(resolved.storefront, { fontFamily: "alexandria" });
    assert.deepEqual(resolved.cms, { fontFamily: "alexandria" });
  });

  it("maps validated config to only --font-family using code-owned font stack", () => {
    const vars = buildTypographyCssVars(DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG);
    assert.deepEqual(vars, {
      "--font-family": "var(--font-app), ui-sans-serif, system-ui, sans-serif",
    });

    const cmsVars = buildTypographyCssVars(DEFAULT_CMS_TYPOGRAPHY_CONFIG);
    assert.deepEqual(cmsVars, {
      "--font-family": "var(--font-app), ui-sans-serif, system-ui, sans-serif",
    });
  });
});

describe("Typography permission helper", () => {
  it("authorizes super_admin and explicit cms.typography.manage only", () => {
    assert.equal(canManageTypographySettings(null), false);
    assert.equal(canManageTypographySettings(undefined), false);
    assert.equal(canManageTypographySettings(makeStaff()), false);
    assert.equal(
      canManageTypographySettings(makeStaff({ roleSlugs: ["admin"] })),
      false,
    );
    assert.equal(
      canManageTypographySettings(makeStaff({ roleSlugs: ["content_manager"] })),
      false,
    );
    assert.equal(
      canManageTypographySettings(makeStaff({ roleSlugs: ["super_admin"] })),
      true,
    );
    assert.equal(
      canManageTypographySettings(
        makeStaff({ roleSlugs: ["admin"], permissions: ["cms.typography.manage"] }),
      ),
      true,
    );
    assert.equal(
      canManageTypographySettings(
        makeStaff({ permissions: ["cms.typography.manage"] }),
      ),
      true,
    );
  });
});

describe("Typography SQL schema & static security definitions", () => {
  const repoRoot = process.cwd();

  it("keeps database-ngk.sql and database-ngk-patch.sql consistent for font-family-only typography", () => {
    for (const file of ["database-ngk.sql", "database-ngk-patch.sql"]) {
      const sql = readFileSync(path.join(repoRoot, file), "utf8");
      assert.match(sql, /'cms\.typography\.manage'/);
      assert.match(sql, /\('super_admin',\s*'cms\.typography\.manage'\)/);
      assert.match(sql, /\('admin',\s*'cms\.typography\.manage'\)/);
      assert.doesNotMatch(sql, /\('content_manager',\s*'cms\.typography\.manage'\)/);
      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.cms_typography_settings/);
      assert.match(sql, /ALTER TABLE public\.cms_typography_settings ENABLE ROW LEVEL SECURITY/);
      assert.match(sql, /REVOKE ALL ON TABLE public\.cms_typography_settings FROM PUBLIC, anon, authenticated/);
      assert.match(sql, /GRANT SELECT ON TABLE public\.cms_typography_settings TO anon, authenticated/);
      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_update_cms_typography_settings/);
      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_reset_cms_typography_settings/);
      assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_update_cms_typography_settings\(jsonb, jsonb\) FROM PUBLIC, anon, authenticated, service_role/);
      assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_update_cms_typography_settings\(jsonb, jsonb\) TO authenticated/);
      assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_reset_cms_typography_settings\(\) FROM PUBLIC, anon, authenticated, service_role/);
      assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_reset_cms_typography_settings\(\) TO authenticated/);
      assert.match(sql, /'cms\.typography\.update'/);
      assert.match(sql, /'cms\.typography\.reset'/);
      const defaultFnMatch = sql.match(
        /CREATE OR REPLACE FUNCTION public\.cms_default_typography_scope_config[\s\S]*?END;\s*\$\$/,
      );
      assert.ok(defaultFnMatch, `Expected cms_default_typography_scope_config in ${file}`);
      assert.match(
        defaultFnMatch[0],
        /jsonb_build_object\(\s*'fontFamily',\s*'alexandria'\s*\)/,
      );
      assert.doesNotMatch(defaultFnMatch[0], /bodySizePx|headingWeight|letterSpacingEm/);

      const validateFnMatch = sql.match(
        /CREATE OR REPLACE FUNCTION public\.cms_validate_typography_scope_config[\s\S]*?END;\s*\$\$/,
      );
      assert.ok(validateFnMatch, `Expected cms_validate_typography_scope_config in ${file}`);
      assert.match(validateFnMatch[0], /ARRAY\['fontFamily'\]/);
      assert.doesNotMatch(validateFnMatch[0], /bodySizePx|headingWeight|letterSpacingEm/);
    }
  });

  it("wires CMS settings route, actions, and nav to cms.typography.manage", () => {
    const page = readFileSync(
      path.join(repoRoot, "src/app/cmsadmin/dashboard/settings/typography/page.tsx"),
      "utf8",
    );
    const actions = readFileSync(
      path.join(repoRoot, "src/app/cmsadmin/dashboard/settings/typography/actions.ts"),
      "utf8",
    );
    const shell = readFileSync(
      path.join(repoRoot, "src/components/cms/CmsDashboardShell.tsx"),
      "utf8",
    );
    const client = readFileSync(
      path.join(repoRoot, "src/components/cms/TypographySettingsClient.tsx"),
      "utf8",
    );
    assert.match(page, /canManageTypographySettings/);
    assert.match(page, /loadFreshTypographySettings/);
    assert.match(actions, /canManageTypographySettings/);
    assert.match(actions, /enforceRateLimit/);
    assert.match(actions, /admin_update_cms_typography_settings/);
    assert.match(actions, /admin_reset_cms_typography_settings/);
    assert.match(actions, /CMS_TYPOGRAPHY_CACHE_TAG/);
    assert.match(shell, /\/cmsadmin\/dashboard\/settings\/typography/);
    assert.match(shell, /cms\.typography\.manage/);
    assert.match(client, /Font Family/);
    assert.doesNotMatch(client, /Body Font Size/);
    assert.doesNotMatch(client, /Heading Weight/);
    assert.doesNotMatch(client, /Line Height/);
  });

  it("restores independent component typography and keeps only --font-family centralized", () => {
    const typographyCss = readFileSync(
      path.join(repoRoot, "src/styles/common/typography/typography.css"),
      "utf8",
    );
    assert.match(typographyCss, /var\(--font-family\)/);
    assert.doesNotMatch(typographyCss, /--font-size-h1/);
    assert.doesNotMatch(typographyCss, /--font-weight-heading/);
    assert.doesNotMatch(typographyCss, /--line-height-heading/);
    assert.doesNotMatch(typographyCss, /--letter-spacing-base/);

    const tourCardCss = readFileSync(
      path.join(repoRoot, "src/styles/categories/tours/tour-card.css"),
      "utf8",
    );
    assert.match(tourCardCss, /\.tour-card-title\s*\{[\s\S]*?font-size:\s*16\.5px/);
    assert.match(tourCardCss, /\.tour-card-title\s*\{[\s\S]*?font-weight:\s*700/);
    assert.match(tourCardCss, /\.tour-card-title\s*\{[\s\S]*?line-height:\s*1\.35/);
    assert.doesNotMatch(tourCardCss, /var\(--font-size-h4/);
    assert.doesNotMatch(tourCardCss, /var\(--font-weight-heading/);

    const heroCss = readFileSync(
      path.join(repoRoot, "src/styles/pages/home/hero.css"),
      "utf8",
    );
    assert.match(heroCss, /font-size:clamp\(24px,6\.6vw,32px\)/);
    assert.match(heroCss, /font-weight:800/);
    assert.doesNotMatch(heroCss, /var\(--font-size-h1/);

    const searchCss = readFileSync(
      path.join(repoRoot, "src/styles/common/search/category-search.css"),
      "utf8",
    );
    assert.match(searchCss, /font-size:\s*1\.125rem/);
    assert.doesNotMatch(searchCss, /var\(--font-size-h4/);

    const detailCss = readFileSync(
      path.join(repoRoot, "src/styles/common/detail/category-detail.css"),
      "utf8",
    );
    assert.match(detailCss, /font-size:\s*clamp\(1\.125rem,\s*2vw,\s*1\.875rem\)/);
    assert.match(detailCss, /font-weight:\s*600/);
    assert.doesNotMatch(detailCss, /var\(--font-size-h1/);
  });
});
