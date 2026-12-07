"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadEmailTemplates } from "@/lib/cms/email-templates";
import { canManageSmtpSettings } from "@/lib/cms/smtp-permissions";
import {
  categoryRoutingToJson,
  loadSmtpProviderSecret,
  loadSmtpSettings,
  sendSmtpProviderTestEmail,
  testSmtpProviderConnection,
} from "@/lib/cms/smtp";
import {
  buildSmtpConnectionTestRpcArgs,
  toSafeSmtpSendTestMessage,
} from "@/lib/email/smtp-error";
import { consumeRateLimit } from "@/lib/media/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError, parseEmail } from "@/lib/validation/cms";
import type { EmailTemplateRecord } from "@/types/email-templates";
import {
  buildSampleVariables,
  getTemplateDefinition,
} from "@/types/email-templates";
import {
  createDefaultCategoryRouting,
  EMAIL_CATEGORIES,
  isEmailCategory,
  isSmtpProvider,
  type EmailCategoryRouting,
  type SmtpProvider,
  type SmtpSettings,
} from "@/types/smtp";

export type SmtpSettingsMutationState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  settings?: SmtpSettings;
  templates?: EmailTemplateRecord[];
};

const SMTP_PATH = "/cmsadmin/dashboard/settings/smtp";

function parseOptionalEmail(
  raw: FormDataEntryValue | null,
  label: string,
): { ok: true; data: string } | { ok: false; error: string } {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { ok: true, data: "" };
  const parsed = parseEmail(value);
  if (!parsed.ok) {
    return { ok: false, error: `${label} must be a valid email address.` };
  }
  return { ok: true, data: parsed.data };
}

function parseBoundedText(
  raw: FormDataEntryValue | null,
  max: number,
): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, max);
}

function parseProvider(formData: FormData): SmtpProvider | null {
  const raw = formData.get("provider");
  return typeof raw === "string" && isSmtpProvider(raw) ? raw : null;
}

async function reloadSettings(): Promise<SmtpSettings> {
  const supabase = await createSupabaseServerClient();
  const { settings } = await loadSmtpSettings(supabase);
  return settings;
}

export async function saveSmtpProviderSettingsAction(
  _prev: SmtpSettingsMutationState,
  formData: FormData,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage SMTP settings.",
    };
  }

  const provider = parseProvider(formData);
  if (!provider) {
    return { ok: false, message: null, error: "Unknown SMTP provider." };
  }

  const enabled = formData.get("enabled") === "on";
  const clearApiKey = formData.get("clear_api_key") === "on";
  const apiKeyRaw =
    typeof formData.get("api_key") === "string"
      ? String(formData.get("api_key")).trim()
      : "";

  const fromEmail = parseOptionalEmail(formData.get("from_email"), "From email");
  if (!fromEmail.ok) {
    return { ok: false, message: null, error: fromEmail.error };
  }

  const replyTo = parseOptionalEmail(formData.get("reply_to"), "Reply-To");
  if (!replyTo.ok) {
    return { ok: false, message: null, error: replyTo.error };
  }

  const fromName = parseBoundedText(formData.get("from_name"), 120);
  const messageStream =
    parseBoundedText(formData.get("message_stream"), 80) || "outbound";

  if (apiKeyRaw.length > 500) {
    return {
      ok: false,
      message: null,
      error: "API key / token is too long (max 500 characters).",
    };
  }

  let apiKeyParam: string | null = null;
  if (clearApiKey) {
    apiKeyParam = "";
  } else if (apiKeyRaw) {
    apiKeyParam = apiKeyRaw;
  }

  const { error } = await supabase.rpc("admin_update_cms_smtp_provider", {
    p_provider: provider,
    p_enabled: enabled,
    p_api_key: apiKeyParam,
    p_from_email: fromEmail.data,
    p_from_name: fromName,
    p_reply_to: replyTo.data,
    p_message_stream: messageStream,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save SMTP settings."),
    };
  }

  revalidatePath(SMTP_PATH);
  return {
    ok: true,
    message: `${provider === "resend" ? "Resend" : "Postmark"} connection settings saved.`,
    error: null,
    settings: await reloadSettings(),
  };
}

/** Assign every email category to one provider (bulk control). */
export async function assignAllCategoriesToProviderAction(
  provider: string,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage SMTP settings.",
    };
  }

  if (!isSmtpProvider(provider)) {
    return { ok: false, message: null, error: "Unknown SMTP provider." };
  }

  const { error } = await supabase.rpc("admin_assign_all_cms_smtp_categories", {
    p_provider: provider,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to assign categories."),
    };
  }

  revalidatePath(SMTP_PATH);
  const label = provider === "resend" ? "Resend" : "Postmark";
  return {
    ok: true,
    message: `All email categories now use ${label}. Fallback still uses the other provider when enabled.`,
    error: null,
    settings: await reloadSettings(),
  };
}

export async function saveSmtpCategoryRoutingAction(
  _prev: SmtpSettingsMutationState,
  formData: FormData,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage SMTP settings.",
    };
  }

  const fallbackEnabled = formData.get("fallback_enabled") === "on";
  const routing: EmailCategoryRouting = createDefaultCategoryRouting();

  for (const category of EMAIL_CATEGORIES) {
    const providerRaw = formData.get(`cat_${category}_provider`);
    if (typeof providerRaw !== "string" || !isSmtpProvider(providerRaw)) {
      return {
        ok: false,
        message: null,
        error: `Choose Resend or Postmark for ${category}.`,
      };
    }

    const fromEmail = parseOptionalEmail(
      formData.get(`cat_${category}_from_email`),
      `${category} from email`,
    );
    if (!fromEmail.ok) {
      return { ok: false, message: null, error: fromEmail.error };
    }

    const replyTo = parseOptionalEmail(
      formData.get(`cat_${category}_reply_to`),
      `${category} reply-to`,
    );
    if (!replyTo.ok) {
      return { ok: false, message: null, error: replyTo.error };
    }

    routing[category] = {
      provider: providerRaw,
      fromEmail: fromEmail.data,
      fromName: parseBoundedText(formData.get(`cat_${category}_from_name`), 120),
      replyTo: replyTo.data,
    };
  }

  const { error } = await supabase.rpc("admin_update_cms_smtp_category_routing", {
    p_routing: categoryRoutingToJson(routing),
    p_fallback_enabled: fallbackEnabled,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save category routing."),
    };
  }

  revalidatePath(SMTP_PATH);
  return {
    ok: true,
    message: "Email category routing saved.",
    error: null,
    settings: await reloadSettings(),
  };
}

export async function testSmtpProviderAction(
  provider: string,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to test SMTP connections.",
    };
  }

  if (!isSmtpProvider(provider)) {
    return { ok: false, message: null, error: "Unknown SMTP provider." };
  }

  const rate = consumeRateLimit({
    key: `smtp-test:${staff!.userId}:${provider}`,
    limit: 10,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: "Too many connection tests. Please wait a moment and try again.",
    };
  }

  const secret = await loadSmtpProviderSecret(supabase, provider);
  if (!secret) {
    return {
      ok: false,
      message: null,
      error: `Save a ${provider === "resend" ? "Resend API key" : "Postmark server token"} before testing.`,
    };
  }

  const result = await testSmtpProviderConnection(provider, secret);
  const record = buildSmtpConnectionTestRpcArgs(provider, result);

  await supabase.rpc("admin_record_cms_smtp_connection_test", record);

  revalidatePath(SMTP_PATH);
  const settings = await reloadSettings();

  if (!result.ok) {
    return {
      ok: false,
      message: null,
      error: record.p_message,
      settings,
    };
  }

  return {
    ok: true,
    message: record.p_message,
    error: null,
    settings,
  };
}

export async function sendSmtpTestEmailAction(
  provider: string,
  toEmail?: string,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to send SMTP test emails.",
    };
  }

  if (!isSmtpProvider(provider)) {
    return { ok: false, message: null, error: "Unknown SMTP provider." };
  }

  const rate = consumeRateLimit({
    key: `smtp-test-email:${staff!.userId}:${provider}`,
    limit: 5,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      message: null,
      error: "Too many test emails. Please wait a moment and try again.",
    };
  }

  const { settings } = await loadSmtpSettings(supabase);
  const providerSettings = settings[provider];

  const providerLabel = provider === "resend" ? "Resend" : "Postmark";

  if (!toEmail?.trim()) {
    return {
      ok: false,
      message: null,
      error: "Enter an email address to send the test mail to.",
      settings,
    };
  }

  const recipient = parseEmail(toEmail.trim());
  if (!recipient.ok) {
    return {
      ok: false,
      message: null,
      error: "Enter a valid recipient email address.",
      settings,
    };
  }

  if (
    !providerSettings.enabled ||
    !providerSettings.apiKeyConfigured ||
    providerSettings.lastTestOk !== true
  ) {
    return {
      ok: false,
      message: null,
      error: `${providerLabel} is not connected. Save credentials, enable the provider, and run Test successfully first.`,
      settings,
    };
  }

  if (!providerSettings.fromEmail.trim()) {
    return {
      ok: false,
      message: null,
      error: `Set a From email for ${providerLabel} before sending a test email.`,
      settings,
    };
  }

  const secret = await loadSmtpProviderSecret(supabase, provider);
  if (!secret) {
    return {
      ok: false,
      message: null,
      error: `Missing ${provider === "resend" ? "Resend API key" : "Postmark server token"}.`,
      settings,
    };
  }

  const result = await sendSmtpProviderTestEmail({
    provider,
    secret,
    to: recipient.data,
    fromEmail: providerSettings.fromEmail,
    fromName: providerSettings.fromName || "NGK Tours",
    replyTo: providerSettings.replyTo || undefined,
    messageStream:
      provider === "postmark" ? providerSettings.messageStream || "outbound" : undefined,
  });

  if (!result.ok) {
    return {
      ok: false,
      message: null,
      error: toSafeSmtpSendTestMessage(provider, false, result.message),
      settings,
    };
  }

  const safeMessage = toSafeSmtpSendTestMessage(provider, true, result.message);
  return {
    ok: true,
    message: `${safeMessage} Delivered to ${recipient.data}.`,
    error: null,
    settings,
  };
}

async function reloadTemplates(): Promise<EmailTemplateRecord[]> {
  const supabase = await createSupabaseServerClient();
  const { templates } = await loadEmailTemplates(supabase);
  return templates;
}

export async function saveEmailTemplateAction(
  _prev: SmtpSettingsMutationState,
  formData: FormData,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to manage email templates.",
    };
  }

  const categoryRaw = formData.get("category");
  const templateKeyRaw = formData.get("template_key");
  const category =
    typeof categoryRaw === "string" && isEmailCategory(categoryRaw)
      ? categoryRaw
      : null;
  const templateKey =
    typeof templateKeyRaw === "string" ? templateKeyRaw.trim() : "";

  if (!category || !templateKey) {
    return { ok: false, message: null, error: "Unknown email template." };
  }

  const definition = getTemplateDefinition(category, templateKey);
  if (!definition) {
    return { ok: false, message: null, error: "Template is not in the catalog." };
  }

  const name = parseBoundedText(formData.get("name"), 120) || definition.name;
  const subject = parseBoundedText(formData.get("subject"), 300);
  const htmlBody =
    typeof formData.get("html_body") === "string"
      ? String(formData.get("html_body"))
      : "";
  const textBody =
    typeof formData.get("text_body") === "string"
      ? String(formData.get("text_body")).slice(0, 100000)
      : "";
  const isActive = formData.get("is_active") === "on";

  if (!subject) {
    return { ok: false, message: null, error: "Subject is required." };
  }
  if (!htmlBody.trim()) {
    return { ok: false, message: null, error: "HTML body is required." };
  }
  if (htmlBody.length > 200000) {
    return { ok: false, message: null, error: "HTML body is too large." };
  }

  const { error } = await supabase.rpc("admin_upsert_cms_email_template", {
    p_category: category,
    p_template_key: templateKey,
    p_name: name,
    p_subject: subject,
    p_html_body: htmlBody,
    p_text_body: textBody,
    p_is_active: isActive,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to save email template."),
    };
  }

  revalidatePath(SMTP_PATH);
  return {
    ok: true,
    message: `Template “${name}” saved.`,
    error: null,
    templates: await reloadTemplates(),
  };
}

export type EmailTemplatePreviewResult =
  | { ok: true; subject: string; html: string; text?: string }
  | { ok: false; error: string };

/**
 * Server-side email template preview using the same sanitizer as outbound send.
 */
export async function previewEmailTemplateAction(input: {
  subject: string;
  htmlBody: string;
  textBody: string;
  category: string;
  templateKey: string;
}): Promise<EmailTemplatePreviewResult> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return { ok: false, error: "You do not have permission to preview templates." };
  }

  if (!isEmailCategory(input.category)) {
    return { ok: false, error: "Unknown category." };
  }

  const definition = getTemplateDefinition(input.category, input.templateKey);
  const sampleVars = definition ? buildSampleVariables(definition) : {};

  const { renderEmailContent } = await import("@/lib/email/render-template");
  const rendered = renderEmailContent(
    {
      subject: input.subject,
      html: input.htmlBody,
      text: input.textBody,
    },
    sampleVars,
  );

  return {
    ok: true,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
  };
}

export async function resetEmailTemplateAction(
  category: string,
  templateKey: string,
): Promise<SmtpSettingsMutationState> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageSmtpSettings(staff)) {
    return {
      ok: false,
      message: null,
      error: "You do not have permission to reset email templates.",
    };
  }

  if (!isEmailCategory(category)) {
    return { ok: false, message: null, error: "Unknown category." };
  }

  const { error } = await supabase.rpc("admin_reset_cms_email_template", {
    p_category: category,
    p_template_key: templateKey,
  });

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to reset email template."),
    };
  }

  revalidatePath(SMTP_PATH);
  return {
    ok: true,
    message: "Template restored to the built-in default.",
    error: null,
    templates: await reloadTemplates(),
  };
}
