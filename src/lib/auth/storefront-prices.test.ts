import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canViewStorefrontPrices } from "@/lib/auth/storefront-prices";
import type { VerifiedStorefrontUser } from "@/types/rbac";

function user(
  partial: Partial<VerifiedStorefrontUser> &
    Pick<VerifiedStorefrontUser, "accountType">,
): VerifiedStorefrontUser {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    email: "a@example.com",
    fullName: "Agent",
    status: "active",
    roleSlugs: ["b2b_agent"],
    permissions: ["tms.agent.portal"],
    ...partial,
  };
}

describe("canViewStorefrontPrices", () => {
  it("denies anonymous and undefined", () => {
    assert.equal(canViewStorefrontPrices(null), false);
    assert.equal(canViewStorefrontPrices(undefined), false);
  });

  it("allows active agents and staff", () => {
    assert.equal(canViewStorefrontPrices(user({ accountType: "agent" })), true);
    assert.equal(
      canViewStorefrontPrices(
        user({
          accountType: "staff",
          roleSlugs: ["tms_admin"],
          permissions: ["tms.dashboard.view"],
        }),
      ),
      true,
    );
  });
});
