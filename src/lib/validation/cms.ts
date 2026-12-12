import type { AccountStatus, PortalType, RoleScope } from "@/types/rbac";

export const MIN_STAFF_PASSWORD_LENGTH = 12;
export const MAX_STAFF_PASSWORD_LENGTH = 128;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_SLUG_REGEX = /^[a-z][a-z0-9_]{1,62}$/;

const ALLOWED_STATUSES: ReadonlySet<string> = new Set<AccountStatus>([
  "invited",
  "active",
  "suspended",
  "deactivated",
]);

const ALLOWED_USER_GROUPS: ReadonlySet<string> = new Set([
  "cms_staff",
  "tms_staff",
  "tms_agent",
]);

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function parseEmail(raw: FormDataEntryValue | null): ValidationResult<string> {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  return { ok: true, data: email };
}

export function parsePassword(
  raw: FormDataEntryValue | null,
  options: { requirePolicy?: boolean } = {},
): ValidationResult<string> {
  const password = typeof raw === "string" ? raw : "";
  if (!password) {
    return { ok: false, error: "Password is required." };
  }
  if (password.length > MAX_STAFF_PASSWORD_LENGTH) {
    return { ok: false, error: "Password exceeds the maximum allowed length." };
  }
  if (options.requirePolicy && password.length < MIN_STAFF_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters long.`,
    };
  }
  return { ok: true, data: password };
}

export function parseFullName(raw: FormDataEntryValue | null): ValidationResult<string> {
  const fullName = typeof raw === "string" ? raw.trim() : "";
  if (fullName.length < 2 || fullName.length > 120) {
    return { ok: false, error: "Full name must be between 2 and 120 characters." };
  }
  return { ok: true, data: fullName };
}

export function parseCompanyName(raw: FormDataEntryValue | null): ValidationResult<string> {
  const companyName = typeof raw === "string" ? raw.trim() : "";
  if (companyName.length < 2 || companyName.length > 160) {
    return { ok: false, error: "Company name must be between 2 and 160 characters." };
  }
  return { ok: true, data: companyName };
}

export function parsePhoneCountryCode(
  raw: FormDataEntryValue | null,
): ValidationResult<string> {
  const code = typeof raw === "string" ? raw.trim() : "";
  if (!/^\+\d{1,4}$/.test(code)) {
    return { ok: false, error: "Select a valid country calling code." };
  }
  return { ok: true, data: code };
}

export function parsePhoneNumber(raw: FormDataEntryValue | null): ValidationResult<string> {
  const digits = typeof raw === "string" ? raw.replace(/\D/g, "") : "";
  if (digits.length < 5 || digits.length > 15) {
    return { ok: false, error: "Enter a valid contact number (5–15 digits)." };
  }
  return { ok: true, data: digits };
}

export function parseUuid(
  raw: FormDataEntryValue | null,
  label = "Identifier",
): ValidationResult<string> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!UUID_REGEX.test(value)) {
    return { ok: false, error: `${label} is invalid.` };
  }
  return { ok: true, data: value };
}

export function parseUuidList(
  entries: FormDataEntryValue[],
  options: { min?: number; max?: number; label?: string } = {},
): ValidationResult<string[]> {
  const label = options.label ?? "Selection";
  const deduped = new Set<string>();

  for (const entry of entries) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (!UUID_REGEX.test(trimmed)) {
      return { ok: false, error: `${label} contains an invalid identifier.` };
    }
    deduped.add(trimmed);
  }

  const values = [...deduped];
  if (options.min !== undefined && values.length < options.min) {
    return { ok: false, error: `Please select at least ${options.min} item(s).` };
  }
  if (options.max !== undefined && values.length > options.max) {
    return { ok: false, error: `${label} exceeds the maximum allowed count.` };
  }
  return { ok: true, data: values };
}

export function parseAccountStatus(raw: FormDataEntryValue | null): ValidationResult<AccountStatus> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!ALLOWED_STATUSES.has(value)) {
    return { ok: false, error: "Invalid account status selected." };
  }
  return { ok: true, data: value as AccountStatus };
}

export function parsePortal(raw: FormDataEntryValue | null): ValidationResult<PortalType> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value !== "cms" && value !== "tms") {
    return { ok: false, error: "Invalid portal specified." };
  }
  return { ok: true, data: value };
}

export function parseRoleScope(
  raw: FormDataEntryValue | null,
  portal: PortalType,
): ValidationResult<RoleScope> {
  const value = typeof raw === "string" ? raw.trim() : "staff";
  if (portal === "cms") {
    if (value !== "staff") {
      return { ok: false, error: "CMS roles must use staff scope." };
    }
    return { ok: true, data: "staff" };
  }
  if (value !== "staff" && value !== "agent") {
    return { ok: false, error: "Invalid role scope selected." };
  }
  return { ok: true, data: value };
}

export function parseUserGroup(
  raw: FormDataEntryValue | null,
): ValidationResult<"cms_staff" | "tms_staff" | "tms_agent"> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!ALLOWED_USER_GROUPS.has(value)) {
    return { ok: false, error: "Invalid user group selected." };
  }
  return { ok: true, data: value as "cms_staff" | "tms_staff" | "tms_agent" };
}

export function parseRoleName(raw: FormDataEntryValue | null): ValidationResult<string> {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "Role name must be between 2 and 80 characters." };
  }
  return { ok: true, data: name };
}

export function parseRoleSlug(raw: FormDataEntryValue | null): ValidationResult<string> {
  const slug = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!ROLE_SLUG_REGEX.test(slug)) {
    return {
      ok: false,
      error:
        "Role slug must start with a lowercase letter and use only lowercase letters, numbers, and underscores.",
    };
  }
  return { ok: true, data: slug };
}

export function parseDescription(raw: FormDataEntryValue | null): ValidationResult<string> {
  const description = typeof raw === "string" ? raw.trim() : "";
  if (description.length > 500) {
    return { ok: false, error: "Description must be 500 characters or fewer." };
  }
  return { ok: true, data: description };
}

const OPTIONAL_HTTP_URL_REGEX = /^https?:\/\/[^\s]+$/i;
const DOMAIN_REGEX = /^(?=.{3,120}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const ASSET_PATH_REGEX = /^(?:\/[A-Za-z0-9._~/-]+|https:\/\/[^\s]+)$/;

export function parseBoundedText(
  raw: FormDataEntryValue | null,
  options: { label: string; min?: number; max: number; required?: boolean },
): ValidationResult<string> {
  const value = typeof raw === "string" ? raw.trim() : "";
  const min = options.min ?? 0;
  if (!value) {
    if (options.required === false && min === 0) return { ok: true, data: "" };
    return { ok: false, error: `${options.label} is required.` };
  }
  if (value.length < min || value.length > options.max) {
    return {
      ok: false,
      error: `${options.label} must be between ${min} and ${options.max} characters.`,
    };
  }
  return { ok: true, data: value };
}

export function parseBrandDomain(raw: FormDataEntryValue | null): ValidationResult<string> {
  const domain = typeof raw === "string" ? raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "") : "";
  if (!DOMAIN_REGEX.test(domain)) {
    return { ok: false, error: "Enter a valid brand domain (for example ngktours.com)." };
  }
  return { ok: true, data: domain };
}

export function parseOptionalHttpUrl(
  raw: FormDataEntryValue | null,
  label: string,
): ValidationResult<string> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { ok: true, data: "" };
  if (value.length > 300 || !OPTIONAL_HTTP_URL_REGEX.test(value)) {
    return { ok: false, error: `${label} must be a valid http(s) URL (max 300 characters).` };
  }
  return { ok: true, data: value };
}

export function parseAssetPath(
  raw: FormDataEntryValue | null,
  label: string,
): ValidationResult<string> {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value || value.length > 500 || !ASSET_PATH_REGEX.test(value)) {
    return {
      ok: false,
      error: `${label} must be a site path (e.g. /brand/logo.svg) or https URL.`,
    };
  }
  return { ok: true, data: value };
}

export function parseSupportPhone(raw: FormDataEntryValue | null): ValidationResult<string> {
  const phone = typeof raw === "string" ? raw.trim() : "";
  if (phone.length < 3 || phone.length > 40) {
    return { ok: false, error: "Support phone must be between 3 and 40 characters." };
  }
  return { ok: true, data: phone };
}

type SupabaseLikeError = {
  code?: string | null;
  message?: string | null;
} | null | undefined;

/**
 * Maps PostgreSQL / Supabase error codes to safe, user-facing messages so
 * internal schema, constraint, or RLS policy details are never leaked to the UI.
 */
export function mapSafeAdminError(error: SupabaseLikeError, fallback: string): string {
  const code = error?.code ?? "";
  const message = (error?.message ?? "").toLowerCase();

  if (message.includes("duplicate_active_adult_indexed_matrix")) {
    return "This tour already has an active adult-indexed pricing matrix. Only one active matrix is allowed per tour.";
  }
  if (code === "23505" || message.includes("already been registered") || message.includes("duplicate")) {
    return "A record with this unique value already exists.";
  }
  if (code === "23503") {
    return "One or more referenced roles or permissions no longer exist.";
  }
  if (code === "22P02") {
    return "One or more submitted identifiers have an invalid format.";
  }
  if (code === "42501") {
    return "You do not have permission to perform this action.";
  }
  if (code === "P0001") {
    if (message.includes("draft conflict")) {
      return "Draft conflict: reload and retry.";
    }
    if (message.includes("last active super admin")) {
      return "Cannot complete this change because at least one active Super Admin must remain.";
    }
    if (message.includes("cannot delete your own account")) {
      return "You cannot delete your own account.";
    }
    if (message.includes("core governance permissions")) {
      return "Core governance permissions cannot be removed from the Super Admin role.";
    }
    if (message.includes("scope")) {
      return "Selected roles do not match the target user's account type.";
    }
    return "This change violates a system safety rule.";
  }
  if (code === "42883" || code === "PGRST202" || code === "PGRST205" || code === "42P01") {
    return "A required database migration is pending. Please apply the latest SQL migration in Supabase.";
  }

  return fallback;
}
