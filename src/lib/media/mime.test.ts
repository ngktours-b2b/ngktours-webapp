import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectMimeFromBytes,
  isAllowedMimeType,
  mediaKindFromMime,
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

  it("detects WebP RIFF signature", () => {
    const bytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    assert.equal(detectMimeFromBytes(bytes), "image/webp");
  });

  it("detects GIF87a / GIF89a", () => {
    assert.equal(
      detectMimeFromBytes(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61])),
      "image/gif",
    );
    assert.equal(
      detectMimeFromBytes(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])),
      "image/gif",
    );
  });

  it("detects ICO header", () => {
    const bytes = new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x01]);
    assert.equal(detectMimeFromBytes(bytes), "image/x-icon");
  });

  it("detects SVG markup", () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    assert.equal(detectMimeFromBytes(svg), "image/svg+xml");
  });

  it("rejects mismatched declared MIME", () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const detected = detectMimeFromBytes(bytes);
    assert.equal(mimeMatchesDeclared("image/png", detected), false);
    assert.equal(mimeMatchesDeclared("image/jpeg", detected), true);
  });

  it("treats icon MIME aliases as equivalent", () => {
    assert.equal(mimeMatchesDeclared("image/vnd.microsoft.icon", "image/x-icon"), true);
    assert.equal(mimeMatchesDeclared("image/x-icon", "image/vnd.microsoft.icon"), true);
  });

  it("fails closed when magic bytes are unknown", () => {
    const bytes = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
    assert.equal(detectMimeFromBytes(bytes), null);
    assert.equal(mimeMatchesDeclared("image/jpeg", null), false);
  });
});

describe("mime helpers", () => {
  it("maps MIME to media kind and allowlist", () => {
    assert.equal(mediaKindFromMime("image/jpeg"), "image");
    assert.equal(mediaKindFromMime("application/pdf"), "other");
    assert.equal(isAllowedMimeType("image/png"), true);
    assert.equal(isAllowedMimeType("application/x-msdownload", ["image/png"]), false);
  });
});
