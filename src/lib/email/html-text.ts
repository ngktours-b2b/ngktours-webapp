const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const SUBJECT_BREAK_RE =
  /[\r\n\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g;

/** Escape scalar values for HTML text / attribute insertion (non-sanitizer paths). */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Strip C0 controls for plain-text email bodies; keep readable Unicode. */
export function sanitizeEmailText(value: string): string {
  return value.replace(CONTROL_CHARS_RE, "");
}

/** Strip CR/LF, Unicode line separators, and other header-injection controls. */
export function sanitizeEmailSubjectPart(value: string): string {
  return value.replace(SUBJECT_BREAK_RE, "");
}
