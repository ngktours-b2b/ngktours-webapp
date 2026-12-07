import "server-only";

import { randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { Redis } from "@upstash/redis";
import {
  canCompleteB2bRegistrationFromChallenge,
  parseAuthoritativeB2bChallenge,
} from "@/lib/auth/b2b-registration-policy";
import {
  generateOtpCode,
  hashOtpCode,
  otpCodesEqual,
} from "@/lib/auth/login-mfa-crypto";
import { readSmtpEnvFallback } from "@/lib/cms/smtp";
import { sendViaPostmark, sendViaResend } from "@/lib/email/providers";
import { renderEmailContent } from "@/lib/email/render-template";
import { sendEmail } from "@/lib/email/send-email";
import { getTemplateDefinition } from "@/types/email-templates";

export const B2B_REG_CHALLENGE_COOKIE = "ngk_b2b_reg_challenge";
export const B2B_REG_OTP_TTL_SECONDS = 10 * 60;
export const B2B_REG_MAX_ATTEMPTS = 5;

export type B2bRegistrationDraft = {
  fullName: string;
  companyName: string;
  phoneCountryCode: string;
  phoneNumber: string;
  email: string;
};

export type B2bRegistrationChallenge = B2bRegistrationDraft & {
  codeHash: string;
  attempts: number;
  createdAt: number;
  emailDelivered: boolean;
  setupRevealCode?: string;
  /**
   * When true, the email already had an account at start time.
   * Challenge exists only so the public OTP UX matches new registrations;
   * verification must never succeed or create/modify accounts.
   */
  suppressed?: boolean;
};

type ChallengeCookiePayload = {
  id: string;
  record: B2bRegistrationChallenge;
};

let redisClient: Redis | null | undefined;
const memoryStore = new Map<string, { value: string; expiresAt: number }>();

function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    redisClient = null;
    return null;
  }
  redisClient = new Redis({ url, token });
  return redisClient;
}

function challengeKey(id: string): string {
  return `ngk:otp:b2b-reg:${id}`;
}

async function kvSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.set(key, value, { ex: ttlSeconds });
    return;
  }
  memoryStore.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

async function kvGet(key: string): Promise<string | null> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<string>(key);
    return typeof value === "string" ? value : value == null ? null : String(value);
  }
  const row = memoryStore.get(key);
  if (!row) return null;
  if (row.expiresAt <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return row.value;
}

async function kvDel(key: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.del(key);
    return;
  }
  memoryStore.delete(key);
}

function encodePayload(payload: ChallengeCookiePayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodePayload(raw: string): ChallengeCookiePayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as ChallengeCookiePayload;
    if (!parsed?.id || !parsed?.record?.email || !parsed?.record?.codeHash) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeChallengeCookie(payload: ChallengeCookiePayload): Promise<void> {
  const jar = await cookies();
  jar.set(B2B_REG_CHALLENGE_COOKIE, encodePayload(payload), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: B2B_REG_OTP_TTL_SECONDS,
  });
}

export async function clearB2bRegistrationChallenge(): Promise<void> {
  const jar = await cookies();
  const raw = jar.get(B2B_REG_CHALLENGE_COOKIE)?.value;
  if (raw) {
    const payload = decodePayload(raw);
    if (payload) await kvDel(challengeKey(payload.id));
  }
  jar.delete(B2B_REG_CHALLENGE_COOKIE);
}

export async function readB2bRegistrationChallenge(): Promise<B2bRegistrationChallenge | null> {
  const jar = await cookies();
  const raw = jar.get(B2B_REG_CHALLENGE_COOKIE)?.value;
  if (!raw) return null;
  const payload = decodePayload(raw);
  if (!payload) return null;

  const fromKv = await kvGet(challengeKey(payload.id));
  return parseAuthoritativeB2bChallenge(fromKv);
}

async function persistChallenge(
  id: string,
  record: B2bRegistrationChallenge,
): Promise<void> {
  await kvSet(challengeKey(id), JSON.stringify(record), B2B_REG_OTP_TTL_SECONDS);
  await writeChallengeCookie({ id, record });
}

function siteBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

async function sendExistingRegistrationNotice(input: {
  email: string;
  fullName: string;
}): Promise<{ ok: boolean; emailDelivered: boolean; error?: string }> {
  const supportEmail =
    process.env.NGK_ADMIN_NOTIFY_EMAIL?.trim() || "info@ngktours.com";
  const variables = {
    agent_name: input.fullName,
    login_url: `${siteBaseUrl()}/login`,
    support_email: supportEmail,
  };

  const definition = getTemplateDefinition(
    "otp_security",
    "b2b_agent_registration_existing",
  );
  const rendered = renderEmailContent(
    {
      subject:
        definition?.defaultSubject ??
        "NGK Tours registration request for your email",
      html:
        definition?.defaultHtml ??
        `<p>Hi {{agent_name}},</p><p>Someone started a B2B registration with this email. An account already exists, so no new code was issued. Sign in at {{login_url}}.</p>`,
      text:
        definition?.defaultText ??
        `Hi {{agent_name}},\n\nSomeone started a B2B registration with this email. An account already exists, so no new code was issued.\nSign in: {{login_url}}`,
    },
    variables,
  );
  const { subject, html, text } = rendered;

  const env = readSmtpEnvFallback();

  if (env.resendApiKey && env.resendFromEmail) {
    const direct = await sendViaResend(env.resendApiKey, {
      to: input.email,
      subject,
      html,
      text,
      fromEmail: env.resendFromEmail,
      fromName: env.resendFromName,
      replyTo: env.resendReplyTo || undefined,
      tags: ["otp_security", "b2b_agent_registration_existing"],
    });
    if (direct.ok) return { ok: true, emailDelivered: true };
  }

  if (env.postmarkServerToken && env.postmarkFromEmail) {
    const direct = await sendViaPostmark(env.postmarkServerToken, {
      to: input.email,
      subject,
      html,
      text,
      fromEmail: env.postmarkFromEmail,
      fromName: env.postmarkFromName,
      replyTo: env.postmarkReplyTo || undefined,
      messageStream: env.postmarkMessageStream,
      tags: ["otp_security", "b2b_agent_registration_existing"],
    });
    if (direct.ok) return { ok: true, emailDelivered: true };
  }

  const result = await sendEmail({
    category: "otp_security",
    templateKey: "b2b_agent_registration_existing",
    to: input.email,
    variables,
  });
  if (result.ok) return { ok: true, emailDelivered: true };

  const fallback = await sendEmail({
    category: "otp_security",
    to: input.email,
    subject,
    html,
    text,
    contentAlreadyRendered: true,
  });
  if (fallback.ok) return { ok: true, emailDelivered: true };

  return {
    ok: false,
    emailDelivered: false,
    error: fallback.error ?? result.error ?? "Unable to send registration notice.",
  };
}

async function sendRegistrationOtpEmail(input: {
  email: string;
  fullName: string;
  code: string;
}): Promise<{ ok: boolean; emailDelivered: boolean; error?: string }> {
  const expiresMinutes = String(Math.floor(B2B_REG_OTP_TTL_SECONDS / 60));
  const variables = {
    agent_name: input.fullName,
    otp_code: input.code,
    expires_minutes: expiresMinutes,
  };

  const env = readSmtpEnvFallback();
  const definition = getTemplateDefinition("otp_security", "b2b_agent_registration_otp");
  const rendered = renderEmailContent(
    {
      subject:
        definition?.defaultSubject ?? "Your NGK Tours B2B registration code",
      html:
        definition?.defaultHtml ??
        `<p>Hi {{agent_name}},</p><p>Your registration code is <strong>{{otp_code}}</strong>. It expires in {{expires_minutes}} minutes.</p>`,
      text:
        definition?.defaultText ??
        `Hi {{agent_name}},\n\nYour registration code is {{otp_code}}. It expires in {{expires_minutes}} minutes.`,
    },
    variables,
  );
  const { subject, html, text } = rendered;

  if (env.resendApiKey && env.resendFromEmail) {
    const direct = await sendViaResend(env.resendApiKey, {
      to: input.email,
      subject,
      html,
      text,
      fromEmail: env.resendFromEmail,
      fromName: env.resendFromName,
      replyTo: env.resendReplyTo || undefined,
      tags: ["otp_security", "b2b_agent_registration_otp"],
    });
    if (direct.ok) return { ok: true, emailDelivered: true };
  }

  if (env.postmarkServerToken && env.postmarkFromEmail) {
    const direct = await sendViaPostmark(env.postmarkServerToken, {
      to: input.email,
      subject,
      html,
      text,
      fromEmail: env.postmarkFromEmail,
      fromName: env.postmarkFromName,
      replyTo: env.postmarkReplyTo || undefined,
      messageStream: env.postmarkMessageStream,
      tags: ["otp_security", "b2b_agent_registration_otp"],
    });
    if (direct.ok) return { ok: true, emailDelivered: true };
  }

  const result = await sendEmail({
    category: "otp_security",
    templateKey: "b2b_agent_registration_otp",
    to: input.email,
    variables,
  });
  if (result.ok) return { ok: true, emailDelivered: true };

  const fallback = await sendEmail({
    category: "otp_security",
    to: input.email,
    subject,
    html,
    text,
    contentAlreadyRendered: true,
  });
  if (fallback.ok) return { ok: true, emailDelivered: true };

  return {
    ok: false,
    emailDelivered: false,
    error: fallback.error ?? result.error ?? "Unable to send registration OTP.",
  };
}

export async function startB2bRegistrationOtp(
  draft: B2bRegistrationDraft,
): Promise<
  | {
      ok: true;
      email: string;
      emailDelivered: boolean;
      setupRevealCode: string | null;
    }
  | { ok: false; error: string }
> {
  const code = generateOtpCode();
  const emailed = await sendRegistrationOtpEmail({
    email: draft.email,
    fullName: draft.fullName,
    code,
  });

  const allowReveal = process.env.NODE_ENV !== "production" && !emailed.emailDelivered;
  if (!emailed.ok && !allowReveal) {
    return {
      ok: false,
      error:
        emailed.error ??
        "Unable to send verification code. Please try again or contact NGK support.",
    };
  }

  const id = randomBytes(16).toString("hex");
  const record: B2bRegistrationChallenge = {
    ...draft,
    codeHash: hashOtpCode(code),
    attempts: 0,
    createdAt: Date.now(),
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: allowReveal ? code : undefined,
  };
  await persistChallenge(id, record);

  return {
    ok: true,
    email: draft.email,
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: allowReveal ? code : null,
  };
}

/**
 * Anti-enumeration path for emails that already have an NGK profile.
 * Creates a real challenge cookie/KV record that can never verify successfully,
 * and emails an existing-account notice (no OTP) so delivery work is similar
 * to the new-registration path.
 */
export async function startSuppressedB2bRegistrationOtp(
  draft: B2bRegistrationDraft,
): Promise<
  | {
      ok: true;
      email: string;
      emailDelivered: boolean;
      setupRevealCode: null;
    }
  | { ok: false; error: string }
> {
  const noticed = await sendExistingRegistrationNotice({
    email: draft.email,
    fullName: draft.fullName,
  });

  // Match issue_otp production behaviour: if mail cannot be delivered, fail
  // the same way so SMTP outages do not become an existence oracle.
  const allowLocalContinue =
    process.env.NODE_ENV !== "production" && !noticed.emailDelivered;
  if (!noticed.ok && !allowLocalContinue) {
    return {
      ok: false,
      error:
        noticed.error ??
        "Unable to send verification code. Please try again or contact NGK support.",
    };
  }

  const id = randomBytes(16).toString("hex");
  // Unrelated random hash — no code is ever emailed or revealed.
  const decoyCode = generateOtpCode();
  const record: B2bRegistrationChallenge = {
    ...draft,
    codeHash: hashOtpCode(decoyCode),
    attempts: 0,
    createdAt: Date.now(),
    // Always claim delivery publicly so the client shape matches a delivered OTP.
    emailDelivered: true,
    suppressed: true,
  };
  await persistChallenge(id, record);

  return {
    ok: true,
    email: draft.email,
    emailDelivered: true,
    setupRevealCode: null,
  };
}

export async function resendB2bRegistrationOtp(): Promise<
  | {
      ok: true;
      email: string;
      emailDelivered: boolean;
      setupRevealCode: string | null;
    }
  | { ok: false; error: string }
> {
  const existing = await readB2bRegistrationChallenge();
  if (!existing) {
    return { ok: false, error: "Registration session expired. Please start again." };
  }

  const jar = await cookies();
  const raw = jar.get(B2B_REG_CHALLENGE_COOKIE)?.value;
  const payload = raw ? decodePayload(raw) : null;
  const id = payload?.id ?? randomBytes(16).toString("hex");

  if (existing.suppressed) {
    const noticed = await sendExistingRegistrationNotice({
      email: existing.email,
      fullName: existing.fullName,
    });
    const allowLocalContinue =
      process.env.NODE_ENV !== "production" && !noticed.emailDelivered;
    if (!noticed.ok && !allowLocalContinue) {
      return {
        ok: false,
        error: noticed.error ?? "Unable to resend verification code.",
      };
    }

    const decoyCode = generateOtpCode();
    const record: B2bRegistrationChallenge = {
      ...existing,
      codeHash: hashOtpCode(decoyCode),
      attempts: 0,
      createdAt: Date.now(),
      emailDelivered: true,
      suppressed: true,
      setupRevealCode: undefined,
    };
    await persistChallenge(id, record);

    return {
      ok: true,
      email: existing.email,
      emailDelivered: true,
      setupRevealCode: null,
    };
  }

  const code = generateOtpCode();
  const emailed = await sendRegistrationOtpEmail({
    email: existing.email,
    fullName: existing.fullName,
    code,
  });

  const allowReveal = process.env.NODE_ENV !== "production" && !emailed.emailDelivered;
  if (!emailed.ok && !allowReveal) {
    return {
      ok: false,
      error: emailed.error ?? "Unable to resend verification code.",
    };
  }

  const record: B2bRegistrationChallenge = {
    ...existing,
    codeHash: hashOtpCode(code),
    attempts: 0,
    createdAt: Date.now(),
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: allowReveal ? code : undefined,
    suppressed: false,
  };
  await persistChallenge(id, record);

  return {
    ok: true,
    email: existing.email,
    emailDelivered: emailed.emailDelivered,
    setupRevealCode: allowReveal ? code : null,
  };
}

export async function verifyB2bRegistrationOtp(
  otpCode: string,
): Promise<
  | { ok: true; draft: B2bRegistrationDraft }
  | { ok: false; error: string }
> {
  const jar = await cookies();
  const raw = jar.get(B2B_REG_CHALLENGE_COOKIE)?.value;
  if (!raw) {
    return { ok: false, error: "Registration session expired. Please start again." };
  }
  const payload = decodePayload(raw);
  if (!payload) {
    return { ok: false, error: "Registration session is invalid. Please start again." };
  }

  const record = parseAuthoritativeB2bChallenge(
    await kvGet(challengeKey(payload.id)),
  );
  if (!record) {
    await clearB2bRegistrationChallenge();
    return { ok: false, error: "Registration session expired. Please start again." };
  }

  if (Date.now() - record.createdAt > B2B_REG_OTP_TTL_SECONDS * 1000) {
    await clearB2bRegistrationChallenge();
    return { ok: false, error: "Verification code expired. Please start again." };
  }

  if (record.attempts >= B2B_REG_MAX_ATTEMPTS) {
    await clearB2bRegistrationChallenge();
    return { ok: false, error: "Too many incorrect attempts. Please start again." };
  }

  // Suppressed challenges must never complete registration, even if the
  // decoy hash were somehow guessed.
  if (!canCompleteB2bRegistrationFromChallenge(record)) {
    const updated = { ...record, attempts: record.attempts + 1 };
    if (updated.attempts >= B2B_REG_MAX_ATTEMPTS) {
      await clearB2bRegistrationChallenge();
      return { ok: false, error: "Too many incorrect attempts. Please start again." };
    }
    await persistChallenge(payload.id, updated);
    return { ok: false, error: "Invalid verification code. Please try again." };
  }

  const normalized = otpCode.replace(/\D/g, "").slice(0, 6);
  if (!/^\d{6}$/.test(normalized) || !otpCodesEqual(hashOtpCode(normalized), record.codeHash)) {
    const updated = { ...record, attempts: record.attempts + 1 };
    await persistChallenge(payload.id, updated);
    return { ok: false, error: "Invalid verification code. Please try again." };
  }

  await clearB2bRegistrationChallenge();
  return {
    ok: true,
    draft: {
      fullName: record.fullName,
      companyName: record.companyName,
      phoneCountryCode: record.phoneCountryCode,
      phoneNumber: record.phoneNumber,
      email: record.email,
    },
  };
}

/** Cryptographically strong temporary password; agent sets a real one after approval. */
export function generateTemporaryAgentPassword(): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
  let out = "";
  for (let i = 0; i < 24; i += 1) {
    out += alphabet[randomInt(0, alphabet.length)]!;
  }
  return out;
}
