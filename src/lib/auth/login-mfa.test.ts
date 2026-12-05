import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateOtpCode,
  hashOtpCode,
  otpCodesEqual,
  requiresLoginOtp,
} from "@/lib/auth/login-mfa-crypto";

describe("login MFA helpers", () => {
  it("requires OTP by default and when enabled", () => {
    assert.equal(requiresLoginOtp({ mfaEnabled: true, mfaBypass: false }), true);
    assert.equal(requiresLoginOtp({ mfaEnabled: false, mfaBypass: false }), false);
    assert.equal(requiresLoginOtp({ mfaEnabled: true, mfaBypass: true }), false);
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
});
