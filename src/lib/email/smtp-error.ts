import "server-only";

import type { SmtpProvider } from "@/types/smtp";

export const SMTP_ERROR_CLASSIFICATIONS = [
  "timeout",
  "network",
  "dns",
  "authentication",
  "provider_rejected",
  "unknown",
] as const;

export type SmtpErrorClassification =
  (typeof SMTP_ERROR_CLASSIFICATIONS)[number];

const TIMEOUT_NAMES = new Set(["TimeoutError", "AbortError"]);
const TIMEOUT_CODES = new Set([
  "ETIMEDOUT",
  "ABORT_ERR",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);
const DNS_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "ENODATA", "EAI_FAIL"]);
const NETWORK_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT",
]);

function providerLabel(provider: SmtpProvider): "Resend" | "Postmark" {
  return provider === "resend" ? "Resend" : "Postmark";
}

function readStringField(value: unknown, key: string): string {
  if (!value || typeof value !== "object" || !(key in value)) return "";
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" ? field : "";
}

function collectErrorNodes(error: unknown): unknown[] {
  const nodes: unknown[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    nodes.push(current);
    current =
      "cause" in current ? (current as { cause: unknown }).cause : undefined;
  }

  return nodes;
}

/**
 * Classify transport failures from error name/code only.
 * Never returns Error.message, cause text, stacks, or provider payloads.
 */
export function classifySmtpTransportError(
  error: unknown,
): SmtpErrorClassification {
  const nodes = collectErrorNodes(error);
  if (nodes.length === 0) return "unknown";

  for (const node of nodes) {
    const name = readStringField(node, "name");
    const code = readStringField(node, "code");
    if (TIMEOUT_NAMES.has(name) || TIMEOUT_CODES.has(code)) {
      return "timeout";
    }
  }

  for (const node of nodes) {
    if (DNS_CODES.has(readStringField(node, "code"))) {
      return "dns";
    }
  }

  for (const node of nodes) {
    const name = readStringField(node, "name");
    const code = readStringField(node, "code");
    if (name === "TypeError" || NETWORK_CODES.has(code)) {
      return "network";
    }
  }

  return "unknown";
}

export function smtpConnectionSuccessMessage(provider: SmtpProvider): string {
  return provider === "resend"
    ? "Resend API key accepted."
    : "Postmark server token accepted.";
}

export function smtpConnectionAuthRejectedMessage(
  provider: SmtpProvider,
): string {
  return provider === "resend"
    ? "Resend rejected the API key."
    : "Postmark rejected the server token.";
}

export function smtpConnectionHttpStatusMessage(
  provider: SmtpProvider,
  status: number,
): string {
  return `${providerLabel(provider)} responded with HTTP ${status}.`;
}

export function smtpConnectionClassifiedFailureMessage(
  provider: SmtpProvider,
  classification: SmtpErrorClassification,
): string {
  if (classification === "authentication") {
    return smtpConnectionAuthRejectedMessage(provider);
  }
  if (classification === "provider_rejected") {
    return `${providerLabel(provider)} connection failed (provider_rejected).`;
  }
  return `${providerLabel(provider)} connection failed (${classification}).`;
}

export function classifySmtpHttpStatus(
  status: number,
): Extract<SmtpErrorClassification, "authentication" | "provider_rejected"> {
  if (status === 401 || status === 403) return "authentication";
  return "provider_rejected";
}

export function smtpSendHttpFailureMessage(
  provider: SmtpProvider,
  status: number,
): string {
  const classification = classifySmtpHttpStatus(status);
  if (classification === "authentication") {
    return `${providerLabel(provider)} send failed (authentication).`;
  }
  return `${providerLabel(provider)} send failed (HTTP ${status}).`;
}

export function smtpSendClassifiedFailureMessage(
  provider: SmtpProvider,
  classification: SmtpErrorClassification,
): string {
  return `${providerLabel(provider)} send failed (${classification}).`;
}

const SAFE_SEND_MESSAGE_PATTERNS: RegExp[] = [
  /^Test email sent via Resend(?: \([A-Za-z0-9._:-]{1,120}\))?\.$/,
  /^Test email sent via Postmark(?: \([A-Za-z0-9._:-]{1,120}\))?\.$/,
  /^Email HTML sanitization failed\.$/,
  /^Resend send failed \(authentication\)\.$/,
  /^Postmark send failed \(authentication\)\.$/,
  /^Resend send failed \(HTTP \d{3}\)\.$/,
  /^Postmark send failed \(HTTP \d{3}\)\.$/,
  /^Resend send failed \((timeout|network|dns|authentication|provider_rejected|unknown)\)\.$/,
  /^Postmark send failed \((timeout|network|dns|authentication|provider_rejected|unknown)\)\.$/,
  /^Resend connection failed \((timeout|network|dns|authentication|provider_rejected|unknown)\)\.$/,
  /^Postmark connection failed \((timeout|network|dns|authentication|provider_rejected|unknown)\)\.$/,
];

export function isSafeSmtpSendTestMessage(message: string): boolean {
  return SAFE_SEND_MESSAGE_PATTERNS.some((pattern) => pattern.test(message));
}

export function toSafeSmtpSendTestMessage(
  provider: SmtpProvider,
  ok: boolean,
  message: string | null | undefined,
): string {
  const candidate = typeof message === "string" ? message.trim() : "";
  if (candidate && isSafeSmtpSendTestMessage(candidate)) {
    return candidate;
  }
  if (ok) {
    return `Test email sent via ${providerLabel(provider)}.`;
  }
  return smtpSendClassifiedFailureMessage(provider, "unknown");
}

const SAFE_CONNECTION_MESSAGE_PATTERNS: RegExp[] = [
  /^Resend API key accepted\.$/,
  /^Postmark server token accepted\.$/,
  /^Resend rejected the API key\.$/,
  /^Postmark rejected the server token\.$/,
  /^Resend responded with HTTP \d{3}\.$/,
  /^Postmark responded with HTTP \d{3}\.$/,
  /^Resend connection failed \((timeout|network|dns|authentication|provider_rejected|unknown)\)\.$/,
  /^Postmark connection failed \((timeout|network|dns|authentication|provider_rejected|unknown)\)\.$/,
];

export function isSafeSmtpConnectionTestMessage(message: string): boolean {
  return SAFE_CONNECTION_MESSAGE_PATTERNS.some((pattern) =>
    pattern.test(message),
  );
}

/**
 * Fail closed: unknown or historical raw messages never leave this helper.
 */
export function toSafeSmtpConnectionTestMessage(
  provider: SmtpProvider,
  ok: boolean,
  message: string | null | undefined,
): string {
  const candidate = typeof message === "string" ? message.trim() : "";
  if (candidate && isSafeSmtpConnectionTestMessage(candidate)) {
    return candidate;
  }
  if (ok) {
    return smtpConnectionSuccessMessage(provider);
  }
  return smtpConnectionClassifiedFailureMessage(provider, "unknown");
}

export function toSafeSmtpLastTestMessage(
  provider: SmtpProvider,
  ok: boolean | null,
  message: string | null,
): string | null {
  if (!message) return null;
  return toSafeSmtpConnectionTestMessage(provider, ok === true, message);
}

export function buildSmtpConnectionTestRpcArgs(
  provider: SmtpProvider,
  result: { ok: boolean; message: string },
): {
  p_provider: SmtpProvider;
  p_ok: boolean;
  p_message: string;
} {
  return {
    p_provider: provider,
    p_ok: result.ok,
    p_message: toSafeSmtpConnectionTestMessage(
      provider,
      result.ok,
      result.message,
    ),
  };
}

export const SMTP_SANITIZER_FAILURE_MESSAGE =
  "Email HTML sanitization failed.";
