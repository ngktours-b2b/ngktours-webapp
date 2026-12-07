import "server-only";

import { sanitizeRenderedEmailHtml } from "@/lib/email/render-template";

/**
 * Fail-closed sanitization of final HTML immediately before provider transport.
 * Call exactly once on completed HTML — do not re-interpolate afterward.
 */
export function sanitizeHtmlForTransport(html: string): string {
  let cleaned: string;
  try {
    cleaned = sanitizeRenderedEmailHtml(html);
  } catch {
    throw new Error("Email HTML sanitization failed.");
  }
  if (!cleaned.trim()) {
    throw new Error("Email HTML sanitization produced empty output.");
  }
  return cleaned;
}
