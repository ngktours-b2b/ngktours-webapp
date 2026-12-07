import "server-only";

import {
  EMAIL_URL_VARIABLE_KEYS,
  getApprovedEmailLinkOrigins,
  getApprovedEmailMediaOrigins,
  validateEmailLinkUrl,
} from "@/lib/email/email-url-policy";
import {
  escapeHtml,
  sanitizeEmailSubjectPart,
  sanitizeEmailText,
} from "@/lib/email/html-text";
import { sanitizeEmailHtml } from "@/lib/email/sanitize-email-html";

export type EmailRenderContext = "html" | "text" | "subject";

export {
  EMAIL_URL_VARIABLE_KEYS,
  getApprovedEmailLinkOrigins,
  getApprovedEmailMediaOrigins,
  validateEmailLinkUrl,
} from "@/lib/email/email-url-policy";

export {
  escapeHtml,
  sanitizeEmailSubjectPart,
  sanitizeEmailText,
} from "@/lib/email/html-text";

export { sanitizeEmailHtml } from "@/lib/email/sanitize-email-html";

const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export type RenderEmailTemplateOptions = {
  /** Override URL-key set for text/subject URL placeholders. */
  urlKeys?: ReadonlySet<string>;
  /** Override approved link origins. */
  approvedOrigins?: readonly string[];
  /** Override approved image/media origins for src. */
  approvedMediaOrigins?: readonly string[];
  /** Override NODE_ENV for origin allowlist tests. */
  nodeEnv?: string;
};

function substitutePlaceholders(
  template: string,
  variables: Record<string, string>,
  resolve: (key: string, raw: string) => string,
): string {
  return template.replace(PLACEHOLDER_RE, (_match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key)) {
      return `{{${key}}}`;
    }
    return resolve(key, variables[key] ?? "");
  });
}

function resolveTextOrSubjectValue(
  key: string,
  raw: string,
  context: "text" | "subject",
  urlKeys: ReadonlySet<string>,
  approvedOrigins: readonly string[],
): string {
  if (urlKeys.has(key)) {
    const validated = validateEmailLinkUrl(raw, approvedOrigins);
    if (!validated) return "";
    return context === "subject"
      ? sanitizeEmailSubjectPart(validated)
      : sanitizeEmailText(validated);
  }
  return context === "subject"
    ? sanitizeEmailSubjectPart(raw)
    : sanitizeEmailText(raw);
}

function renderHtmlEmailTemplate(
  template: string,
  variables: Record<string, string>,
  options: RenderEmailTemplateOptions,
): string {
  // Escape placeholders first so variable values cannot introduce new tags.
  // sanitize-html then parses entities into text nodes and re-serializes once
  // (no durable double-encoding for normal text like `A & B` / `<script>`).
  const substituted = substitutePlaceholders(template, variables, (_key, raw) =>
    escapeHtml(raw),
  );
  return sanitizeEmailHtml(substituted, options);
}

/**
 * Render a Mustache-style `{{key}}` template with context-aware escaping.
 * HTML uses server-side sanitize-html + NGK origin checks.
 * Unknown placeholders are left unchanged as `{{key}}`.
 */
export function renderEmailTemplate(
  template: string,
  variables: Record<string, string>,
  context: EmailRenderContext,
  options: RenderEmailTemplateOptions = {},
): string {
  const urlKeys = options.urlKeys ?? EMAIL_URL_VARIABLE_KEYS;
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const linkOrigins =
    options.approvedOrigins ?? getApprovedEmailLinkOrigins(nodeEnv);

  if (context === "html") {
    return renderHtmlEmailTemplate(template, variables, {
      ...options,
      nodeEnv,
      approvedOrigins: linkOrigins,
      approvedMediaOrigins:
        options.approvedMediaOrigins ?? getApprovedEmailMediaOrigins(nodeEnv),
    });
  }

  return substitutePlaceholders(template, variables, (key, raw) =>
    resolveTextOrSubjectValue(key, raw, context, urlKeys, linkOrigins),
  );
}

/** Convenience: render subject + html + optional text with matching rules. */
export function renderEmailContent(
  input: {
    subject: string;
    html: string;
    text?: string;
  },
  variables: Record<string, string>,
  options: RenderEmailTemplateOptions = {},
): { subject: string; html: string; text?: string } {
  return {
    subject: renderEmailTemplate(input.subject, variables, "subject", options),
    html: renderEmailTemplate(input.html, variables, "html", options),
    text:
      typeof input.text === "string"
        ? renderEmailTemplate(input.text, variables, "text", options)
        : undefined,
  };
}

/**
 * Sanitize already-built HTML without placeholder interpolation.
 * Used for contentAlreadyRendered and any trusted pre-built bodies.
 */
export function sanitizeRenderedEmailHtml(
  html: string,
  options: RenderEmailTemplateOptions = {},
): string {
  return sanitizeEmailHtml(html, options);
}

/** Facade previously on email-templates; server-only HTML-aware rendering. */
export function renderTemplateString(
  template: string,
  variables: Record<string, string>,
  context: EmailRenderContext = "html",
): string {
  return renderEmailTemplate(template, variables, context);
}
