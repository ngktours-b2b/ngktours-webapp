import {
  renderEmailContent,
  sanitizeEmailSubjectPart,
  sanitizeEmailText,
  sanitizeRenderedEmailHtml,
} from "@/lib/email/render-template";

export type OutboundTemplateBodies = {
  subject: string;
  htmlBody: string;
  textBody: string;
  isActive: boolean;
};

export type OutboundContentInput = {
  templateKey?: string;
  variables?: Record<string, string>;
  subject?: string;
  html?: string;
  text?: string;
  contentAlreadyRendered?: boolean;
  /** Pre-loaded CMS/catalog template (required when templateKey is set). */
  loadedTemplate?: OutboundTemplateBodies | null;
};

export type OutboundContentResult =
  | { ok: true; subject: string; html: string; text?: string }
  | { ok: false; error: string };

/**
 * Pure subject/html/text resolution used by `sendEmail`.
 * Exported so behavioral tests can exercise the same path without SMTP/DB.
 *
 * `contentAlreadyRendered` skips placeholder substitution but always runs
 * HTML sanitization (and subject/text control sanitizers).
 */
export function buildOutboundEmailContent(
  input: OutboundContentInput,
): OutboundContentResult {
  if (input.contentAlreadyRendered) {
    if (input.templateKey) {
      return {
        ok: false,
        error: "contentAlreadyRendered cannot be combined with templateKey.",
      };
    }
    if (!input.subject?.trim() || !input.html?.trim()) {
      return {
        ok: false,
        error: "Provide subject + html for already-rendered content.",
      };
    }
    return {
      ok: true,
      subject: sanitizeEmailSubjectPart(input.subject),
      html: sanitizeRenderedEmailHtml(input.html),
      text:
        typeof input.text === "string"
          ? sanitizeEmailText(input.text)
          : undefined,
    };
  }

  if (input.templateKey) {
    const template = input.loadedTemplate;
    if (!template) {
      return {
        ok: false,
        error: `Unknown template for key ${input.templateKey}.`,
      };
    }
    if (!template.isActive) {
      return {
        ok: false,
        error: `Template ${input.templateKey} is inactive.`,
      };
    }
    const vars = input.variables ?? {};
    return {
      ok: true,
      ...renderEmailContent(
        {
          subject: input.subject?.trim() ? input.subject : template.subject,
          html: input.html?.trim() ? input.html : template.htmlBody,
          text: input.text?.trim()
            ? input.text
            : template.textBody
              ? template.textBody
              : undefined,
        },
        vars,
      ),
    };
  }

  if (!input.subject?.trim() || !input.html?.trim()) {
    return {
      ok: false,
      error: "Provide subject + html, or a templateKey.",
    };
  }

  return {
    ok: true,
    ...renderEmailContent(
      {
        subject: input.subject,
        html: input.html,
        text: input.text,
      },
      input.variables ?? {},
    ),
  };
}
