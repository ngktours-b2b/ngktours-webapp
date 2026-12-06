import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  B2B_SELF_REGISTER_INITIAL_STATUS,
  canStorefrontAgentSignIn,
  requiresAdminActivation,
} from "@/lib/auth/b2b-registration-policy";

describe("B2B registration activation policy", () => {
  it("starts self-registered agents as invited", () => {
    assert.equal(B2B_SELF_REGISTER_INITIAL_STATUS, "invited");
    assert.equal(requiresAdminActivation("invited"), true);
    assert.equal(canStorefrontAgentSignIn("invited"), false);
  });

  it("allows sign-in only after admin sets status to active", () => {
    assert.equal(canStorefrontAgentSignIn("active"), true);
    assert.equal(requiresAdminActivation("active"), false);
  });

  it("blocks suspended and deactivated agents", () => {
    assert.equal(canStorefrontAgentSignIn("suspended"), false);
    assert.equal(canStorefrontAgentSignIn("deactivated"), false);
  });
});
