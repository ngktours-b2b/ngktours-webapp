import "server-only";

import {
  classifySmtpTransportError,
  smtpSendClassifiedFailureMessage,
  smtpSendHttpFailureMessage,
} from "@/lib/email/smtp-error";
import type { SmtpProvider } from "@/types/smtp";

export type OutboundEmailPayload = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  fromEmail: string;
  fromName: string;
  replyTo?: string;
  /** Postmark message stream */
  messageStream?: string;
  tags?: string[];
};

export type ProviderSendResult = {
  ok: boolean;
  provider: SmtpProvider;
  messageId: string | null;
  error: string | null;
};

function formatFrom(fromEmail: string, fromName: string): string {
  if (fromName.trim()) {
    return `${fromName.trim()} <${fromEmail}>`;
  }
  return fromEmail;
}

function toList(to: string | string[]): string[] {
  return (Array.isArray(to) ? to : [to])
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function sendViaResend(
  apiKey: string,
  payload: OutboundEmailPayload,
): Promise<ProviderSendResult> {
  try {
    const body: Record<string, unknown> = {
      from: formatFrom(payload.fromEmail, payload.fromName),
      to: toList(payload.to),
      subject: payload.subject,
      html: payload.html,
    };
    if (payload.text) body.text = payload.text;
    if (payload.replyTo) body.reply_to = payload.replyTo;
    if (payload.tags?.length) {
      body.tags = payload.tags.map((name) => ({ name }));
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    const json = (await response.json().catch(() => null)) as {
      id?: string;
    } | null;

    if (!response.ok) {
      return {
        ok: false,
        provider: "resend",
        messageId: null,
        error: smtpSendHttpFailureMessage("resend", response.status),
      };
    }

    return {
      ok: true,
      provider: "resend",
      messageId: json?.id ?? null,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      provider: "resend",
      messageId: null,
      error: smtpSendClassifiedFailureMessage(
        "resend",
        classifySmtpTransportError(error),
      ),
    };
  }
}

export async function sendViaPostmark(
  serverToken: string,
  payload: OutboundEmailPayload,
): Promise<ProviderSendResult> {
  try {
    const recipients = toList(payload.to);
    const body: Record<string, unknown> = {
      From: formatFrom(payload.fromEmail, payload.fromName),
      To: recipients.join(","),
      Subject: payload.subject,
      HtmlBody: payload.html,
      MessageStream: payload.messageStream || "outbound",
    };
    if (payload.text) body.TextBody = payload.text;
    if (payload.replyTo) body.ReplyTo = payload.replyTo;
    if (payload.tags?.[0]) body.Tag = payload.tags[0];

    const response = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": serverToken,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    const json = (await response.json().catch(() => null)) as {
      MessageID?: string;
    } | null;

    if (!response.ok) {
      return {
        ok: false,
        provider: "postmark",
        messageId: null,
        error: smtpSendHttpFailureMessage("postmark", response.status),
      };
    }

    return {
      ok: true,
      provider: "postmark",
      messageId: json?.MessageID ?? null,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      provider: "postmark",
      messageId: null,
      error: smtpSendClassifiedFailureMessage(
        "postmark",
        classifySmtpTransportError(error),
      ),
    };
  }
}
