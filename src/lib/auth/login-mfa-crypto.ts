import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export type MfaProfileFlags = {
  mfaEnabled: boolean;
  mfaBypass: boolean;
  accountType?: string | null;
  hasAuthorizedStaffRole?: boolean;
};

export function generateOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

export function hashOtpCode(code: string): string {
  return createHash("sha256").update(code.trim()).digest("hex");
}

export function otpCodesEqual(aHash: string, bCode: string): boolean {
  const normalizedHash = aHash.trim().toLowerCase();
  const normalizedCode = bCode.replace(/\D/g, "").trim();
  if (!/^[a-f0-9]{64}$/.test(normalizedHash) || !/^\d{6}$/.test(normalizedCode)) {
    return false;
  }
  const bHash = hashOtpCode(normalizedCode);
  try {
    return timingSafeEqual(
      Buffer.from(normalizedHash, "hex"),
      Buffer.from(bHash, "hex"),
    );
  } catch {
    return false;
  }
}

/**
 * Determines whether login email OTP is required after password authentication.
 *
 * Security rules:
 * - Agents (and any non-staff account) ALWAYS require email OTP regardless of
 *   `mfaEnabled` or `mfaBypass`.
 * - `mfaEnabled = false` alone NEVER grants bypass.
 * - Only explicitly authorized `staff` with `mfaBypass === true` AND an active
 *   authorized staff/system role (`hasAuthorizedStaffRole === true`) may skip OTP.
 */
export function requiresLoginOtp(flags: MfaProfileFlags): boolean {
  if (flags.accountType !== "staff") return true;
  if (flags.hasAuthorizedStaffRole !== true) return true;
  return flags.mfaBypass !== true;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hashValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Extracts the Supabase Auth `session_id` UUID claim from an access token JWT.
 * Callers MUST only trust this value after verifying the token against Supabase
 * Auth (via `supabase.auth.getUser(accessToken)` or `signInWithPassword`).
 */
export function extractSessionIdFromAccessToken(
  accessToken: string,
): string | null {
  const parts = accessToken.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed = JSON.parse(json) as { session_id?: unknown };
    if (typeof parsed.session_id !== "string") return null;
    const trimmed = parsed.session_id.trim().toLowerCase();
    return UUID_PATTERN.test(trimmed) ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * Session-stable fingerprint bound to Supabase JWT `session_id` when present so
 * routine access-token refreshes keep MFA state intact while every new login
 * generates a new session_id and fingerprint.
 */
export function sessionFingerprint(accessToken: string): string {
  const sessionId = extractSessionIdFromAccessToken(accessToken);
  if (sessionId) {
    return hashValue(`sid:${sessionId}`).slice(0, 32);
  }
  return hashValue(accessToken).slice(0, 32);
}
