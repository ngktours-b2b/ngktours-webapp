import "server-only";

import { loadEmailTemplate } from "@/lib/cms/email-templates";
import {
  buildEnvRuntimeConfig,
  loadSmtpRuntimeConfig,
  type SmtpRuntimeConfig,
} from "@/lib/cms/smtp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { renderTemplateString } from "@/types/email-templates";
import {
  normalizeEmailCategory,
  resolveCategoryProvider,
  type EmailCategory,
  type EmailCategoryInput,
  type SmtpProvider,
} from "@/types/smtp";
import {
  sendViaPostmark,
  sendViaResend,
  type ProviderSendResult,
} from "./providers";

export type SendEmailInput = {
  category: EmailCategoryInput | string;
  to: string | string[];
  /** When set, loads the CMS template and merges `variables`. */
  templateKey?: string;
  variables?: Record<string, string>;
  /** Explicit content (used when templateKey is omitted, or as override). */
  subject?: string;
  html?: string;
  text?: string;
  replyTo?: string;
  fromEmail?: string;
  fromName?: string;
  tags?: string[];
};

export type SendEmailResult = {
  ok: boolean;
  category: EmailCategory | null;
  provider: SmtpProvider | null;
  fallbackUsed: boolean;
  messageId: string | null;
  error: string | null;
  attempts: ProviderSendResult[];
};

function otherProvider(provider: SmtpProvider): SmtpProvider {
  return provider === "resend" ? "postmark" : "resend";
}

function providerReady(config: SmtpRuntimeConfig, provider: SmtpProvider): boolean {
  if (provider === "resend") {
    return Boolean(config.providers.resend.enabled && config.providers.resend.apiKey);
  }
  return Boolean(
    config.providers.postmark.enabled && config.providers.postmark.serverToken,
  );
}

function resolveFromFields(
  config: SmtpRuntimeConfig,
  category: EmailCategory,
  provider: SmtpProvider,
  overrides: Pick<SendEmailInput, "fromEmail" | "fromName" | "replyTo">,
): { fromEmail: string; fromName: string; replyTo: string } {
  const route = config.categories[category];
  const providerCfg =
    provider === "resend" ? config.providers.resend : config.providers.postmark;

  return {
    fromEmail:
      overrides.fromEmail?.trim() ||
      route.fromEmail ||
      providerCfg.fromEmail ||
      "",
    fromName:
      overrides.fromName?.trim() ||
      route.fromName ||
      providerCfg.fromName ||
      "",
    replyTo:
      overrides.replyTo?.trim() ||
      route.replyTo ||
      providerCfg.replyTo ||
      "",
  };
}

async function resolveContent(
  input: SendEmailInput,
  category: EmailCategory,
): Promise<
  | { ok: true; subject: string; html: string; text?: string }
  | { ok: false; error: string }
> {
  if (input.templateKey) {
    const admin = createSupabaseAdminClient();
    const template = await loadEmailTemplate(admin, category, input.templateKey);
    if (!template) {
      return {
        ok: false,
        error: `Unknown template ${category}/${input.templateKey}.`,
      };
    }
    if (!template.isActive) {
      return {
        ok: false,
        error: `Template ${category}/${input.templateKey} is inactive.`,
      };
    }
    const vars = input.variables ?? {};
    return {
      ok: true,
      subject: input.subject?.trim()
        ? renderTemplateString(input.subject, vars)
        : renderTemplateString(template.subject, vars),
      html: input.html?.trim()
        ? renderTemplateString(input.html, vars)
        : renderTemplateString(template.htmlBody, vars),
      text: input.text?.trim()
        ? renderTemplateString(input.text, vars)
        : template.textBody
          ? renderTemplateString(template.textBody, vars)
          : undefined,
    };
  }

  if (!input.subject?.trim() || !input.html?.trim()) {
    return {
      ok: false,
      error: "Provide subject + html, or a templateKey.",
    };
  }

  const vars = input.variables ?? {};
  return {
    ok: true,
    subject: renderTemplateString(input.subject, vars),
    html: renderTemplateString(input.html, vars),
    text: input.text ? renderTemplateString(input.text, vars) : undefined,
  };
}

async function dispatchToProvider(
  config: SmtpRuntimeConfig,
  provider: SmtpProvider,
  category: EmailCategory,
  input: SendEmailInput,
  content: { subject: string; html: string; text?: string },
): Promise<ProviderSendResult> {
  const from = resolveFromFields(config, category, provider, input);
  if (!from.fromEmail) {
    return {
      ok: false,
      provider,
      messageId: null,
      error: `Missing From email for ${provider}.`,
    };
  }

  const payload = {
    to: input.to,
    subject: content.subject,
    html: content.html,
    text: content.text,
    fromEmail: from.fromEmail,
    fromName: from.fromName,
    replyTo: from.replyTo || undefined,
    messageStream:
      provider === "postmark" ? config.providers.postmark.messageStream : undefined,
    tags: input.tags ?? [category, input.templateKey].filter(Boolean) as string[],
  };

  if (provider === "resend") {
    return sendViaResend(config.providers.resend.apiKey, payload);
  }
  return sendViaPostmark(config.providers.postmark.serverToken, payload);
}

/**
 * Central email dispatcher.
 * Resolves provider from category routing (legacy `otp` / `transactional` aliases
 * supported), optionally renders a CMS template, and falls back to the secondary
 * provider when enabled.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const category = normalizeEmailCategory(String(input.category ?? ""));
  if (!category) {
    return {
      ok: false,
      category: null,
      provider: null,
      fallbackUsed: false,
      messageId: null,
      error: `Unknown email category: ${String(input.category)}`,
      attempts: [],
    };
  }

  const content = await resolveContent(input, category);
  if (!content.ok) {
    return {
      ok: false,
      category,
      provider: null,
      fallbackUsed: false,
      messageId: null,
      error: content.error,
      attempts: [],
    };
  }

  let config: SmtpRuntimeConfig | null = null;
  try {
    const admin = createSupabaseAdminClient();
    config = await loadSmtpRuntimeConfig(admin);
  } catch (error) {
    console.error(
      "[NGK Email] SMTP config load failed:",
      error instanceof Error ? error.message : error,
    );
    config = null;
  }

  // DB/admin failures must not block OTP when RESEND_* / POSTMARK_* env is set.
  if (!config) {
    config = buildEnvRuntimeConfig();
  }

  if (!config) {
    return {
      ok: false,
      category,
      provider: null,
      fallbackUsed: false,
      messageId: null,
      error:
        "SMTP is not configured. Set RESEND_API_KEY + RESEND_FROM_EMAIL (or Postmark equivalents) in Vercel / .env.local, or configure CMS → Settings → SMTP.",
      attempts: [],
    };
  }

  const primary = resolveCategoryProvider(config.categories, category);
  const attempts: ProviderSendResult[] = [];

  if (!providerReady(config, primary)) {
    attempts.push({
      ok: false,
      provider: primary,
      messageId: null,
      error: `${primary} is disabled or missing credentials.`,
    });
  } else {
    const primaryResult = await dispatchToProvider(
      config,
      primary,
      category,
      input,
      content,
    );
    attempts.push(primaryResult);
    if (primaryResult.ok) {
      return {
        ok: true,
        category,
        provider: primary,
        fallbackUsed: false,
        messageId: primaryResult.messageId,
        error: null,
        attempts,
      };
    }
  }

  if (!config.fallbackEnabled) {
    return {
      ok: false,
      category,
      provider: primary,
      fallbackUsed: false,
      messageId: null,
      error: attempts.at(-1)?.error ?? "Email send failed.",
      attempts,
    };
  }

  const secondary = otherProvider(primary);
  if (!providerReady(config, secondary)) {
    return {
      ok: false,
      category,
      provider: primary,
      fallbackUsed: false,
      messageId: null,
      error:
        attempts.at(-1)?.error ??
        `${secondary} fallback is unavailable (disabled or missing credentials).`,
      attempts,
    };
  }

  const fallbackResult = await dispatchToProvider(
    config,
    secondary,
    category,
    input,
    content,
  );
  attempts.push(fallbackResult);

  if (fallbackResult.ok) {
    return {
      ok: true,
      category,
      provider: secondary,
      fallbackUsed: true,
      messageId: fallbackResult.messageId,
      error: null,
      attempts,
    };
  }

  return {
    ok: false,
    category,
    provider: primary,
    fallbackUsed: true,
    messageId: null,
    error: fallbackResult.error ?? attempts[0]?.error ?? "Email send failed.",
    attempts,
  };
}
