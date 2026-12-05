import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectMimeFromBytes,
  mimeMatchesDeclared,
} from "@/lib/media/mime";

describe("detectMimeFromBytes", () => {
  it("detects JPEG magic bytes", () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    assert.equal(detectMimeFromBytes(bytes), "image/jpeg");
  });

  it("detects PNG magic bytes", () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(detectMimeFromBytes(bytes), "image/png");
  });

  it("rejects mismatched declared MIME", () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const detected = detectMimeFromBytes(bytes);
    assert.equal(mimeMatchesDeclared("image/png", detected), false);
    assert.equal(mimeMatchesDeclared("image/jpeg", detected), true);
  });

  it("fails closed when magic bytes are unknown", () => {
    const bytes = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
    assert.equal(detectMimeFromBytes(bytes), null);
    assert.equal(mimeMatchesDeclared("image/jpeg", null), false);
  });
});
