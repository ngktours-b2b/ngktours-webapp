import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canManageSearchFiltersSettings } from "@/lib/cms/search-filters-permissions";
import type { VerifiedStaffContext } from "@/types/rbac";

function staff(partial: Partial<VerifiedStaffContext>): VerifiedStaffContext {
  return {
    userId: "user-1",
    email: "staff@example.com",
    fullName: "Staff",
    status: "active",
    accountType: "staff",
    roleSlugs: [],
    permissions: [],
    ...partial,
  };
}

describe("canManageSearchFiltersSettings", () => {
  it("denies null and empty staff", () => {
    assert.equal(canManageSearchFiltersSettings(null), false);
    assert.equal(canManageSearchFiltersSettings(staff({})), false);
  });

  it("allows super_admin and admin without listing the permission", () => {
    assert.equal(
      canManageSearchFiltersSettings(staff({ roleSlugs: ["super_admin"] })),
      true,
    );
    assert.equal(
      canManageSearchFiltersSettings(staff({ roleSlugs: ["admin"] })),
      true,
    );
  });

  it("allows staff with cms.search_filters.manage", () => {
    assert.equal(
      canManageSearchFiltersSettings(
        staff({ permissions: ["cms.search_filters.manage"] }),
      ),
      true,
    );
  });

  it("rejects staff without the permission", () => {
    assert.equal(
      canManageSearchFiltersSettings(
        staff({ permissions: ["cms.media.manage"] }),
      ),
      false,
    );
  });
});
