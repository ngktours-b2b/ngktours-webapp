import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { buildLoginOtpEmailContent } from "@/lib/email/login-otp-content";
import { sanitizeHtmlForTransport } from "@/lib/email/sanitize-html-for-transport";
import { sanitizeRenderedEmailHtml } from "@/lib/email/render-template";
import { buildOutboundEmailContent } from "@/lib/email/outbound-content";

type CapturedFetch = {
  url: string;
  html: string | null;
};

const originalFetch = globalThis.fetch;
const transportModuleUrl = pathToFileURL(
  path.resolve("src/lib/email/sanitize-html-for-transport.ts"),
).href;

function installFetchCapture(handler: (capture: CapturedFetch) => void): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    let html: string | null = null;
    if (typeof init?.body === "string") {
      const parsed = JSON.parse(init.body) as {
        html?: string;
        HtmlBody?: string;
      };
      html = parsed.html ?? parsed.HtmlBody ?? null;
    }
    handler({ url, html });
    if (url.includes("api.resend.com")) {
      return new Response(JSON.stringify({ id: "re_test" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ MessageID: "pm_test" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
}

function assertSanitizedTransportHtml(html: string | null): asserts html is string {
  assert.ok(html);
  assert.equal(html, sanitizeRenderedEmailHtml(html));
  assert.equal(html.toLowerCase().includes("javascript:"), false);
  assert.equal(html.includes("<script"), false);
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.restoreAll();
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM_EMAIL;
  delete process.env.RESEND_FROM_NAME;
  delete process.env.POSTMARK_SERVER_TOKEN;
  delete process.env.POSTMARK_FROM_EMAIL;
  delete process.env.POSTMARK_FROM_NAME;
  delete process.env.POSTMARK_MESSAGE_STREAM;
});

describe("sanitizeHtmlForTransport", () => {
  it("preserves legitimate OTP markup and verify links", () => {
    const built = buildLoginOtpEmailContent({
      guestName: "Alex Traveler",
      otpCode: "123456",
      expiresMinutes: 10,
      verifyUrl: "https://ngktours.com/verify-code?t=token",
    });
    const cleaned = sanitizeHtmlForTransport(built.html);
    assert.match(cleaned, /href="https:\/\/ngktours\.com\/verify-code\?t=token"/);
    assert.ok(cleaned.includes("123456"));
    assert.equal(cleaned.includes("<script"), false);
  });

  it("strips active content and fails closed on empty output", () => {
    const cleaned = sanitizeHtmlForTransport(
      `<p>Hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a>`,
    );
    assert.equal(cleaned.toLowerCase().includes("javascript:"), false);
    assert.equal(cleaned.includes("<script"), false);
    assert.throws(() => sanitizeHtmlForTransport("   "), /empty output|sanitization/i);
  });
});

describe("login MFA env path sanitizes before provider dispatch", () => {
  it("sanitizes HTML before Resend dispatch", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@ngktours.com";
    process.env.RESEND_FROM_NAME = "NGK Tours";

    const captures: CapturedFetch[] = [];
    installFetchCapture((capture) => captures.push(capture));

    const { sendLoginOtpEmail } = await import("@/lib/auth/login-mfa");
    const result = await sendLoginOtpEmail({
      email: "alex@example.com",
      fullName: "Alex",
      code: "654321",
    });

    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.emailDelivered, true);
    const resend = captures.find((item) => item.url.includes("api.resend.com"));
    assertSanitizedTransportHtml(resend?.html ?? null);
    assert.ok(resend!.html!.includes("654321"));
    assert.match(resend!.html!, /href="https?:\/\/[^"]+\/verify-code\?t=/);
  });

  it("sanitizes HTML before Postmark dispatch", async () => {
    process.env.POSTMARK_SERVER_TOKEN = "pm_test_token";
    process.env.POSTMARK_FROM_EMAIL = "noreply@ngktours.com";
    process.env.POSTMARK_FROM_NAME = "NGK Tours";

    const captures: CapturedFetch[] = [];
    installFetchCapture((capture) => captures.push(capture));

    const { sendLoginOtpEmail } = await import("@/lib/auth/login-mfa");
    const result = await sendLoginOtpEmail({
      email: "sara@example.com",
      fullName: "Sara",
      code: "111222",
    });

    assert.equal(result.ok, true);
    const postmark = captures.find((item) =>
      item.url.includes("api.postmarkapp.com"),
    );
    assertSanitizedTransportHtml(postmark?.html ?? null);
    assert.ok(postmark!.html!.includes("111222"));
    assert.match(postmark!.html!, /href="https?:\/\/[^"]+\/verify-code\?t=/);
  });

  it("does not dispatch to providers when sanitization throws", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@ngktours.com";
    process.env.POSTMARK_SERVER_TOKEN = "pm_test_token";
    process.env.POSTMARK_FROM_EMAIL = "noreply@ngktours.com";

    mock.module(transportModuleUrl, {
      namedExports: {
        sanitizeHtmlForTransport() {
          throw new Error("forced sanitizer failure");
        },
      },
    });
    mock.module(pathToFileURL(path.resolve("src/lib/email/send-email.ts")).href, {
      namedExports: {
        async sendEmail() {
          return {
            ok: false,
            category: "otp_security",
            provider: null,
            fallbackUsed: false,
            messageId: null,
            error: "blocked in test",
            attempts: [],
          };
        },
      },
    });

    const captures: CapturedFetch[] = [];
    installFetchCapture((capture) => captures.push(capture));

    const { sendLoginOtpEmail } = await import(
      `${pathToFileURL(path.resolve("src/lib/auth/login-mfa.ts")).href}?failclosed=${Date.now()}`
    );
    await sendLoginOtpEmail({
      email: "alex@example.com",
      fullName: "Alex",
      code: "999888",
    });

    assert.equal(captures.length, 0);
  });
});

describe("CMS SMTP test email sanitizes before provider dispatch", () => {
  it("sanitizes HTML before Resend dispatch", async () => {
    const captures: CapturedFetch[] = [];
    installFetchCapture((capture) => captures.push(capture));

    const { sendSmtpProviderTestEmail } = await import("@/lib/cms/smtp");
    const result = await sendSmtpProviderTestEmail({
      provider: "resend",
      secret: "re_test_key",
      to: "ops@ngktours.com",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });

    assert.equal(result.ok, true);
    const resend = captures.find((item) => item.url.includes("api.resend.com"));
    assertSanitizedTransportHtml(resend?.html ?? null);
    assert.ok(resend!.html!.includes("Resend is connected"));
  });

  it("sanitizes HTML before Postmark dispatch", async () => {
    const captures: CapturedFetch[] = [];
    installFetchCapture((capture) => captures.push(capture));

    const { sendSmtpProviderTestEmail } = await import("@/lib/cms/smtp");
    const result = await sendSmtpProviderTestEmail({
      provider: "postmark",
      secret: "pm_test_token",
      to: "ops@ngktours.com",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
      messageStream: "outbound",
    });

    assert.equal(result.ok, true);
    const postmark = captures.find((item) =>
      item.url.includes("api.postmarkapp.com"),
    );
    assertSanitizedTransportHtml(postmark?.html ?? null);
    assert.ok(postmark!.html!.includes("Postmark is connected"));
  });

  it("does not dispatch when sanitization throws", async () => {
    mock.module(transportModuleUrl, {
      namedExports: {
        sanitizeHtmlForTransport() {
          throw new Error("forced sanitizer failure");
        },
      },
    });

    const captures: CapturedFetch[] = [];
    installFetchCapture((capture) => captures.push(capture));

    const { sendSmtpProviderTestEmail } = await import(
      `${pathToFileURL(path.resolve("src/lib/cms/smtp.ts")).href}?failclosed=${Date.now()}`
    );
    const result = await sendSmtpProviderTestEmail({
      provider: "resend",
      secret: "re_test_key",
      to: "ops@ngktours.com",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });

    assert.equal(result.ok, false);
    assert.equal(result.message, "Email HTML sanitization failed.");
    assert.equal(result.message.includes("forced sanitizer failure"), false);
    assert.equal(captures.length, 0);
  });
});

describe("CMS-template and contentAlreadyRendered paths still sanitize", () => {
  it("keeps contentAlreadyRendered sanitizing without re-interpolation", () => {
    const first = buildOutboundEmailContent({
      subject: "Hi {{name}}",
      html: `<p>{{name}}</p>`,
      text: "Hi {{name}}",
      variables: { name: "A & B" },
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;

    const second = buildOutboundEmailContent({
      subject: first.subject,
      html: `${first.html}<script>alert(1)</script>`,
      text: first.text,
      contentAlreadyRendered: true,
      variables: { name: "<script>x</script>" },
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.html.includes("<script>"), false);
    assert.equal(second.html.includes("{{name}}"), false);
  });
});
