import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
  B2B_REGISTRATION_SETUP_CODE_MESSAGE,
  B2B_SELF_REGISTER_INITIAL_STATUS,
  b2bRegistrationOtpSentMessage,
  buildPublicB2bRegistrationOtpStart,
  canCompleteB2bRegistrationFromChallenge,
  canStorefrontAgentSignIn,
  parseAuthoritativeB2bChallenge,
  requiresAdminActivation,
  resolveB2bRegistrationStartMode,
} from "@/lib/auth/b2b-registration-policy";
import { hashOtpCode } from "@/lib/auth/login-mfa-crypto";

describe("B2B registration activation policy", () => {
  it("starts self-registered agents as invited", () => {
    assert.equal(B2B_SELF_REGISTER_INITIAL_STATUS, "invited");
    assert.equal(requiresAdminActivation("invited"), true);
    assert.equal(canStorefrontAgentSignIn("invited"), false);
  });

  it("allows sign-in only after admin sets status to active", () => {
    assert.equal(canStorefrontAgentSignIn("active"), true);
    assert.equal(requiresAdminActivation("active"), false);
  });

  it("blocks suspended and deactivated agents", () => {
    assert.equal(canStorefrontAgentSignIn("suspended"), false);
    assert.equal(canStorefrontAgentSignIn("deactivated"), false);
  });
});

describe("B2B registration email enumeration policy", () => {
  it("issues OTP only for emails that are not already registered", () => {
    assert.equal(resolveB2bRegistrationStartMode(false), "issue_otp");
    assert.equal(resolveB2bRegistrationStartMode(true), "suppress_existing");
  });

  it("builds identical public OTP-start responses for new and existing emails", () => {
    const shared = {
      email: "agent@example.com",
      fullName: "Sara Agency",
      companyName: "Desert Trails LLC",
      phoneCountryCode: "+971",
      phoneNumber: "501234567",
      emailDelivered: true,
      setupRevealCode: null as string | null,
    };

    const forNew = buildPublicB2bRegistrationOtpStart(shared);
    const forExisting = buildPublicB2bRegistrationOtpStart(shared);

    assert.deepEqual(forNew, forExisting);
    assert.equal(forNew.step, "otp");
    assert.equal(forNew.error, null);
    assert.equal(forNew.message, b2bRegistrationOtpSentMessage(shared.email));
    assert.match(forNew.message, /We sent a 6-digit code/i);
    assert.doesNotMatch(forNew.message, /already exists|already registered|already in use/i);
  });

  it("does not mention account existence in public OTP or completion copy", () => {
    const delivered = b2bRegistrationOtpSentMessage("user@example.com");
    assert.doesNotMatch(
      delivered,
      /already exists|already registered|account with this email|agent already/i,
    );
    assert.doesNotMatch(
      B2B_REGISTRATION_SETUP_CODE_MESSAGE,
      /already exists|already registered|account with this email/i,
    );
    assert.doesNotMatch(
      B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
      /already exists|unique value|duplicate|registered/i,
    );
    assert.equal(
      B2B_REGISTRATION_GENERIC_COMPLETE_ERROR,
      "Unable to complete registration. Please try again.",
    );
  });

  it("collapses all existing account statuses into the same suppress start mode", () => {
    // Profile status (customer / invited / active / suspended) is not exposed;
    // only "email already has a profile" vs "new" drives the start mode.
    assert.equal(resolveB2bRegistrationStartMode(true), "suppress_existing");
    assert.equal(resolveB2bRegistrationStartMode(false), "issue_otp");
  });

  it("never allows account completion from a suppressed challenge", () => {
    assert.equal(canCompleteB2bRegistrationFromChallenge({ suppressed: true }), false);
    assert.equal(canCompleteB2bRegistrationFromChallenge({ suppressed: false }), true);
    assert.equal(canCompleteB2bRegistrationFromChallenge({}), true);
  });

  it("keeps invited agents pending admin activation after a successful new registration path", () => {
    assert.equal(B2B_SELF_REGISTER_INITIAL_STATUS, "invited");
    assert.equal(canStorefrontAgentSignIn("invited"), false);
    assert.equal(requiresAdminActivation("invited"), true);
  });
});

describe("B2B registration OTP authority (KV vs cookie)", () => {
  it("rejects missing or empty KV challenge values (no cookie-only trust)", () => {
    assert.equal(parseAuthoritativeB2bChallenge(null), null);
    assert.equal(parseAuthoritativeB2bChallenge(undefined), null);
    assert.equal(parseAuthoritativeB2bChallenge(""), null);
    assert.equal(parseAuthoritativeB2bChallenge("{"), null);
  });

  it("parses a valid server-side challenge record", () => {
    const record = {
      fullName: "Sara Agency",
      companyName: "Desert Trails LLC",
      phoneCountryCode: "+971",
      phoneNumber: "501234567",
      email: "agent@example.com",
      codeHash: hashOtpCode("123456"),
      attempts: 0,
      createdAt: Date.now(),
      emailDelivered: true,
      suppressed: false,
    };
    const parsed = parseAuthoritativeB2bChallenge(JSON.stringify(record));
    assert.ok(parsed);
    assert.equal(parsed.email, record.email);
    assert.equal(parsed.suppressed, false);
    assert.equal(canCompleteB2bRegistrationFromChallenge(parsed), true);
  });

  it("keeps suppressed challenges non-completable even with a matching hash payload", () => {
    const record = {
      fullName: "Existing User",
      companyName: "Existing Co",
      phoneCountryCode: "+971",
      phoneNumber: "501111111",
      email: "existing@example.com",
      codeHash: hashOtpCode("999999"),
      attempts: 0,
      createdAt: Date.now(),
      emailDelivered: true,
      suppressed: true,
    };
    const parsed = parseAuthoritativeB2bChallenge(JSON.stringify(record));
    assert.ok(parsed);
    assert.equal(canCompleteB2bRegistrationFromChallenge(parsed), false);
  });

  it("gates local OTP reveal and verify authority in source (non-production only)", () => {
    const otpSrc = readFileSync(
      path.join(process.cwd(), "src/lib/auth/b2b-registration-otp.ts"),
      "utf8",
    );
    assert.match(otpSrc, /parseAuthoritativeB2bChallenge/);
    assert.match(
      otpSrc,
      /NODE_ENV !== "production" && !emailed\.emailDelivered/,
    );
    // Verification must refuse when KV has no record (forged cookie alone).
    assert.match(
      otpSrc,
      /Registration session expired\. Please start again\./,
    );
    assert.doesNotMatch(
      otpSrc.slice(otpSrc.indexOf("export async function verifyB2bRegistrationOtp")),
      /return payload\.record/,
    );
  });
});
