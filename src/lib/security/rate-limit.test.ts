import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { authRateLimitMessage, clientIpFromHeaders } from "@/lib/security/rate-limit-format";
import { consumeRateLimit } from "@/lib/security/rate-limit-memory";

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

  it("falls back to x-real-ip then unknown", () => {
    assert.equal(
      clientIpFromHeaders(new Headers({ "x-real-ip": "198.51.100.7" })),
      "198.51.100.7",
    );
    assert.equal(clientIpFromHeaders(new Headers()), "unknown");
  });
});

describe("memory sliding-window rate limit (auth fallback backend)", () => {
  it("allows requests under the limit then blocks", () => {
    const key = `test:auth:${Date.now()}:${Math.random()}`;
    const first = consumeRateLimit({ key, limit: 2, windowMs: 60_000 });
    const second = consumeRateLimit({ key, limit: 2, windowMs: 60_000 });
    const third = consumeRateLimit({ key, limit: 2, windowMs: 60_000 });

    assert.equal(first.allowed, true);
    assert.equal(second.allowed, true);
    assert.equal(third.allowed, false);
    assert.ok(third.retryAfterMs > 0);
  });
});
