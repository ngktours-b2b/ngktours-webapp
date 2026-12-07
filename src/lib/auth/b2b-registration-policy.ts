import type { AccountStatus } from "@/types/rbac";

/**
 * Self-registered B2B agents start as invited until email verification
 * and explicit CMS admin activation (status → active).
 */
export const B2B_SELF_REGISTER_INITIAL_STATUS: AccountStatus = "invited";

/** Storefront login requires an active profile (see get_storefront_auth_context). */
export function canStorefrontAgentSignIn(status: AccountStatus): boolean {
  return status === "active";
}

export function requiresAdminActivation(status: AccountStatus): boolean {
  return status === "invited";
}

/**
 * Whether registration may issue a usable OTP, or must take the
 * anti-enumeration suppress path (existing profile / account).
 */
export type B2bRegistrationStartMode = "issue_otp" | "suppress_existing";

export function resolveB2bRegistrationStartMode(
  emailAlreadyRegistered: boolean,
): B2bRegistrationStartMode {
  return emailAlreadyRegistered ? "suppress_existing" : "issue_otp";
}

/** Public copy when the client advances to the OTP step (delivered path). */
export function b2bRegistrationOtpSentMessage(email: string): string {
  return `We sent a 6-digit code to ${email}.`;
}

/** Public copy when local/dev reveals a setup code because SMTP is unavailable. */
export const B2B_REGISTRATION_SETUP_CODE_MESSAGE =
  "Email delivery is not configured yet. Use the setup code below.";

/**
 * Generic completion failure — must not mention account existence,
 * uniqueness conflicts, or agent status.
 */
export const B2B_REGISTRATION_GENERIC_COMPLETE_ERROR =
  "Unable to complete registration. Please try again.";

/**
 * Builds the public OTP-step fields so existing and new emails share
 * the same client-visible shape (aside from local SMTP setup-reveal).
 */
export function buildPublicB2bRegistrationOtpStart(input: {
  email: string;
  fullName: string;
  companyName: string;
  phoneCountryCode: string;
  phoneNumber: string;
  emailDelivered: boolean;
  setupRevealCode: string | null;
}): {
  step: "otp";
  email: string;
  fullName: string;
  companyName: string;
  phoneCountryCode: string;
  phoneNumber: string;
  setupRevealCode: string | null;
  emailDelivered: boolean;
  message: string;
  error: null;
} {
  return {
    step: "otp",
    email: input.email,
    fullName: input.fullName,
    companyName: input.companyName,
    phoneCountryCode: input.phoneCountryCode,
    phoneNumber: input.phoneNumber,
    setupRevealCode: input.setupRevealCode,
    emailDelivered: input.emailDelivered,
    message: input.emailDelivered
      ? b2bRegistrationOtpSentMessage(input.email)
      : B2B_REGISTRATION_SETUP_CODE_MESSAGE,
    error: null,
  };
}

/**
 * Whether a registration challenge may create an account after a correct OTP.
 * Suppressed (existing-email) challenges never may — prevents takeover / duplicate roles.
 */
export function canCompleteB2bRegistrationFromChallenge(challenge: {
  suppressed?: boolean;
}): boolean {
  return challenge.suppressed !== true;
}

/**
 * Minimal shape required for an authoritative B2B registration challenge.
 * Cookie payloads alone are not trusted — see parseAuthoritativeB2bChallenge.
 */
export type B2bRegistrationChallengeRecord = {
  fullName: string;
  companyName: string;
  phoneCountryCode: string;
  phoneNumber: string;
  email: string;
  codeHash: string;
  attempts: number;
  createdAt: number;
  emailDelivered: boolean;
  setupRevealCode?: string;
  suppressed?: boolean;
};

/**
 * Server-side KV is the only authoritative challenge source.
 * Cookie-embedded records must never authorize verification by themselves.
 */
export function parseAuthoritativeB2bChallenge(
  kvValue: string | null | undefined,
): B2bRegistrationChallengeRecord | null {
  if (!kvValue) return null;
  try {
    const record = JSON.parse(kvValue) as B2bRegistrationChallengeRecord;
    if (!record?.email || !record?.codeHash || typeof record.createdAt !== "number") {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}
