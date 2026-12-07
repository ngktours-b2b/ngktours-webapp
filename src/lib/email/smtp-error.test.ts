import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  buildSmtpConnectionTestRpcArgs,
  classifySmtpTransportError,
  toSafeSmtpConnectionTestMessage,
  toSafeSmtpLastTestMessage,
  toSafeSmtpSendTestMessage,
} from "@/lib/email/smtp-error";
import { sendViaPostmark, sendViaResend } from "@/lib/email/providers";
import {
  sendSmtpProviderTestEmail,
  testPostmarkConnection,
  testResendConnection,
} from "@/lib/cms/smtp";

const SECRET_API_KEY = "re_live_SECRETKEYVALUE123456";
const SECRET_TOKEN = "pm_server_SECRETTOKENVALUE789";
const SECRET_PASSWORD = "smtp-password-should-not-leak";
const SECRET_BEARER = `Bearer ${SECRET_API_KEY}`;

const originalFetch = globalThis.fetch;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function assertNoSecrets(value: string): void {
  assert.equal(value.includes(SECRET_API_KEY), false);
  assert.equal(value.includes(SECRET_TOKEN), false);
  assert.equal(value.includes(SECRET_PASSWORD), false);
  assert.equal(value.includes(SECRET_BEARER), false);
  assert.equal(value.toLowerCase().includes("authorization"), false);
  assert.equal(value.includes("smtp://user:"), false);
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("classifySmtpTransportError", () => {
  it("classifies timeout, DNS, network, and unknown without using raw messages", () => {
    const timeout = new Error(
      `The operation was aborted due to timeout ${SECRET_BEARER}`,
    );
    timeout.name = "TimeoutError";
    assert.equal(classifySmtpTransportError(timeout), "timeout");

    const dns = new TypeError(`fetch failed ${SECRET_API_KEY}`);
    (dns as Error & { cause?: unknown }).cause = Object.assign(
      new Error(`getaddrinfo ENOTFOUND api.resend.com ${SECRET_PASSWORD}`),
      { code: "ENOTFOUND" },
    );
    assert.equal(classifySmtpTransportError(dns), "dns");

    const network = new TypeError(
      `fetch failed smtp://user:${SECRET_PASSWORD}@mail.example`,
    );
    assert.equal(classifySmtpTransportError(network), "network");

    const unknown = new Error(
      `${SECRET_BEARER} password=${SECRET_PASSWORD} https://user:${SECRET_PASSWORD}@internal`,
    );
    assert.equal(classifySmtpTransportError(unknown), "unknown");
    assert.equal(classifySmtpTransportError("not-an-error"), "unknown");
  });
});

describe("connection tests keep success and HTTP status messages", () => {
  it("returns the existing Resend success and HTTP status messages", async () => {
    globalThis.fetch = (async () => jsonResponse(200, { data: [] })) as typeof fetch;
    const ok = await testResendConnection(SECRET_API_KEY);
    assert.equal(ok.ok, true);
    assert.equal(ok.message, "Resend API key accepted.");

    globalThis.fetch = (async () => jsonResponse(401, { message: SECRET_BEARER })) as typeof fetch;
    const rejected = await testResendConnection(SECRET_API_KEY);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.message, "Resend rejected the API key.");
    assertNoSecrets(rejected.message);

    globalThis.fetch = (async () =>
      jsonResponse(503, {
        message: SECRET_API_KEY,
        authorization: SECRET_BEARER,
      })) as typeof fetch;
    const status = await testResendConnection(SECRET_API_KEY);
    assert.equal(status.ok, false);
    assert.equal(status.message, "Resend responded with HTTP 503.");
    assertNoSecrets(status.message);
  });

  it("returns the existing Postmark success and HTTP status messages", async () => {
    globalThis.fetch = (async () => jsonResponse(200, { ID: 1 })) as typeof fetch;
    const ok = await testPostmarkConnection(SECRET_TOKEN);
    assert.equal(ok.ok, true);
    assert.equal(ok.message, "Postmark server token accepted.");

    globalThis.fetch = (async () =>
      jsonResponse(403, { Message: SECRET_TOKEN })) as typeof fetch;
    const rejected = await testPostmarkConnection(SECRET_TOKEN);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.message, "Postmark rejected the server token.");
    assertNoSecrets(rejected.message);

    globalThis.fetch = (async () =>
      jsonResponse(500, { Message: `token=${SECRET_TOKEN}` })) as typeof fetch;
    const status = await testPostmarkConnection(SECRET_TOKEN);
    assert.equal(status.ok, false);
    assert.equal(status.message, "Postmark responded with HTTP 500.");
    assertNoSecrets(status.message);
  });
});

describe("connection tests classify transport failures safely", () => {
  it("maps timeout, DNS, network, and unknown exceptions to safe messages", async () => {
    globalThis.fetch = (async () => {
      const error = new Error(`timed out ${SECRET_BEARER}`);
      error.name = "TimeoutError";
      throw error;
    }) as typeof fetch;
    const timeout = await testResendConnection(SECRET_API_KEY);
    assert.equal(timeout.message, "Resend connection failed (timeout).");
    assertNoSecrets(timeout.message);

    globalThis.fetch = (async () => {
      const error = new TypeError(`fetch failed ${SECRET_API_KEY}`);
      (error as Error & { cause?: unknown }).cause = Object.assign(
        new Error(`ENOTFOUND ${SECRET_PASSWORD}`),
        { code: "ENOTFOUND" },
      );
      throw error;
    }) as typeof fetch;
    const dns = await testPostmarkConnection(SECRET_TOKEN);
    assert.equal(dns.message, "Postmark connection failed (dns).");
    assertNoSecrets(dns.message);

    globalThis.fetch = (async () => {
      throw new TypeError(
        `fetch failed smtp://ops:${SECRET_PASSWORD}@smtp.example`,
      );
    }) as typeof fetch;
    const network = await testResendConnection(SECRET_API_KEY);
    assert.equal(network.message, "Resend connection failed (network).");
    assertNoSecrets(network.message);

    globalThis.fetch = (async () => {
      throw new Error(
        `${SECRET_BEARER} password=${SECRET_PASSWORD} https://user:${SECRET_PASSWORD}@host`,
      );
    }) as typeof fetch;
    const unknown = await testPostmarkConnection(SECRET_TOKEN);
    assert.equal(unknown.message, "Postmark connection failed (unknown).");
    assertNoSecrets(unknown.message);
  });
});

describe("send paths never return raw provider bodies or runtime errors", () => {
  it("does not return Resend JSON error bodies, API keys, or bearer tokens", async () => {
    globalThis.fetch = (async () =>
      jsonResponse(422, {
        message: `Invalid key ${SECRET_API_KEY}`,
        name: SECRET_BEARER,
        authorization: SECRET_BEARER,
      })) as typeof fetch;

    const result = await sendViaResend(SECRET_API_KEY, {
      to: "ops@ngktours.com",
      subject: "test",
      html: "<p>ok</p>",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });

    assert.equal(result.ok, false);
    assert.equal(result.error, "Resend send failed (HTTP 422).");
    assertNoSecrets(result.error ?? "");
    assert.equal((result.error ?? "").includes("Invalid key"), false);
  });

  it("does not return Postmark JSON error bodies, tokens, or URL credentials", async () => {
    globalThis.fetch = (async () =>
      jsonResponse(401, {
        Message: `Server token ${SECRET_TOKEN} rejected`,
        ErrorCode: 10,
        url: `https://user:${SECRET_PASSWORD}@api.postmarkapp.com/email`,
      })) as typeof fetch;

    const result = await sendViaPostmark(SECRET_TOKEN, {
      to: "ops@ngktours.com",
      subject: "test",
      html: "<p>ok</p>",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });

    assert.equal(result.ok, false);
    assert.equal(result.error, "Postmark send failed (authentication).");
    assertNoSecrets(result.error ?? "");
    assert.equal((result.error ?? "").includes("Server token"), false);
  });

  it("preserves successful test-email messages and provider message IDs", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes("api.resend.com")) {
        return jsonResponse(200, { id: "re_msg_123" });
      }
      return jsonResponse(200, { MessageID: "pm-msg-456" });
    }) as typeof fetch;

    const resend = await sendSmtpProviderTestEmail({
      provider: "resend",
      secret: SECRET_API_KEY,
      to: "ops@ngktours.com",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });
    assert.equal(resend.ok, true);
    assert.equal(resend.messageId, "re_msg_123");
    assert.equal(resend.message, "Test email sent via Resend (re_msg_123).");

    const postmark = await sendSmtpProviderTestEmail({
      provider: "postmark",
      secret: SECRET_TOKEN,
      to: "ops@ngktours.com",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });
    assert.equal(postmark.ok, true);
    assert.equal(postmark.messageId, "pm-msg-456");
    assert.equal(postmark.message, "Test email sent via Postmark (pm-msg-456).");
  });

  it("classifies send-path network failures without leaking exception text", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError(`fetch failed ${SECRET_BEARER} ${SECRET_PASSWORD}`);
    }) as typeof fetch;

    const result = await sendSmtpProviderTestEmail({
      provider: "resend",
      secret: SECRET_API_KEY,
      to: "ops@ngktours.com",
      fromEmail: "noreply@ngktours.com",
      fromName: "NGK Tours",
    });
    assert.equal(result.ok, false);
    assert.equal(result.message, "Resend send failed (network).");
    assertNoSecrets(result.message);
  });
});

describe("persisted SMTP test messages stay allowlisted", () => {
  it("builds RPC arguments with only safe connection-test messages", () => {
    const unsafe = buildSmtpConnectionTestRpcArgs("resend", {
      ok: false,
      message: `${SECRET_BEARER} password=${SECRET_PASSWORD} https://user:${SECRET_PASSWORD}@host`,
    });
    assert.equal(unsafe.p_provider, "resend");
    assert.equal(unsafe.p_ok, false);
    assert.equal(unsafe.p_message, "Resend connection failed (unknown).");
    assertNoSecrets(unsafe.p_message);

    const safe = buildSmtpConnectionTestRpcArgs("postmark", {
      ok: true,
      message: "Postmark server token accepted.",
    });
    assert.equal(safe.p_message, "Postmark server token accepted.");
  });

  it("strips historical raw last-test messages from the browser payload", () => {
    const sanitized = toSafeSmtpLastTestMessage(
      "resend",
      false,
      `fetch failed Authorization: ${SECRET_BEARER}`,
    );
    assert.equal(sanitized, "Resend connection failed (unknown).");
    assertNoSecrets(sanitized ?? "");

    assert.equal(
      toSafeSmtpLastTestMessage("resend", true, "Resend API key accepted."),
      "Resend API key accepted.",
    );
    assert.equal(
      toSafeSmtpConnectionTestMessage(
        "postmark",
        false,
        "Postmark responded with HTTP 429.",
      ),
      "Postmark responded with HTTP 429.",
    );
    assert.equal(
      toSafeSmtpSendTestMessage(
        "resend",
        false,
        `{"message":"${SECRET_API_KEY}"}`,
      ),
      "Resend send failed (unknown).",
    );
  });
});
