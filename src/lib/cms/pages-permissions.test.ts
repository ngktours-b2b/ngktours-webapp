import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canManageCmsPages } from "@/lib/cms/pages-permissions";
import { assertRegistryComplete } from "@/lib/cms/pages/templates/definitions";
import { validatePageSections } from "@/lib/cms/pages/validate-page-sections";
import { DEFAULT_HOME_SECTIONS } from "@/lib/cms/pages/default-layouts";
import type { VerifiedStaffContext } from "@/types/rbac";

function staff(partial: Partial<VerifiedStaffContext>): VerifiedStaffContext {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    email: "staff@example.com",
    fullName: "Staff User",
    status: "active",
    accountType: "staff",
    roleSlugs: [],
    permissions: [],
    ...partial,
  };
}

describe("canManageCmsPages", () => {
  it("denies null and empty staff", () => {
    assert.equal(canManageCmsPages(null), false);
    assert.equal(canManageCmsPages(staff({})), false);
  });

  it("allows super_admin and cms.pages.manage", () => {
    assert.equal(canManageCmsPages(staff({ roleSlugs: ["super_admin"] })), true);
    assert.equal(
      canManageCmsPages(staff({ permissions: ["cms.pages.manage"] })),
      true,
    );
  });

  it("does not treat cms.content.manage alone as enough", () => {
    assert.equal(
      canManageCmsPages(staff({ permissions: ["cms.content.manage"] })),
      false,
    );
  });
});

describe("section registry + validation", () => {
  it("has a registry entry for every allowlisted template key", () => {
    assert.doesNotThrow(() => assertRegistryComplete());
  });

  it("accepts the default home layout", () => {
    const result = validatePageSections(DEFAULT_HOME_SECTIONS);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.sections.length, DEFAULT_HOME_SECTIONS.length);
    }
  });

  it("rejects unknown template keys", () => {
    const result = validatePageSections([
      {
        id: "00000000-0000-4000-8000-000000000099",
        templateKey: "not_a_real_template",
        enabled: true,
        settings: {},
      },
    ]);
    assert.equal(result.ok, false);
  });

  it("rejects duplicate section ids", () => {
    const result = validatePageSections([
      DEFAULT_HOME_SECTIONS[0],
      { ...DEFAULT_HOME_SECTIONS[0], templateKey: "promo_banner" },
    ]);
    assert.equal(result.ok, false);
  });
});
