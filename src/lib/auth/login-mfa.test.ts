import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractSessionIdFromAccessToken,
  generateOtpCode,
  hashOtpCode,
  otpCodesEqual,
  requiresLoginOtp,
  sessionFingerprint,
} from "@/lib/auth/login-mfa-crypto";

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

describe("login MFA helpers", () => {
  it("enforces strict staff-only mfa_bypass and never lets agents or mfaEnabled=false bypass OTP", () => {
    // Default / omitted accountType or roles -> OTP required
    assert.equal(requiresLoginOtp({ mfaEnabled: true, mfaBypass: false }), true);
    assert.equal(requiresLoginOtp({ mfaEnabled: false, mfaBypass: false }), true);
    assert.equal(requiresLoginOtp({ mfaEnabled: true, mfaBypass: true }), true);

    // Agents ALWAYS require OTP regardless of mfaEnabled or mfaBypass
    assert.equal(
      requiresLoginOtp({
        accountType: "agent",
        mfaEnabled: false,
        mfaBypass: false,
        hasAuthorizedStaffRole: false,
      }),
      true,
    );
    assert.equal(
      requiresLoginOtp({
        accountType: "agent",
        mfaEnabled: true,
        mfaBypass: true,
        hasAuthorizedStaffRole: true,
      }),
      true,
    );

    // Staff with mfaEnabled=false alone (mfaBypass=false) -> OTP still required
    assert.equal(
      requiresLoginOtp({
        accountType: "staff",
        mfaEnabled: false,
        mfaBypass: false,
        hasAuthorizedStaffRole: true,
      }),
      true,
    );

    // Staff with mfaBypass=true but WITHOUT active authorized staff role -> OTP still required
    assert.equal(
      requiresLoginOtp({
        accountType: "staff",
        mfaEnabled: true,
        mfaBypass: true,
        hasAuthorizedStaffRole: false,
      }),
      true,
    );

    // Authorized active staff with explicit mfaBypass=true + active staff role -> bypass allowed
    assert.equal(
      requiresLoginOtp({
        accountType: "staff",
        mfaEnabled: true,
        mfaBypass: true,
        hasAuthorizedStaffRole: true,
      }),
      false,
    );
  });

  it("generates a 6-digit OTP", () => {
    const code = generateOtpCode();
    assert.match(code, /^\d{6}$/);
  });

  it("compares OTP hashes in constant-time fashion", () => {
    const code = "482193";
    const hash = hashOtpCode(code);
    assert.equal(otpCodesEqual(hash, code), true);
    assert.equal(otpCodesEqual(hash, "000000"), false);
  });

  it("extracts valid UUID session_id claims and rejects malformed tokens", () => {
    const sid = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
    assert.equal(extractSessionIdFromAccessToken(makeFakeJwt({ session_id: sid })), sid);
    assert.equal(extractSessionIdFromAccessToken(makeFakeJwt({ session_id: "not-a-uuid" })), null);
    assert.equal(extractSessionIdFromAccessToken(makeFakeJwt({ sub: sid })), null);
    assert.equal(extractSessionIdFromAccessToken("not-a-jwt"), null);
  });

  it("keeps sessionFingerprint stable across JWT refresh for the same session_id and rotates on new login", () => {
    const sid1 = "11111111-2222-4333-8444-555555555555";
    const sid2 = "66666666-7777-4888-8999-aaaaaaaaaaaa";
    const tokenInitial = makeFakeJwt({ session_id: sid1, exp: 1000, aal: "aal1" });
    const tokenRefreshed = makeFakeJwt({ session_id: sid1, exp: 4600, aal: "aal1" });
    const tokenNewLogin = makeFakeJwt({ session_id: sid2, exp: 4600, aal: "aal1" });

    assert.equal(sessionFingerprint(tokenInitial), sessionFingerprint(tokenRefreshed));
    assert.notEqual(sessionFingerprint(tokenInitial), sessionFingerprint(tokenNewLogin));
  });
});
