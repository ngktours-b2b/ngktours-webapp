import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { authRateLimitMessage, clientIpFromHeaders } from "@/lib/security/rate-limit-format";

describe("rate limit helpers", () => {
  it("formats retry messaging", () => {
    assert.equal(authRateLimitMessage(500), "Too many attempts. Please wait 1 second and try again.");
    assert.equal(
      authRateLimitMessage(2500),
      "Too many attempts. Please wait 3 seconds and try again.",
    );
  });

  it("reads client IP from forwarded headers", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.10, 10.0.0.1",
    });
    assert.equal(clientIpFromHeaders(headers), "203.0.113.10");
  });
});
