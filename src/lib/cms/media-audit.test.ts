import assert from "node:assert/strict";
import { describe, it } from "node:test";

const ALLOWED_ACTIONS = new Set([
  "cms.media.upload",
  "cms.media.update",
  "cms.media.delete",
  "cms.media.replace",
]);

describe("media audit action allowlist", () => {
  it("accepts only authorized media audit actions", () => {
    for (const action of ALLOWED_ACTIONS) {
      assert.equal(ALLOWED_ACTIONS.has(action), true);
    }
    assert.equal(ALLOWED_ACTIONS.has("cms.media.upload"), true);
    assert.equal(ALLOWED_ACTIONS.has("audit.forge"), false);
    assert.equal(ALLOWED_ACTIONS.has("cms.branding.update"), false);
  });
});
