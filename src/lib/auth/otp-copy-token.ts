import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

type OtpCopyPayload = {
  c: string;
  e: number;
};

function signingSecret(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.OTP_COPY_SECRET?.trim() ||
    "ngk-otp-copy-dev-secret"
  );
}

function b64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signPayload(payloadB64: string): string {
  return createHmac("sha256", signingSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function createOtpCopyToken(code: string, ttlSeconds: number): string {
  const payload: OtpCopyPayload = {
    c: code.replace(/\D/g, "").slice(0, 6),
    e: Date.now() + ttlSeconds * 1000,
  };
  const payloadB64 = b64urlJson(payload);
  return `${payloadB64}.${signPayload(payloadB64)}`;
}

export function verifyOtpCopyToken(
  token: string,
): { ok: true; code: string } | { ok: false; error: string } {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: "Invalid copy link." };
  }
  const [payloadB64, sig] = parts;
  const expected = signPayload(payloadB64);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, error: "Invalid copy link." };
    }
  } catch {
    return { ok: false, error: "Invalid copy link." };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as OtpCopyPayload;
    if (!parsed?.c || !/^\d{6}$/.test(parsed.c)) {
      return { ok: false, error: "Invalid copy link." };
    }
    if (!parsed.e || Date.now() > parsed.e) {
      return {
        ok: false,
        error: "This copy link has expired. Use the code shown in your email.",
      };
    }
    return { ok: true, code: parsed.c };
  } catch {
    return { ok: false, error: "Invalid copy link." };
  }
}

/** Tokenized URL so the raw OTP digits appear only once in the email body (helps Gmail). */
export function buildOtpVerifyUrl(code: string, ttlSeconds: number): string {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000"
  ).replace(/\/$/, "");
  const token = createOtpCopyToken(code, ttlSeconds);
  return `${siteUrl}/verify-code?t=${encodeURIComponent(token)}`;
}
