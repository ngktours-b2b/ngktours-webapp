import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export type MfaProfileFlags = {
  mfaEnabled: boolean;
  mfaBypass: boolean;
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

export function requiresLoginOtp(flags: MfaProfileFlags): boolean {
  if (flags.mfaBypass) return false;
  return flags.mfaEnabled !== false;
}

export function hashValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sessionFingerprint(accessToken: string): string {
  return hashValue(accessToken).slice(0, 32);
}
