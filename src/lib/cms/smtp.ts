import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json, PublicTables } from "@/types/database.types";
import {
  classifySmtpTransportError,
  SMTP_SANITIZER_FAILURE_MESSAGE,
  smtpConnectionAuthRejectedMessage,
  smtpConnectionClassifiedFailureMessage,
  smtpConnectionHttpStatusMessage,
  smtpConnectionSuccessMessage,
  toSafeSmtpLastTestMessage,
  toSafeSmtpSendTestMessage,
} from "@/lib/email/smtp-error";
import {
  createDefaultCategoryRouting,
  DEFAULT_SMTP_SETTINGS,
  EMAIL_CATEGORIES,
  isSmtpProvider,
  type EmailCategory,
  type EmailCategoryRoute,
  type EmailCategoryRouting,
  type SmtpProvider,
  type SmtpProviderSettings,
  type SmtpSettings,
} from "@/types/smtp";

type SmtpRow = PublicTables<"cms_smtp_settings">;

export type SmtpConnectionTestResult = {
  ok: boolean;
  message: string;
};

/** Runtime credentials used by the email dispatcher (never expose to clients). */
export type SmtpRuntimeConfig = {
  fallbackEnabled: boolean;
  categories: EmailCategoryRouting;
  providers: {
    resend: {
      enabled: boolean;
      apiKey: string;
      fromEmail: string;
      fromName: string;
      replyTo: string;
    };
    postmark: {
      enabled: boolean;
      serverToken: string;
      fromEmail: string;
      fromName: string;
      replyTo: string;
      messageStream: string;
    };
  };
};

function maskSecret(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

function parseCategoryRoute(
  raw: unknown,
  legacyFallback: SmtpProvider,
): EmailCategoryRoute {
  const defaults: EmailCategoryRoute = {
    provider: legacyFallback,
    fromEmail: "",
    fromName: "",
    replyTo: "",
  };
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const providerRaw = typeof obj.provider === "string" ? obj.provider : "";
  // Migrate legacy "default" assignments to an explicit provider.
  const provider =
    providerRaw === "default"
      ? legacyFallback
      : isSmtpProvider(providerRaw)
        ? providerRaw
        : legacyFallback;
  return {
    provider,
    fromEmail: typeof obj.fromEmail === "string" ? obj.fromEmail.trim() : "",
    fromName: typeof obj.fromName === "string" ? obj.fromName.trim() : "",
    replyTo: typeof obj.replyTo === "string" ? obj.replyTo.trim() : "",
  };
}

export function parseCategoryRouting(
  raw: Json | null | undefined,
  legacyFallback: SmtpProvider = "resend",
): EmailCategoryRouting {
  const base = createDefaultCategoryRouting();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  for (const key of EMAIL_CATEGORIES) {
    base[key] = parseCategoryRoute(obj[key], legacyFallback);
  }
  return base;
}

function mapProviderSettings(
  provider: SmtpProvider,
  enabled: boolean,
  fromEmail: string,
  fromName: string,
  replyTo: string,
  messageStream: string,
  secret: string,
  lastTestAt: string | null,
  lastTestOk: boolean | null,
  lastTestMessage: string | null,
): SmtpProviderSettings {
  return {
    enabled,
    fromEmail: fromEmail ?? "",
    fromName: fromName ?? "",
    replyTo: replyTo ?? "",
    messageStream: messageStream || "outbound",
    apiKeyConfigured: Boolean(secret?.trim()),
    maskedApiKey: maskSecret(secret ?? ""),
    lastTestAt,
    lastTestOk,
    lastTestMessage: toSafeSmtpLastTestMessage(
      provider,
      lastTestOk,
      lastTestMessage,
    ),
  };
}

function mapRow(row: SmtpRow): SmtpSettings {
  const legacyFallback = isSmtpProvider(row.default_provider)
    ? row.default_provider
    : "resend";

  return {
    resend: mapProviderSettings(
      "resend",
      row.resend_enabled,
      row.resend_from_email,
      row.resend_from_name,
      row.resend_reply_to,
      "outbound",
      row.resend_api_key,
      row.resend_last_test_at,
      row.resend_last_test_ok,
      row.resend_last_test_message,
    ),
    postmark: mapProviderSettings(
      "postmark",
      row.postmark_enabled,
      row.postmark_from_email,
      row.postmark_from_name,
      row.postmark_reply_to,
      row.postmark_message_stream,
      row.postmark_server_token,
      row.postmark_last_test_at,
      row.postmark_last_test_ok,
      row.postmark_last_test_message,
    ),
    fallbackEnabled: row.fallback_enabled ?? true,
    categories: parseCategoryRouting(row.category_routing, legacyFallback),
    updatedAt: row.updated_at,
  };
}

export async function loadSmtpSettings(
  supabase: SupabaseClient<Database>,
): Promise<{ settings: SmtpSettings; migrationPending: boolean }> {
  const { data, error } = await supabase
    .from("cms_smtp_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return { settings: { ...DEFAULT_SMTP_SETTINGS, categories: createDefaultCategoryRouting() }, migrationPending: true };
  }

  if (data.category_routing == null) {
    return { settings: mapRow(data), migrationPending: true };
  }

  return { settings: mapRow(data), migrationPending: false };
}

/** Server-only: load raw provider secret for connection tests. Never send to the client. */
export async function loadSmtpProviderSecret(
  supabase: SupabaseClient<Database>,
  provider: SmtpProvider,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("cms_smtp_settings")
    .select("resend_api_key, postmark_server_token")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) return null;
  const secret =
    provider === "resend" ? data.resend_api_key : data.postmark_server_token;
  const trimmed = secret?.trim() ?? "";
  return trimmed || null;
}

/**
 * Optional server env credentials used when CMS SMTP is not yet configured
 * (or when a provider secret is blank). Lets login OTP work before CMS access.
 */
export function readSmtpEnvFallback(): {
  resendApiKey: string;
  resendFromEmail: string;
  resendFromName: string;
  resendReplyTo: string;
  postmarkServerToken: string;
  postmarkFromEmail: string;
  postmarkFromName: string;
  postmarkReplyTo: string;
  postmarkMessageStream: string;
} {
  return {
    resendApiKey: process.env.RESEND_API_KEY?.trim() ?? "",
    resendFromEmail: process.env.RESEND_FROM_EMAIL?.trim() ?? "",
    resendFromName: process.env.RESEND_FROM_NAME?.trim() || "NGK Tours",
    resendReplyTo: process.env.RESEND_REPLY_TO?.trim() ?? "",
    postmarkServerToken: process.env.POSTMARK_SERVER_TOKEN?.trim() ?? "",
    postmarkFromEmail: process.env.POSTMARK_FROM_EMAIL?.trim() ?? "",
    postmarkFromName: process.env.POSTMARK_FROM_NAME?.trim() || "NGK Tours",
    postmarkReplyTo: process.env.POSTMARK_REPLY_TO?.trim() ?? "",
    postmarkMessageStream: process.env.POSTMARK_MESSAGE_STREAM?.trim() || "outbound",
  };
}

/** Env-only SMTP config (no DB). Used when cms_smtp_settings is missing/unreadable. */
export function buildEnvRuntimeConfig(): SmtpRuntimeConfig | null {
  const env = readSmtpEnvFallback();
  const hasResend = Boolean(env.resendApiKey && env.resendFromEmail);
  const hasPostmark = Boolean(env.postmarkServerToken && env.postmarkFromEmail);
  if (!hasResend && !hasPostmark) return null;

  const preferred: SmtpProvider = hasResend ? "resend" : "postmark";
  const routing = createDefaultCategoryRouting();
  for (const key of EMAIL_CATEGORIES) {
    routing[key] = {
      ...routing[key],
      provider: preferred,
      fromEmail: preferred === "resend" ? env.resendFromEmail : env.postmarkFromEmail,
      fromName: preferred === "resend" ? env.resendFromName : env.postmarkFromName,
      replyTo: preferred === "resend" ? env.resendReplyTo : env.postmarkReplyTo,
    };
  }

  return {
    fallbackEnabled: true,
    categories: routing,
    providers: {
      resend: {
        enabled: hasResend,
        apiKey: env.resendApiKey,
        fromEmail: env.resendFromEmail,
        fromName: env.resendFromName,
        replyTo: env.resendReplyTo,
      },
      postmark: {
        enabled: hasPostmark,
        serverToken: env.postmarkServerToken,
        fromEmail: env.postmarkFromEmail,
        fromName: env.postmarkFromName,
        replyTo: env.postmarkReplyTo,
        messageStream: env.postmarkMessageStream,
      },
    },
  };
}

export async function loadSmtpRuntimeConfig(
  supabase: SupabaseClient<Database>,
): Promise<SmtpRuntimeConfig | null> {
  const env = readSmtpEnvFallback();
  const { data, error } = await supabase
    .from("cms_smtp_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return buildEnvRuntimeConfig();
  }

  const legacyFallback = isSmtpProvider(data.default_provider)
    ? data.default_provider
    : "resend";

  const resendApiKey = (data.resend_api_key?.trim() || env.resendApiKey).trim();
  const postmarkToken = (
    data.postmark_server_token?.trim() || env.postmarkServerToken
  ).trim();

  const config: SmtpRuntimeConfig = {
    fallbackEnabled: data.fallback_enabled ?? true,
    categories: parseCategoryRouting(data.category_routing, legacyFallback),
    providers: {
      resend: {
        enabled: data.resend_enabled || Boolean(resendApiKey && (data.resend_from_email?.trim() || env.resendFromEmail)),
        apiKey: resendApiKey,
        fromEmail: data.resend_from_email?.trim() || env.resendFromEmail,
        fromName: data.resend_from_name?.trim() || env.resendFromName,
        replyTo: data.resend_reply_to?.trim() || env.resendReplyTo,
      },
      postmark: {
        enabled:
          data.postmark_enabled ||
          Boolean(postmarkToken && (data.postmark_from_email?.trim() || env.postmarkFromEmail)),
        serverToken: postmarkToken,
        fromEmail: data.postmark_from_email?.trim() || env.postmarkFromEmail,
        fromName: data.postmark_from_name?.trim() || env.postmarkFromName,
        replyTo: data.postmark_reply_to?.trim() || env.postmarkReplyTo,
        messageStream: data.postmark_message_stream?.trim() || env.postmarkMessageStream,
      },
    },
  };

  const resendReady = Boolean(
    config.providers.resend.enabled &&
      config.providers.resend.apiKey &&
      config.providers.resend.fromEmail,
  );
  const postmarkReady = Boolean(
    config.providers.postmark.enabled &&
      config.providers.postmark.serverToken &&
      config.providers.postmark.fromEmail,
  );

  if (!resendReady && !postmarkReady) {
    return buildEnvRuntimeConfig();
  }

  // Auth OTP must use a provider that is actually ready. CMS defaults route
  // otp_security to Postmark; if only Resend env vars are set, retarget OTP.
  const otpProvider = config.categories.otp_security.provider;
  const otpProviderReady = otpProvider === "resend" ? resendReady : postmarkReady;
  if (!otpProviderReady) {
    const fallbackProvider: SmtpProvider = resendReady ? "resend" : "postmark";
    const from =
      fallbackProvider === "resend"
        ? {
            fromEmail: config.providers.resend.fromEmail,
            fromName: config.providers.resend.fromName,
            replyTo: config.providers.resend.replyTo,
          }
        : {
            fromEmail: config.providers.postmark.fromEmail,
            fromName: config.providers.postmark.fromName,
            replyTo: config.providers.postmark.replyTo,
          };
    config.categories.otp_security = {
      provider: fallbackProvider,
      fromEmail: from.fromEmail,
      fromName: from.fromName,
      replyTo: from.replyTo,
    };
  }

  return config;
}

export function categoryRoutingToJson(routing: EmailCategoryRouting): Json {
  const out: Record<string, Json> = {};
  for (const key of EMAIL_CATEGORIES) {
    const route = routing[key];
    out[key] = {
      provider: route.provider,
      fromEmail: route.fromEmail,
      fromName: route.fromName,
      replyTo: route.replyTo,
    };
  }
  return out;
}

export async function testResendConnection(
  apiKey: string,
): Promise<SmtpConnectionTestResult> {
  try {
    const response = await fetch("https://api.resend.com/domains", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (response.ok) {
      return { ok: true, message: smtpConnectionSuccessMessage("resend") };
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: smtpConnectionAuthRejectedMessage("resend") };
    }

    return {
      ok: false,
      message: smtpConnectionHttpStatusMessage("resend", response.status),
    };
  } catch (error) {
    return {
      ok: false,
      message: smtpConnectionClassifiedFailureMessage(
        "resend",
        classifySmtpTransportError(error),
      ),
    };
  }
}

export async function testPostmarkConnection(
  serverToken: string,
): Promise<SmtpConnectionTestResult> {
  try {
    const response = await fetch("https://api.postmarkapp.com/server", {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Postmark-Server-Token": serverToken,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (response.ok) {
      return { ok: true, message: smtpConnectionSuccessMessage("postmark") };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        message: smtpConnectionAuthRejectedMessage("postmark"),
      };
    }

    return {
      ok: false,
      message: smtpConnectionHttpStatusMessage("postmark", response.status),
    };
  } catch (error) {
    return {
      ok: false,
      message: smtpConnectionClassifiedFailureMessage(
        "postmark",
        classifySmtpTransportError(error),
      ),
    };
  }
}

export async function testSmtpProviderConnection(
  provider: SmtpProvider,
  secret: string,
): Promise<SmtpConnectionTestResult> {
  if (provider === "resend") {
    return testResendConnection(secret);
  }
  return testPostmarkConnection(secret);
}

export type SmtpProviderTestEmailInput = {
  provider: SmtpProvider;
  secret: string;
  to: string;
  fromEmail: string;
  fromName: string;
  replyTo?: string;
  messageStream?: string;
};

export type SmtpProviderTestEmailResult = SmtpConnectionTestResult & {
  messageId: string | null;
};

/**
 * Sends a one-off CMS connection test message through a specific provider
 * (bypasses category routing / fallback).
 */
export async function sendSmtpProviderTestEmail(
  input: SmtpProviderTestEmailInput,
): Promise<SmtpProviderTestEmailResult> {
  const { sendViaPostmark, sendViaResend } = await import("@/lib/email/providers");
  const { sanitizeHtmlForTransport } = await import(
    "@/lib/email/sanitize-html-for-transport"
  );
  const providerLabel = input.provider === "resend" ? "Resend" : "Postmark";
  const subject = `NGK Tours · ${providerLabel} connection test`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${subject}</title></head>
<body style="margin:0;padding:24px;font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#2563eb;">CMS SMTP test</p>
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;">${providerLabel} is connected</h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#475569;">
          This message was sent from the NGK Tours CMS SMTP settings page to confirm outbound delivery through ${providerLabel}.
        </p>
        <p style="margin:0;font-size:12px;color:#94a3b8;">Sent at ${new Date().toISOString()}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  let transportHtml: string;
  try {
    transportHtml = sanitizeHtmlForTransport(html);
  } catch {
    return {
      ok: false,
      message: SMTP_SANITIZER_FAILURE_MESSAGE,
      messageId: null,
    };
  }

  const payload = {
    to: input.to,
    subject,
    html: transportHtml,
    text: `${providerLabel} connection test from NGK Tours CMS. Sent at ${new Date().toISOString()}.`,
    fromEmail: input.fromEmail,
    fromName: input.fromName,
    replyTo: input.replyTo || undefined,
    messageStream: input.messageStream,
    tags: ["cms_smtp_test", input.provider],
  };

  const result =
    input.provider === "resend"
      ? await sendViaResend(input.secret, payload)
      : await sendViaPostmark(input.secret, payload);

  if (!result.ok) {
    return {
      ok: false,
      message: toSafeSmtpSendTestMessage(
        input.provider,
        false,
        result.error,
      ),
      messageId: null,
    };
  }

  const successMessage = `Test email sent via ${providerLabel}${result.messageId ? ` (${result.messageId})` : ""}.`;
  return {
    ok: true,
    message: toSafeSmtpSendTestMessage(input.provider, true, successMessage),
    messageId: result.messageId,
  };
}

export type { EmailCategory };
