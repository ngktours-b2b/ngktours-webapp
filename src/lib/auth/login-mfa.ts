import "server-only";

import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { Redis } from "@upstash/redis";
import {
  extractSessionIdFromAccessToken,
  generateOtpCode,
  hashOtpCode,
  hashValue,
  otpCodesEqual,
  requiresLoginOtp,
  sessionFingerprint,
  type MfaProfileFlags,
} from "@/lib/auth/login-mfa-crypto";
import { readSmtpEnvFallback } from "@/lib/cms/smtp";
import { buildOtpVerifyUrl } from "@/lib/auth/otp-copy-token";
import { buildLoginOtpEmailContent } from "@/lib/email/login-otp-content";
import { sendViaPostmark, sendViaResend } from "@/lib/email/providers";
import { consumeRateLimit as consumeInMemoryRateLimit } from "@/lib/media/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database.types";

export {
  extractSessionIdFromAccessToken,
  generateOtpCode,
  hashOtpCode,
  otpCodesEqual,
  requiresLoginOtp,
  sessionFingerprint,
  type MfaProfileFlags,
};

export type MfaVerificationMethod = "email_otp" | "mfa_bypass";

export function isMissingMfaRpcError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = typeof rec.code === "string" ? rec.code : "";
  const message = typeof rec.message === "string" ? rec.message.toLowerCase() : "";
  return (
    code === "42883" ||
    code === "PGRST202" ||
    message.includes("could not find the function") ||
    (message.includes("function") && message.includes("does not exist"))
  );
}

export const MFA_COOKIE_NAME = "ngk_mfa_verified";
/** Base64url JSON: `{ id, record }` — primary OTP store (works without Upstash). */
export const MFA_CHALLENGE_COOKIE = "ngk_mfa_challenge";
/** @deprecated legacy payload cookie; cleared on write/delete for cleanup */
export const MFA_CHALLENGE_PAYLOAD_COOKIE = "ngk_mfa_challenge_payload";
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
  /** True when the OTP was sent through Resend/Postmark. */
  emailDelivered: boolean;
  /**
   * Non-production only: plaintext OTP shown on /auth/verify-otp when email
   * delivery is unavailable so CMS setup is not bricked.
   */
  setupRevealCode?: string;
};

type ChallengeCookiePayload = {
  id: string;
  record: OtpChallengeRecord;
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

function challengeTtlSeconds(record: OtpChallengeRecord): number {
  return Math.max(
    1,
    Math.ceil((OTP_TTL_SECONDS * 1000 - (Date.now() - record.createdAt)) / 1000),
  );
}

function encodeChallengeCookie(payload: ChallengeCookiePayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeChallengeCookie(raw: string): ChallengeCookiePayload | null {
  try {
    // New format: base64url JSON
    if (raw.includes(".")) {
      return null;
    }
    const json = Buffer.from(raw, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as ChallengeCookiePayload;
    if (!parsed?.id || !parsed.record?.userId || !parsed.record.codeHash) {
      return null;
    }
    if (Date.now() - parsed.record.createdAt > OTP_TTL_SECONDS * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Always persist the OTP challenge in an httpOnly cookie.
 * Upstash is optional; cookies travel with the browser across all instances.
 */
async function writeChallengeCookie(
  challengeId: string,
  record: OtpChallengeRecord,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(MFA_CHALLENGE_COOKIE, encodeChallengeCookie({ id: challengeId, record }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: challengeTtlSeconds(record),
  });
  // Drop legacy second cookie if present.
  cookieStore.delete(MFA_CHALLENGE_PAYLOAD_COOKIE);
}

async function readChallengeCookiePayload(): Promise<ChallengeCookiePayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(MFA_CHALLENGE_COOKIE)?.value;
  if (!raw) return null;

  const decoded = decodeChallengeCookie(raw);
  if (decoded) return decoded;

  // Legacy: cookie held only the challenge id; payload lived in a second cookie.
  const legacyPayload = cookieStore.get(MFA_CHALLENGE_PAYLOAD_COOKIE)?.value;
  if (!legacyPayload) return null;
  try {
    const parsed = JSON.parse(legacyPayload) as ChallengeCookiePayload;
    if (parsed.id !== raw || !parsed.record?.userId || !parsed.record.codeHash) {
      return null;
    }
    if (Date.now() - parsed.record.createdAt > OTP_TTL_SECONDS * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function clearChallengeCookies(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(MFA_CHALLENGE_COOKIE);
  cookieStore.delete(MFA_CHALLENGE_PAYLOAD_COOKIE);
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
    emailDelivered: false,
  };
  await kvSet(challengeKey(challengeId), JSON.stringify(record), OTP_TTL_SECONDS);
  await writeChallengeCookie(challengeId, record);
  return { challengeId, code };
}

export async function markLoginOtpDelivery(
  challengeId: string,
  options: { emailDelivered: boolean; setupRevealCode?: string },
): Promise<void> {
  const challenge = await loadLoginOtpChallenge(challengeId);
  if (!challenge) return;
  challenge.emailDelivered = options.emailDelivered;
  if (
    !options.emailDelivered &&
    options.setupRevealCode &&
    process.env.NODE_ENV !== "production"
  ) {
    challenge.setupRevealCode = options.setupRevealCode;
  } else {
    delete challenge.setupRevealCode;
  }
  await saveLoginOtpChallenge(challengeId, challenge);
}

export async function loadLoginOtpChallenge(
  challengeId: string,
): Promise<OtpChallengeRecord | null> {
  const fromCookie = await readChallengeCookiePayload();
  if (fromCookie && fromCookie.id === challengeId) {
    return fromCookie.record;
  }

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
  await kvSet(
    challengeKey(challengeId),
    JSON.stringify(record),
    challengeTtlSeconds(record),
  );
  await writeChallengeCookie(challengeId, record);
}

export async function deleteLoginOtpChallenge(challengeId: string): Promise<void> {
  await kvDel(challengeKey(challengeId));
  await clearChallengeCookies();
}

export type ProfileMfaPolicy = MfaProfileFlags & {
  status: string | null;
};

/**
 * Loads the server-authoritative MFA policy for `userId` directly from
 * `public.profiles`, `public.user_roles`, and `public.roles`.
 * Never trusts browser-supplied account types, roles, or MFA flags.
 */
export async function loadProfileMfaPolicy(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<ProfileMfaPolicy> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("status, account_type, mfa_enabled, mfa_bypass")
    .eq("id", userId)
    .maybeSingle();

  const status = profile?.status ?? null;
  const accountType = profile?.account_type ?? null;
  const mfaEnabled = profile?.mfa_enabled ?? true;
  const mfaBypass = profile?.mfa_bypass ?? false;

  let hasAuthorizedStaffRole = false;
  if (status === "active" && accountType === "staff" && mfaBypass === true) {
    const { data: assignedRoles } = await supabase
      .from("user_roles")
      .select("role_id, roles!inner(id, scope, is_active)")
      .eq("user_id", userId);

    if (Array.isArray(assignedRoles)) {
      hasAuthorizedStaffRole = assignedRoles.some((entry) => {
        const rawRole = (entry as { roles?: unknown }).roles;
        const role = Array.isArray(rawRole) ? rawRole[0] : rawRole;
        if (!role || typeof role !== "object") return false;
        const rec = role as { scope?: unknown; is_active?: unknown };
        return (
          rec.is_active === true &&
          (rec.scope === "system" || rec.scope === "staff")
        );
      });
    }
  }

  return {
    status,
    accountType,
    mfaEnabled,
    mfaBypass,
    hasAuthorizedStaffRole,
  };
}

export type MarkMfaVerifiedResult =
  | { ok: true; dbPersisted: boolean }
  | { ok: false; error: string };

export async function markMfaVerified(
  userId: string,
  accessToken: string,
  options?: {
    method?: MfaVerificationMethod;
    ttlSeconds?: number;
  },
): Promise<MarkMfaVerifiedResult> {
  const method: MfaVerificationMethod = options?.method ?? "email_otp";
  const ttlSeconds = Math.min(
    MFA_VERIFIED_TTL_SECONDS,
    Math.max(60, Math.trunc(options?.ttlSeconds ?? MFA_VERIFIED_TTL_SECONDS)),
  );
  const sessionId = extractSessionIdFromAccessToken(accessToken);

  // Fail closed: never issue a verified MFA cookie/KV entry without a valid JWT session_id
  if (!sessionId) {
    console.error("[NGK MFA] Refusing MFA verification: access token lacks a valid session_id UUID.");
    return {
      ok: false,
      error: "Unable to confirm your security session. Please sign in again.",
    };
  }

  let dbPersisted = false;

  try {
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient.rpc("auth_record_user_mfa_verification", {
      p_user_id: userId,
      p_session_id: sessionId,
      p_method: method,
      p_ttl_seconds: ttlSeconds,
    });

    if (error) {
      if (isMissingMfaRpcError(error)) {
        console.warn(
          "[NGK MFA] auth_record_user_mfa_verification RPC not yet applied; using cookie/KV fallback until database-ngk-patch.sql is applied.",
        );
      } else {
        console.error(
          `[NGK MFA] Failed to record DB MFA verification (${error.code ?? "unknown"}).`,
        );
        return {
          ok: false,
          error: "Unable to confirm your security session. Please sign in again.",
        };
      }
    } else {
      dbPersisted = true;
    }
  } catch (err) {
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[NGK MFA] Service-role client unavailable while recording DB MFA verification.",
      );
      return {
        ok: false,
        error: "Unable to confirm your security session. Please sign in again.",
      };
    }
    console.warn(
      `[NGK MFA] Skipping DB MFA session write in non-production (${err instanceof Error ? err.message : "env unavailable"}).`,
    );
  }

  const fingerprint = sessionFingerprint(accessToken);
  const key = verifiedKey(userId, fingerprint);
  const redis = getRedis();
  if (redis) {
    await redis.set(key, "1", { ex: ttlSeconds });
  } else {
    memoryVerified.set(key, Date.now() + ttlSeconds * 1000);
  }

  const cookieStore = await cookies();
  cookieStore.set(MFA_COOKIE_NAME, hashValue(`${userId}:${fingerprint}`), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ttlSeconds,
  });

  return { ok: true, dbPersisted };
}

export type ClearMfaVerifiedResult = {
  dbRevoked: boolean;
  error: string | null;
};

export async function clearMfaVerifiedState(
  userId?: string,
  accessToken?: string,
  options?: {
    revokeAllSessions?: boolean;
    supabase?: SupabaseClient<Database>;
  },
): Promise<ClearMfaVerifiedResult> {
  let callerSessionRevoked = false;
  let adminRevoked = false;
  let dbError: string | null = null;

  // 1. Defense-in-depth caller-session DB revocation before sign-out
  if (options?.supabase) {
    try {
      const { error } = await options.supabase.rpc("auth_revoke_current_mfa_session");
      if (!error) {
        callerSessionRevoked = true;
      } else if (!isMissingMfaRpcError(error)) {
        dbError = `caller_revoke_failed:${error.code ?? "unknown"}`;
        console.error(
          `[NGK MFA] Failed to revoke current DB MFA session (${error.code ?? "unknown"}).`,
        );
      }
    } catch {
      dbError = "caller_revoke_exception";
    }
  }

  // 2. Global or targeted admin DB revocation
  if (userId) {
    const sessionId =
      !options?.revokeAllSessions && accessToken
        ? extractSessionIdFromAccessToken(accessToken)
        : null;
    try {
      const adminClient = createSupabaseAdminClient();
      const { error } = await adminClient.rpc("auth_revoke_user_mfa_sessions", {
        p_user_id: userId,
        p_session_id: options?.revokeAllSessions ? null : sessionId,
      });
      if (!error) {
        adminRevoked = true;
        dbError = null;
      } else if (!isMissingMfaRpcError(error)) {
        dbError = `admin_revoke_failed:${error.code ?? "unknown"}`;
        console.error(
          `[NGK MFA] Failed to revoke DB MFA session(s) (${error.code ?? "unknown"}).`,
        );
      }
    } catch {
      dbError = dbError ?? "admin_revoke_unavailable";
    }
  }

  // 3. Always clear local KV + MFA & challenge cookies regardless of DB outcome
  if (userId && accessToken) {
    await kvDel(verifiedKey(userId, sessionFingerprint(accessToken)));
  }
  const cookieStore = await cookies();
  cookieStore.delete(MFA_COOKIE_NAME);
  await clearChallengeCookies();

  const dbRevoked = options?.revokeAllSessions
    ? adminRevoked
    : adminRevoked || callerSessionRevoked;

  return {
    dbRevoked,
    error: dbRevoked ? null : dbError,
  };
}

export async function isMfaVerifiedForSession(
  userId: string,
  accessToken: string,
): Promise<boolean> {
  const fingerprint = sessionFingerprint(accessToken);
  const expected = hashValue(`${userId}:${fingerprint}`);

  // Cookie is the cross-instance source of truth when Upstash is unset.
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(MFA_COOKIE_NAME)?.value;
  if (cookieVal && cookieVal === expected) {
    return true;
  }

  const key = verifiedKey(userId, fingerprint);
  const redis = getRedis();
  if (redis) {
    const value = await redis.get(key);
    return value === "1" || value === 1;
  }
  const expiresAt = memoryVerified.get(key);
  if (!expiresAt) return false;
  // Cache Components: wall-clock reads must not run during prerender.
  const { io } = await import("next/cache");
  await io();
  if (expiresAt <= Date.now()) {
    memoryVerified.delete(key);
    return false;
  }
  return true;
}

/**
 * Ensures the challenge id cookie points at the latest record.
 * (Full record is already written by create/save via writeChallengeCookie.)
 */
export async function setMfaChallengeCookie(challengeId: string): Promise<void> {
  const existing = await readChallengeCookiePayload();
  if (existing?.id === challengeId) {
    await writeChallengeCookie(challengeId, existing.record);
    return;
  }
  const raw = await kvGet(challengeKey(challengeId));
  if (!raw) return;
  try {
    const record = JSON.parse(raw) as OtpChallengeRecord;
    await writeChallengeCookie(challengeId, record);
  } catch {
    // ignore malformed kv payload
  }
}

export async function readMfaChallengeCookie(): Promise<string | null> {
  const payload = await readChallengeCookiePayload();
  return payload?.id ?? null;
}

export async function sendLoginOtpEmail(input: {
  email: string;
  fullName: string;
  code: string;
}): Promise<
  | { ok: true; emailDelivered: true }
  | { ok: true; emailDelivered: false; setupMode: true }
  | { ok: false; error: string }
> {
  const expiresMinutes = Math.floor(OTP_TTL_SECONDS / 60);
  const guest = input.fullName || "there";
  const verifyUrl = buildOtpVerifyUrl(input.code, OTP_TTL_SECONDS);
  const { subject, html, text } = buildLoginOtpEmailContent({
    guestName: guest,
    otpCode: input.code,
    expiresMinutes,
    verifyUrl,
  });

  // Prefer env credentials first so login OTP works even when CMS SMTP table
  // grants/RLS block the service role (common before the SMTP patch is applied).
  const env = readSmtpEnvFallback();
  const directErrors: string[] = [];

  // Sanitize once before any env provider dispatch. Never send unsanitized HTML.
  const { sanitizeHtmlForTransport } = await import(
    "@/lib/email/sanitize-html-for-transport"
  );
  let transportHtml: string | null = null;
  try {
    transportHtml = sanitizeHtmlForTransport(html);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Email HTML sanitization failed.";
    directErrors.push(message);
    console.error(`[NGK MFA] OTP HTML sanitization failed: ${message}`);
  }

  if (transportHtml && env.resendApiKey && env.resendFromEmail) {
    const direct = await sendViaResend(env.resendApiKey, {
      to: input.email,
      subject,
      html: transportHtml,
      text,
      fromEmail: env.resendFromEmail,
      fromName: env.resendFromName,
      replyTo: env.resendReplyTo || undefined,
      tags: ["otp_security", "login_otp"],
    });
    if (direct.ok) {
      console.info(
        `[NGK MFA] OTP emailed via Resend to ${input.email} (id=${direct.messageId ?? "n/a"})`,
      );
      return { ok: true, emailDelivered: true };
    }
    directErrors.push(direct.error ?? "Resend send failed.");
    console.error(`[NGK MFA] Resend env send failed: ${direct.error}`);
  }

  if (transportHtml && env.postmarkServerToken && env.postmarkFromEmail) {
    const direct = await sendViaPostmark(env.postmarkServerToken, {
      to: input.email,
      subject,
      html: transportHtml,
      text,
      fromEmail: env.postmarkFromEmail,
      fromName: env.postmarkFromName,
      replyTo: env.postmarkReplyTo || undefined,
      messageStream: env.postmarkMessageStream,
      tags: ["otp_security", "login_otp"],
    });
    if (direct.ok) {
      console.info(
        `[NGK MFA] OTP emailed via Postmark to ${input.email} (id=${direct.messageId ?? "n/a"})`,
      );
      return { ok: true, emailDelivered: true };
    }
    directErrors.push(direct.error ?? "Postmark send failed.");
    console.error(`[NGK MFA] Postmark env send failed: ${direct.error}`);
  }

  const { sendEmail } = await import("@/lib/email/send-email");
  const result = await sendEmail({
    category: "otp_security",
    templateKey: "login_otp",
    to: input.email,
    variables: {
      guest_name: guest,
      otp_code: input.code,
      expires_minutes: String(expiresMinutes),
      verify_url: verifyUrl,
    },
  });

  if (result.ok) {
    return { ok: true, emailDelivered: true };
  }

  // Fallback plain content if CMS template/SMTP routing is incomplete.
  // contentAlreadyRendered skips interpolation; sendEmail still sanitizes HTML.
  const fallback = await sendEmail({
    category: "otp_security",
    to: input.email,
    subject,
    html,
    text,
    contentAlreadyRendered: true,
  });

  if (fallback.ok) {
    return { ok: true, emailDelivered: true };
  }

  const combinedError =
    directErrors[0] ??
    fallback.error ??
    result.error ??
    "Unable to send OTP email. Set RESEND_API_KEY + RESEND_FROM_EMAIL in Vercel / .env.local.";

  // Local/dev escape hatch: allow OTP page to display the code when SMTP is unset.
  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[NGK MFA] Email delivery unavailable (${combinedError}). Setup OTP for ${input.email}: ${input.code}`,
    );
    return { ok: true, emailDelivered: false, setupMode: true };
  }

  return {
    ok: false,
    error: combinedError,
  };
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
