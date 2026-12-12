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
  TYPOGRAPHY_NUMERIC_BOUNDS,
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
      [100, 200, 300, 400, 500, 600, 700, 800, 900],
    );
  });

  it("matches exact storefront and CMS default configurations", () => {
    assert.deepEqual(DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, {
      fontFamily: "alexandria",
      bodyWeight: 400,
      headingWeight: 700,
      navWeight: 500,
      buttonWeight: 500,
      bodySizePx: 14,
      smallSizePx: 12,
      h1SizePx: 36,
      h2SizePx: 28,
      h3SizePx: 22,
      h4SizePx: 18,
      bodyLineHeight: 1.5,
      headingLineHeight: 1.2,
      letterSpacingEm: 0,
    });

    assert.deepEqual(DEFAULT_CMS_TYPOGRAPHY_CONFIG, {
      fontFamily: "alexandria",
      bodyWeight: 400,
      headingWeight: 600,
      navWeight: 500,
      buttonWeight: 500,
      bodySizePx: 14,
      smallSizePx: 12,
      h1SizePx: 28,
      h2SizePx: 22,
      h3SizePx: 18,
      h4SizePx: 16,
      bodyLineHeight: 1.5,
      headingLineHeight: 1.25,
      letterSpacingEm: 0,
    });

    const validated = validateTypographySettingsInput({
      storefront: DEFAULT_TYPOGRAPHY_SETTINGS.storefront,
      cms: DEFAULT_TYPOGRAPHY_SETTINGS.cms,
    });
    assert.equal(validated.ok, true);
  });
});

describe("Typography scope & settings validation", () => {
  it("validates independent storefront and CMS configurations", () => {
    const storefront: TypographyScopeConfig = {
      ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
      bodySizePx: 16,
      h1SizePx: 44,
      headingWeight: 800,
      letterSpacingEm: 0.02,
    };
    const cms: TypographyScopeConfig = {
      ...DEFAULT_CMS_TYPOGRAPHY_CONFIG,
      bodySizePx: 13,
      h1SizePx: 26,
      headingWeight: 500,
      letterSpacingEm: -0.01,
    };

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
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, fontFamily: badFont },
        "storefront",
      );
      assert.equal(res.ok, false, `Expected fontFamily=${String(badFont)} to fail`);
    }
  });

  it("accepts all supported weights (100..900) and rejects unsupported weights", () => {
    for (const weight of TYPOGRAPHY_SUPPORTED_WEIGHTS) {
      const res = validateTypographyScopeConfig(
        {
          ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG,
          bodyWeight: weight,
          headingWeight: weight,
          navWeight: weight,
          buttonWeight: weight,
        },
        "storefront",
      );
      assert.equal(res.ok, true, `Expected weight ${weight} to pass`);
    }

    for (const badWeight of [0, 50, 350, 450, 950, 1000, "400", NaN, Infinity]) {
      const res = validateTypographyScopeConfig(
        { ...DEFAULT_CMS_TYPOGRAPHY_CONFIG, bodyWeight: badWeight },
        "cms",
      );
      assert.equal(res.ok, false, `Expected weight=${String(badWeight)} to fail`);
    }
  });

  it("enforces exact minimum and maximum numeric boundaries", () => {
    const boundKeys = Object.keys(
      TYPOGRAPHY_NUMERIC_BOUNDS,
    ) as (keyof typeof TYPOGRAPHY_NUMERIC_BOUNDS)[];

    for (const key of boundKeys) {
      const { min, max, integer } = TYPOGRAPHY_NUMERIC_BOUNDS[key];

      const atMin = validateTypographyScopeConfig(
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, [key]: min },
        "storefront",
      );
      assert.equal(atMin.ok, true, `Expected ${key}=${min} (min) to pass`);

      const atMax = validateTypographyScopeConfig(
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, [key]: max },
        "storefront",
      );
      assert.equal(atMax.ok, true, `Expected ${key}=${max} (max) to pass`);

      const belowMin = validateTypographyScopeConfig(
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, [key]: min - (integer ? 1 : 0.01) },
        "storefront",
      );
      assert.equal(belowMin.ok, false, `Expected ${key} below min to fail`);

      const aboveMax = validateTypographyScopeConfig(
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, [key]: max + (integer ? 1 : 0.01) },
        "storefront",
      );
      assert.equal(aboveMax.ok, false, `Expected ${key} above max to fail`);

      if (integer) {
        const fractional = validateTypographyScopeConfig(
          { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, [key]: min + 0.5 },
          "storefront",
        );
        assert.equal(fractional.ok, false, `Expected fractional ${key} to fail`);
      }
    }
  });

  it("rejects NaN, Infinity, -Infinity, and stringified numbers", () => {
    for (const badNum of [NaN, Infinity, -Infinity, "14", "14px", "1.5", null]) {
      const resPx = validateTypographyScopeConfig(
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, bodySizePx: badNum },
        "storefront",
      );
      assert.equal(resPx.ok, false, `Expected bodySizePx=${String(badNum)} to fail`);

      const resLh = validateTypographyScopeConfig(
        { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, bodyLineHeight: badNum },
        "storefront",
      );
      assert.equal(resLh.ok, false, `Expected bodyLineHeight=${String(badNum)} to fail`);
    }
  });

  it("rejects malformed structures and unknown keys", () => {
    for (const badPayload of [null, undefined, [], "invalid", 42, {}]) {
      assert.equal(validateTypographyScopeConfig(badPayload, "storefront").ok, false);
      assert.equal(validateTypographySettingsInput(badPayload).ok, false);
    }

    const withExtraScopeKey = validateTypographyScopeConfig(
      { ...DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG, customCss: "body{color:red}" },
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

    const customCms: TypographyScopeConfig = {
      ...DEFAULT_CMS_TYPOGRAPHY_CONFIG,
      bodySizePx: 15,
    };
    const partial = resolveTypographySettingsWithFallback({
      storefront_config: { fontFamily: "evil-font" },
      cms_config: customCms,
      updated_at: "2026-12-12T00:00:00Z",
      updated_by: "00000000-0000-4000-8000-000000000001",
    });
    assert.deepEqual(partial.storefront, DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG);
    assert.deepEqual(partial.cms, customCms);
    assert.equal(partial.updatedAt, "2026-12-12T00:00:00Z");
  });

  it("maps validated config to all 14 CSS custom properties using code-owned font stack", () => {
    const vars = buildTypographyCssVars(DEFAULT_STOREFRONT_TYPOGRAPHY_CONFIG);
    assert.deepEqual(vars, {
      "--font-family": "var(--font-app), ui-sans-serif, system-ui, sans-serif",
      "--font-size-base": "14px",
      "--font-size-sm": "12px",
      "--font-size-h1": "36px",
      "--font-size-h2": "28px",
      "--font-size-h3": "22px",
      "--font-size-h4": "18px",
      "--font-weight-body": "400",
      "--font-weight-heading": "700",
      "--font-weight-nav": "500",
      "--btn-font-weight": "500",
      "--line-height": "1.5",
      "--line-height-heading": "1.2",
      "--letter-spacing-base": "0em",
    });

    const cmsVars = buildTypographyCssVars(DEFAULT_CMS_TYPOGRAPHY_CONFIG);
    assert.equal(cmsVars["--font-size-h1"], "28px");
    assert.equal(cmsVars["--font-weight-heading"], "600");
    assert.equal(cmsVars["--line-height-heading"], "1.25");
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

  it("keeps database-ngk.sql and database-ngk-patch.sql consistent for Phase 1", () => {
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
    assert.match(page, /canManageTypographySettings/);
    assert.match(page, /loadFreshTypographySettings/);
    assert.match(actions, /canManageTypographySettings/);
    assert.match(actions, /enforceRateLimit/);
    assert.match(actions, /admin_update_cms_typography_settings/);
    assert.match(actions, /admin_reset_cms_typography_settings/);
    assert.match(actions, /CMS_TYPOGRAPHY_CACHE_TAG/);
    assert.match(shell, /\/cmsadmin\/dashboard\/settings\/typography/);
    assert.match(shell, /cms\.typography\.manage/);
  });

  it("consumes all 14 typography CSS variables in production stylesheets outside Live Preview", () => {
    const css = [
      "src/styles/common/typography/typography.css",
      "src/styles/common/header/header.css",
      "src/styles/common/buttons/buttons.css",
      "src/styles/common/cards/featured-section.css",
      "src/styles/common/cards/cards.css",
      "src/styles/common/footer/footer.css",
      "src/styles/pages/home/hero.css",
      "src/styles/categories/tours/tour-card.css",
      "src/styles/common/search/category-search.css",
      "src/styles/common/detail/category-detail.css",
    ]
      .map((rel) => readFileSync(path.join(repoRoot, rel), "utf8"))
      .join("\n");

    const requiredVars = [
      "--font-family",
      "--font-size-base",
      "--font-size-sm",
      "--font-size-h1",
      "--font-size-h2",
      "--font-size-h3",
      "--font-size-h4",
      "--font-weight-body",
      "--font-weight-heading",
      "--font-weight-nav",
      "--btn-font-weight",
      "--line-height",
      "--line-height-heading",
      "--letter-spacing-base",
    ];

    for (const token of requiredVars) {
      assert.match(
        css,
        new RegExp(`var\\(${token.replace(/-/g, "\\-")}[,\\)]`),
        `Expected ${token} to be consumed by production CSS`,
      );
    }

    const tourCardCss = readFileSync(
      path.join(repoRoot, "src/styles/categories/tours/tour-card.css"),
      "utf8",
    );
    assert.match(tourCardCss, /\.tour-card-title\s*\{[\s\S]*?var\(--font-size-h4/);
    assert.match(tourCardCss, /\.tour-card-title\s*\{[\s\S]*?var\(--font-weight-heading/);
    assert.match(tourCardCss, /\.tour-card-title\s*\{[\s\S]*?var\(--line-height-heading/);
    assert.doesNotMatch(tourCardCss, /\.tour-card-title\s*\{[^}]*font-size:\s*16(\.5)?px/);
  });
});
