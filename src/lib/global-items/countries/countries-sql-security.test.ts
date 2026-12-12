import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { canManageGlobalItems } from "@/lib/global-items/permissions";
import { PERMISSION_CODES, type VerifiedStaffContext } from "@/types/rbac";

const repoRoot = process.cwd();
const fullSchema = readFileSync(path.join(repoRoot, "database-ngk.sql"), "utf8");
const patchSql = readFileSync(path.join(repoRoot, "database-ngk-patch.sql"), "utf8");
const dbTypes = readFileSync(path.join(repoRoot, "src/types/database.types.ts"), "utf8");

function staff(partial: Partial<VerifiedStaffContext> = {}): VerifiedStaffContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    email: "staff@ngktours.com",
    fullName: "Staff User",
    status: "active",
    accountType: "staff",
    roleSlugs: ["content_manager"],
    permissions: [],
    ...partial,
  };
}

function extractSeedRows(sql: string): Array<{ alpha2: string; alpha3: string; flag: string }> {
  const startMarker = "INSERT INTO public.cms_global_countries (";
  const start = sql.indexOf(startMarker);
  assert.notEqual(start, -1, "Missing cms_global_countries seed block");
  const end = sql.indexOf("ON CONFLICT (code_alpha2) DO NOTHING;", start);
  assert.notEqual(end, -1, "Missing ON CONFLICT clause on countries seed");
  const block = sql.slice(start, end);
  const rows: Array<{ alpha2: string; alpha3: string; flag: string }> = [];
  const regex = /\('([A-Z]{2})',\s*'([A-Z]{3})',\s*'((?:''|[^'])+)',\s*'([a-z]{2})',\s*true,\s*\d+\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    rows.push({ alpha2: match[1], alpha3: match[2], flag: match[4] });
  }
  return rows;
}

describe("canManageGlobalItems permission helper", () => {
  it("denies null, undefined, and staff without cms.global_items.manage", () => {
    assert.equal(canManageGlobalItems(null), false);
    assert.equal(canManageGlobalItems(undefined), false);
    assert.equal(canManageGlobalItems(staff({ permissions: ["cms.content.manage"] })), false);
  });

  it("allows super_admin, admin, and staff with cms.global_items.manage", () => {
    assert.equal(canManageGlobalItems(staff({ roleSlugs: ["super_admin"] })), true);
    assert.equal(canManageGlobalItems(staff({ roleSlugs: ["admin"] })), true);
    assert.equal(
      canManageGlobalItems(staff({ permissions: ["cms.global_items.manage"] })),
      true,
    );
  });
});

describe("cms_global_countries SQL schema, RLS, grants, RPCs & ISO seed", () => {
  it("registers cms.global_items.manage in PERMISSION_CODES and database types", () => {
    assert.ok(PERMISSION_CODES.includes("cms.global_items.manage"));
    assert.match(dbTypes, /cms_global_countries:\s*\{/);
    assert.match(dbTypes, /public_list_enabled_global_countries:\s*\{/);
    assert.match(dbTypes, /admin_list_cms_global_countries:\s*\{/);
    assert.match(dbTypes, /admin_upsert_cms_global_country:\s*\{/);
    assert.match(dbTypes, /admin_set_cms_global_country_enabled:\s*\{/);
    assert.match(dbTypes, /admin_reorder_cms_global_countries:\s*\{/);
  });

  it("wires CMS navigation and protected Server Actions for Global Items → Countries", () => {
    const shell = readFileSync(
      path.join(repoRoot, "src/components/cms/CmsDashboardShell.tsx"),
      "utf8",
    );
    const actions = readFileSync(
      path.join(repoRoot, "src/app/cmsadmin/dashboard/global-items/countries/actions.ts"),
      "utf8",
    );
    const page = readFileSync(
      path.join(repoRoot, "src/app/cmsadmin/dashboard/global-items/countries/page.tsx"),
      "utf8",
    );

    assert.match(shell, /\/cmsadmin\/dashboard\/global-items\/countries/);
    assert.match(shell, /cms\.global_items\.manage/);
    assert.match(page, /canManageGlobalItems/);
    assert.match(actions, /getVerifiedCmsContext/);
    assert.match(actions, /canManageGlobalItems/);
    assert.match(actions, /enforceRateLimit/);
    assert.match(actions, /revalidateGlobalCountriesCache/);
  });

  it("vendors all 249 4:3 flag SVGs locally with MIT license and wires GlobalCountriesProvider into public layout", () => {
    const rows = extractSeedRows(fullSchema);
    assert.equal(rows.length, 249);
    const flagsDir = path.join(repoRoot, "public/flags/4x3");
    for (const row of rows) {
      const svgPath = path.join(flagsDir, `${row.flag}.svg`);
      assert.ok(existsSync(svgPath), `Missing vendored flag SVG: ${row.flag}.svg`);
      const svg = readFileSync(svgPath, "utf8");
      assert.match(svg, /<svg\b/i, `Invalid SVG content in ${row.flag}.svg`);
    }

    const licensePath = path.join(repoRoot, "public/flags/LICENSE-flag-icons.txt");
    const attributionPath = path.join(repoRoot, "public/flags/ATTRIBUTION.txt");
    assert.ok(existsSync(licensePath), "Missing public/flags/LICENSE-flag-icons.txt");
    assert.ok(existsSync(attributionPath), "Missing public/flags/ATTRIBUTION.txt");
    assert.match(readFileSync(licensePath, "utf8"), /MIT License/i);
    assert.match(readFileSync(attributionPath, "utf8"), /flag-icons/i);

    const publicLayout = readFileSync(
      path.join(repoRoot, "src/app/(public)/layout.tsx"),
      "utf8",
    );
    assert.match(publicLayout, /loadEnabledGlobalCountries/);
    assert.match(publicLayout, /GlobalCountriesProvider/);
  });

  it("migrates storefront and CMS country consumers off hardcoded lists", () => {
    const natSelect = readFileSync(
      path.join(repoRoot, "src/components/ui/NationalitySelect.tsx"),
      "utf8",
    );
    const hotelForm = readFileSync(
      path.join(repoRoot, "src/components/hotels/HotelSearchForm.tsx"),
      "utf8",
    );
    const stayPanel = readFileSync(
      path.join(repoRoot, "src/components/home/search/StaySearchPanel.tsx"),
      "utf8",
    );
    const checkout = readFileSync(
      path.join(repoRoot, "src/components/checkout/CheckoutTravellersClient.tsx"),
      "utf8",
    );
    const invoice = readFileSync(
      path.join(repoRoot, "src/components/checkout/UnifiedInvoiceView.tsx"),
      "utf8",
    );
    const destPage = readFileSync(
      path.join(repoRoot, "src/app/cmsadmin/dashboard/content/destinations/page.tsx"),
      "utf8",
    );
    const destClient = readFileSync(
      path.join(repoRoot, "src/components/cms/DestinationsManagementClient.tsx"),
      "utf8",
    );

    assert.doesNotMatch(natSelect, /ALL_NATIONALITIES/);
    assert.match(natSelect, /CountrySelect/);
    assert.doesNotMatch(hotelForm, /const nationalities\s*=/);
    assert.match(hotelForm, /useGlobalCountries/);
    assert.doesNotMatch(stayPanel, /const nationalities\s*=/);
    assert.match(stayPanel, /useGlobalCountries/);
    assert.match(checkout, /CountrySelect/);
    assert.match(checkout, /normalizeCountryValueForSave/);
    assert.match(invoice, /resolveCountryDisplayLabel/);
    assert.match(destPage, /loadEnabledGlobalCountries/);
    assert.match(destClient, /CountrySelect/);
  });

  for (const [label, sql] of [
    ["database-ngk.sql", fullSchema],
  ] as const) {
    it(`${label} defines permission seeds, table constraints, least-privilege grants, RLS, and RPCs`, () => {
      assert.match(sql, /'cms\.global_items\.manage'/);
      assert.match(sql, /\('super_admin',\s*'cms\.global_items\.manage'\)/);
      assert.match(sql, /\('admin',\s*'cms\.global_items\.manage'\)/);

      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.cms_global_countries/);
      assert.match(sql, /CONSTRAINT cms_global_countries_code_alpha2_key UNIQUE \(code_alpha2\)/);
      assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS cms_global_countries_code_alpha3_uidx/);
      assert.match(sql, /ALTER TABLE public\.cms_global_countries ENABLE ROW LEVEL SECURITY/);

      assert.match(
        sql,
        /REVOKE ALL ON TABLE public\.cms_global_countries FROM PUBLIC, anon, authenticated;/,
      );
      assert.match(
        sql,
        /GRANT SELECT ON TABLE public\.cms_global_countries TO anon, authenticated;/,
      );
      assert.match(
        sql,
        /CREATE POLICY cms_global_countries_select_public_enabled[\s\S]*?USING \(is_enabled = true\);/,
      );

      assert.match(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.public_list_enabled_global_countries\(\) TO anon, authenticated;/,
      );
      assert.match(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_list_cms_global_countries\(\) TO authenticated;/,
      );
      assert.match(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_upsert_cms_global_country\(uuid, text, text, text, text, boolean, integer\) TO authenticated;/,
      );
      assert.match(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_set_cms_global_country_enabled\(uuid, boolean\) TO authenticated;/,
      );
      assert.match(
        sql,
        /GRANT EXECUTE ON FUNCTION public\.admin_reorder_cms_global_countries\(uuid\[\]\) TO authenticated;/,
      );
      assert.match(sql, /'cms\.global_countries\.create'/);
      assert.match(sql, /'cms\.global_countries\.update'/);
      assert.match(sql, /'cms\.global_countries\.toggle'/);
      assert.match(sql, /'cms\.global_countries\.reorder'/);
    });

    it(`${label} seeds all 249 unique ISO 3166-1 countries with matching lowercase flag keys`, () => {
      const rows = extractSeedRows(sql);
      assert.equal(rows.length, 249);
      const a2 = new Set(rows.map((r) => r.alpha2));
      const a3 = new Set(rows.map((r) => r.alpha3));
      assert.equal(a2.size, 249, "Duplicate alpha-2 code in seed");
      assert.equal(a3.size, 249, "Duplicate alpha-3 code in seed");
      for (const row of rows) {
        assert.equal(row.flag, row.alpha2.toLowerCase());
      }
      assert.ok(a2.has("AE"));
      assert.ok(a2.has("PK"));
      assert.ok(a2.has("IN"));
      assert.ok(a2.has("GB"));
      assert.ok(a2.has("US"));
    });
  }
});
