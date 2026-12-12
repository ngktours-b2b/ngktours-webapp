export const SERVICE_CODE_MIN_LENGTH = 2;
export const SERVICE_CODE_MAX_LENGTH = 80;
export const SERVICE_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

export type ServiceCodeValidationResult =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

/**
 * Validates and normalizes an operator-managed service code across NGK service
 * categories (tours today; packages, hotels, transfers in future phases).
 *
 * - Trims leading/trailing whitespace.
 * - Preserves operator casing for display; uniqueness is enforced case-insensitively.
 * - Supports an unset (null) state unless `allowUnset` is false.
 */
export function validateServiceCode(
  raw: string | null | undefined,
  options: { allowUnset?: boolean } = {},
): ServiceCodeValidationResult {
  const allowUnset = options.allowUnset !== false;
  const trimmed = (raw ?? "").trim();

  if (trimmed.length === 0) {
    if (!allowUnset) {
      return {
        ok: false,
        error: "Service code cannot be empty once assigned.",
      };
    }
    return { ok: true, value: null };
  }

  if (
    trimmed.length < SERVICE_CODE_MIN_LENGTH ||
    trimmed.length > SERVICE_CODE_MAX_LENGTH
  ) {
    return {
      ok: false,
      error: `Service code must be between ${SERVICE_CODE_MIN_LENGTH} and ${SERVICE_CODE_MAX_LENGTH} characters.`,
    };
  }

  if (!SERVICE_CODE_PATTERN.test(trimmed)) {
    return {
      ok: false,
      error:
        "Service code must start with a letter or number and use only letters, numbers, hyphens (-), underscores (_), dots (.), or slashes (/).",
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Formats a full database UUID into a compact, readable identifier for dense
 * spreadsheet columns while callers preserve the complete UUID internally.
 */
export function formatCompactRecordId(id: string): string {
  const trimmed = id.trim();
  if (trimmed.length <= 10) return trimmed;
  return trimmed.slice(0, 8).toUpperCase();
}
