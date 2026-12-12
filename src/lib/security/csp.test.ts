import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildContentSecurityPolicy,
  createCspNonce,
  cspHasSource,
  extractCspNonce,
  getCspDirectiveValues,
  resolveCspConnectOrigins,
  resolveCspMediaOrigins,
} from "@/lib/security/csp";

const SAMPLE_ENV = {
  supabaseUrl: "https://poanykhlafxxbjspglqm.supabase.co",
  r2PublicUrl: "https://pub-9b18a5e2781c4a4b9daed844b79798cb.r2.dev",
  r2Endpoint: "https://dbcab83f2ce6ded0b43e839677613a18.r2.cloudflarestorage.com",
  r2AccountId: "dbcab83f2ce6ded0b43e839677613a18",
};

describe("createCspNonce", () => {
  it("generates non-empty base64-ish values", () => {
    const nonce = createCspNonce();
    assert.ok(nonce.length >= 16);
    assert.match(nonce, /^[A-Za-z0-9+/=]+$/);
  });

  it("generates a distinct nonce per call (not static)", () => {
    const samples = new Set(Array.from({ length: 20 }, () => createCspNonce()));
    assert.equal(samples.size, 20);
  });
});

describe("buildContentSecurityPolicy — production", () => {
  const nonce = "testNonceValue+/AB";
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: false,
    ...SAMPLE_ENV,
  });

  it("does not include unsafe-eval", () => {
    assert.equal(cspHasSource(csp, "script-src", "'unsafe-eval'"), false);
    assert.doesNotMatch(csp, /unsafe-eval/);
  });

  it("does not include unsafe-inline in script-src when nonce-based", () => {
    assert.equal(cspHasSource(csp, "script-src", "'unsafe-inline'"), false);
  });

  it("authorizes scripts with the provided nonce and strict-dynamic", () => {
    assert.equal(cspHasSource(csp, "script-src", `'nonce-${nonce}'`), true);
    assert.equal(cspHasSource(csp, "script-src", "'strict-dynamic'"), true);
    assert.equal(extractCspNonce(csp), nonce);
  });

  it("keeps style-src unsafe-inline without a style nonce", () => {
    assert.equal(cspHasSource(csp, "style-src", "'unsafe-inline'"), true);
    const styleSrc = getCspDirectiveValues(csp, "style-src").join(" ");
    assert.doesNotMatch(styleSrc, /nonce-/);
  });

  it("locks down object-src, base-uri, and frame-ancestors", () => {
    assert.equal(cspHasSource(csp, "object-src", "'none'"), true);
    assert.equal(cspHasSource(csp, "base-uri", "'self'"), true);
    assert.equal(cspHasSource(csp, "frame-ancestors", "'none'"), true);
  });

  it("includes upgrade-insecure-requests in production", () => {
    assert.ok(csp.includes("upgrade-insecure-requests"));
  });

  it("allows required application origins and omits unused vendors", () => {
    assert.equal(
      cspHasSource(csp, "connect-src", "https://poanykhlafxxbjspglqm.supabase.co"),
      true,
    );
    assert.equal(cspHasSource(csp, "connect-src", "https://*.supabase.co"), true);
    assert.equal(cspHasSource(csp, "connect-src", "wss://*.supabase.co"), true);
    assert.equal(
      cspHasSource(csp, "connect-src", "https://pub-9b18a5e2781c4a4b9daed844b79798cb.r2.dev"),
      true,
    );
    assert.equal(
      cspHasSource(
        csp,
        "connect-src",
        "https://dbcab83f2ce6ded0b43e839677613a18.r2.cloudflarestorage.com",
      ),
      true,
    );
    assert.equal(cspHasSource(csp, "img-src", "https://*.r2.dev"), true);
    assert.equal(cspHasSource(csp, "frame-src", "https://www.youtube.com"), true);
    assert.equal(cspHasSource(csp, "frame-src", "https://www.google.com"), true);

    // Not used by the browser app (server-only or unused embeds).
    assert.equal(csp.includes("upstash.io"), false);
    assert.equal(csp.includes("resend.com"), false);
    assert.equal(csp.includes("postmarkapp.com"), false);
    assert.equal(csp.includes("player.vimeo.com"), false);
    assert.equal(cspHasSource(csp, "img-src", "https:"), false);
  });

  it("serves all text and icon fonts from self without Google Fonts origins", () => {
    assert.equal(cspHasSource(csp, "font-src", "'self'"), true);
    assert.equal(cspHasSource(csp, "style-src", "https://fonts.googleapis.com"), false);
    assert.equal(cspHasSource(csp, "font-src", "https://fonts.gstatic.com"), false);
  });
});

describe("buildContentSecurityPolicy — development", () => {
  const nonce = "devNonceValue";
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: true,
    ...SAMPLE_ENV,
  });

  it("allows unsafe-eval for Next.js/React dev tooling", () => {
    assert.equal(cspHasSource(csp, "script-src", "'unsafe-eval'"), true);
  });

  it("still uses nonce-based script authorization (no script unsafe-inline)", () => {
    assert.equal(cspHasSource(csp, "script-src", `'nonce-${nonce}'`), true);
    assert.equal(cspHasSource(csp, "script-src", "'unsafe-inline'"), false);
  });

  it("does not force upgrade-insecure-requests on localhost", () => {
    assert.equal(csp.includes("upgrade-insecure-requests"), false);
  });
});

describe("origin resolvers", () => {
  it("derives R2 endpoint from account id when endpoint env is absent", () => {
    const origins = resolveCspMediaOrigins({
      r2PublicUrl: "https://media.ngktours.com",
      r2AccountId: "abc123",
    });
    assert.ok(origins.includes("https://media.ngktours.com"));
    assert.ok(origins.includes("https://abc123.r2.cloudflarestorage.com"));
    assert.ok(origins.includes("https://*.r2.dev"));
  });

  it("keeps connect-src self + supabase wildcards without env", () => {
    const origins = resolveCspConnectOrigins({});
    assert.deepEqual(
      origins.filter((value) => value.startsWith("'") || value.includes("supabase")),
      ["'self'", "https://*.supabase.co", "wss://*.supabase.co"],
    );
  });
});

describe("production CSP sample shapes stay nonce-bound", () => {
  it("two builds with different nonces do not share a script nonce", () => {
    const a = buildContentSecurityPolicy({ nonce: createCspNonce(), isDev: false });
    const b = buildContentSecurityPolicy({ nonce: createCspNonce(), isDev: false });
    assert.notEqual(extractCspNonce(a), extractCspNonce(b));
  });
});

describe("proxy CSP wiring and security headers (static)", () => {
  const repoRoot = process.cwd();
  const proxySrc = readFileSync(path.join(repoRoot, "src/proxy.ts"), "utf8");
  const nextConfigSrc = readFileSync(path.join(repoRoot, "next.config.ts"), "utf8");
  const layoutSrc = readFileSync(path.join(repoRoot, "src/app/layout.tsx"), "utf8");
  const verifyCodeSrc = readFileSync(
    path.join(repoRoot, "src/app/verify-code/route.ts"),
    "utf8",
  );

  it("generates a fresh nonce per request and stamps request + response CSP", () => {
    assert.match(proxySrc, /createCspNonce\s*\(/);
    assert.match(proxySrc, /requestHeaders\.set\("Content-Security-Policy", csp\)/);
    assert.match(proxySrc, /response\.headers\.set\("Content-Security-Policy", csp\)/);
    assert.match(proxySrc, /requestHeaders\.set\("x-nonce", nonce\)/);
    assert.match(proxySrc, /NODE_ENV === "development"/);
  });

  it("does not emit a static Content-Security-Policy from next.config", () => {
    assert.doesNotMatch(nextConfigSrc, /key:\s*"Content-Security-Policy"/);
    assert.match(nextConfigSrc, /Strict-Transport-Security/);
    assert.match(nextConfigSrc, /X-Frame-Options/);
    assert.match(nextConfigSrc, /X-Content-Type-Options/);
    assert.match(nextConfigSrc, /Referrer-Policy/);
    assert.match(nextConfigSrc, /Permissions-Policy/);
  });

  it("root layout opts into request-time rendering for nonce stamping", () => {
    assert.match(layoutSrc, /export const instant = false/);
    assert.match(layoutSrc, /await connection\s*\(/);
  });

  it("verify-code inline script consumes the per-request x-nonce", () => {
    assert.match(verifyCodeSrc, /x-nonce/);
    assert.match(verifyCodeSrc, /scriptNonceAttr/);
    assert.match(verifyCodeSrc, /<script\$\{scriptNonceAttr\}>/);
  });
});
