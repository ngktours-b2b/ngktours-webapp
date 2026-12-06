import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Must stay aligned with admin_write_cms_media_audit_log action allowlist
 * in database-ngk.sql / database-ngk-patch.sql.
 */
const ALLOWED_MEDIA_AUDIT_ACTIONS = new Set([
  "cms.media.upload",
  "cms.media.update",
  "cms.media.delete",
  "cms.media.replace",
]);

function isAllowedMediaAuditAction(action: string): boolean {
  return ALLOWED_MEDIA_AUDIT_ACTIONS.has(action);
}

describe("media audit action allowlist", () => {
  it("accepts only authorized media audit actions", () => {
    for (const action of ALLOWED_MEDIA_AUDIT_ACTIONS) {
      assert.equal(isAllowedMediaAuditAction(action), true);
    }
  });

  it("rejects forged or unrelated audit actions", () => {
    assert.equal(isAllowedMediaAuditAction("audit.forge"), false);
    assert.equal(isAllowedMediaAuditAction("cms.branding.update"), false);
    assert.equal(isAllowedMediaAuditAction("cms.media.storage_settings.update"), false);
    assert.equal(isAllowedMediaAuditAction(""), false);
  });
});
