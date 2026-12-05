import "server-only";

import { randomInt } from "node:crypto";
import { cookies, headers } from "next/headers";
import { Redis } from "@upstash/redis";
import {
  generateOtpCode,
  hashOtpCode,
  hashValue,
  otpCodesEqual,
  requiresLoginOtp,
  sessionFingerprint,
  type MfaProfileFlags,
} from "@/lib/auth/login-mfa-crypto";
import { sendEmail } from "@/lib/email/send-email";
import { consumeRateLimit as consumeInMemoryRateLimit } from "@/lib/media/rate-limit";

export {
  generateOtpCode,
  hashOtpCode,
  otpCodesEqual,
  requiresLoginOtp,
  sessionFingerprint,
  type MfaProfileFlags,
};

export const MFA_COOKIE_NAME = "ngk_mfa_verified";
export const MFA_CHALLENGE_COOKIE = "ngk_mfa_challenge";
export const OTP_TTL_SECONDS = 10 * 60;
export const MFA_VERIFIED_TTL_SECONDS = 12 * 60 * 60;

export type LoginPortal = "cms" | "storefront" | "admin";

export type OtpChallengeRecord = {
  userId: string;
  email: string;
  fullName: string;
  portal: LoginPortal;
  codeHash: string;
  nextPath: string;
  attempts: number;
  createdAt: number;
};

let redisClient: Redis | null | undefined;
const memoryChallenges = new Map<string, { value: string; expiresAt: number }>();
const memoryVerified = new Map<string, number>();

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

function challengeKey(challengeId: string): string {
  return `ngk:otp:login:${challengeId}`;
}

function verifiedKey(userId: string, sessionFingerprint: string): string {
  return `ngk:mfa:ok:${userId}:${sessionFingerprint}`;
}

async function kvSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.set(key, value, { ex: ttlSeconds });
    return;
  }
  memoryChallenges.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

async function kvGet(key: string): Promise<string | null> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<string>(key);
    return typeof value === "string" ? value : value == null ? null : String(value);
  }
  const row = memoryChallenges.get(key);
  if (!row) return null;
  if (row.expiresAt <= Date.now()) {
    memoryChallenges.delete(key);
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
  memoryChallenges.delete(key);
}

export async function createLoginOtpChallenge(input: {
  userId: string;
  email: string;
  fullName: string;
  portal: LoginPortal;
  nextPath: string;
}): Promise<{ challengeId: string; code: string }> {
  const challengeId = hashValue(`${input.userId}:${Date.now()}:${randomInt(1, 1_000_000_000)}`);
  const code = generateOtpCode();
  const record: OtpChallengeRecord = {
    userId: input.userId,
    email: input.email,
    fullName: input.fullName,
    portal: input.portal,
    codeHash: hashOtpCode(code),
    nextPath: input.nextPath,
    attempts: 0,
    createdAt: Date.now(),
  };
  await kvSet(challengeKey(challengeId), JSON.stringify(record), OTP_TTL_SECONDS);
  return { challengeId, code };
}

export async function loadLoginOtpChallenge(
  challengeId: string,
): Promise<OtpChallengeRecord | null> {
  const raw = await kvGet(challengeKey(challengeId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OtpChallengeRecord;
    if (!parsed?.userId || !parsed.codeHash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveLoginOtpChallenge(
  challengeId: string,
  record: OtpChallengeRecord,
): Promise<void> {
  const remainingMs = Math.max(1000, OTP_TTL_SECONDS * 1000 - (Date.now() - record.createdAt));
  await kvSet(
    challengeKey(challengeId),
    JSON.stringify(record),
    Math.ceil(remainingMs / 1000),
  );
}

export async function deleteLoginOtpChallenge(challengeId: string): Promise<void> {
  await kvDel(challengeKey(challengeId));
}

export async function markMfaVerified(
  userId: string,
  accessToken: string,
): Promise<void> {
  const key = verifiedKey(userId, sessionFingerprint(accessToken));
  const redis = getRedis();
  if (redis) {
    await redis.set(key, "1", { ex: MFA_VERIFIED_TTL_SECONDS });
  } else {
    memoryVerified.set(key, Date.now() + MFA_VERIFIED_TTL_SECONDS * 1000);
  }

  const cookieStore = await cookies();
  cookieStore.set(MFA_COOKIE_NAME, hashValue(`${userId}:${sessionFingerprint(accessToken)}`), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MFA_VERIFIED_TTL_SECONDS,
  });
}

export async function clearMfaVerifiedState(
  userId?: string,
  accessToken?: string,
): Promise<void> {
  if (userId && accessToken) {
    await kvDel(verifiedKey(userId, sessionFingerprint(accessToken)));
  }
  const cookieStore = await cookies();
  cookieStore.delete(MFA_COOKIE_NAME);
  cookieStore.delete(MFA_CHALLENGE_COOKIE);
}

export async function isMfaVerifiedForSession(
  userId: string,
  accessToken: string,
): Promise<boolean> {
  const fingerprint = sessionFingerprint(accessToken);
  const key = verifiedKey(userId, fingerprint);
  const redis = getRedis();
  if (redis) {
    const value = await redis.get(key);
    return value === "1" || value === 1;
  }
  const expiresAt = memoryVerified.get(key);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    memoryVerified.delete(key);
    return false;
  }
  return true;
}

export async function setMfaChallengeCookie(challengeId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(MFA_CHALLENGE_COOKIE, challengeId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: OTP_TTL_SECONDS,
  });
}

export async function readMfaChallengeCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(MFA_CHALLENGE_COOKIE)?.value ?? null;
}

export async function sendLoginOtpEmail(input: {
  email: string;
  fullName: string;
  code: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = await sendEmail({
    category: "otp_security",
    templateKey: "login_otp",
    to: input.email,
    variables: {
      guest_name: input.fullName || "there",
      otp_code: input.code,
      expires_minutes: String(Math.floor(OTP_TTL_SECONDS / 60)),
    },
  });

  if (!result.ok) {
    // Fallback plain content if CMS template/SMTP routing is incomplete.
    const fallback = await sendEmail({
      category: "otp_security",
      to: input.email,
      subject: `Your NGK Tours verification code: ${input.code}`,
      html: `<p>Hi ${input.fullName || "there"},</p><p>Your verification code is <strong>${input.code}</strong>.</p><p>It expires in ${Math.floor(OTP_TTL_SECONDS / 60)} minutes.</p>`,
      text: `Hi ${input.fullName || "there"},\n\nYour verification code is ${input.code}.\nIt expires in ${Math.floor(OTP_TTL_SECONDS / 60)} minutes.`,
    });
    if (!fallback.ok) {
      // Local/dev escape hatch: print OTP so MFA does not brick first-time setup
      // when CMS SMTP has not been configured yet.
      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[NGK MFA] Email delivery unavailable (${fallback.error ?? result.error}). Dev OTP for ${input.email}: ${input.code}`,
        );
        return { ok: true };
      }
      return {
        ok: false,
        error:
          fallback.error ??
          result.error ??
          "Unable to send OTP email. Configure CMS → Settings → SMTP or RESEND_API_KEY / POSTMARK_SERVER_TOKEN.",
      };
    }
  }

  return { ok: true };
}

export async function consumeOtpSendBudget(userId: string): Promise<boolean> {
  const redis = getRedis();
  const key = `ngk:otp:send:${userId}`;
  if (redis) {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, 60);
    }
    return count <= 5;
  }
  const memory = consumeInMemoryRateLimit({
    key,
    limit: 5,
    windowMs: 60_000,
  });
  return memory.allowed;
}

export async function requestClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 128);
  }
  return h.get("x-real-ip")?.trim().slice(0, 128) || "unknown";
}
