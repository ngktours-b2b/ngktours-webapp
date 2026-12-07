import { validateEmailLinkUrl } from "@/lib/email/email-url-policy";
import { escapeHtml, sanitizeEmailText } from "@/lib/email/html-text";

/**
 * OTP email shaped for Gmail/Apple heuristics:
 * - subject names the action (no second credential in the subject)
 * - exactly one contiguous 6-digit code near the top in text + HTML
 * - code is live text (not an image), no letter-spacing that splits digits
 * - optional fallback copy link does NOT include the raw digits
 *
 * Gmail's native "Copy code" chip is not a published API and is often absent
 * for shared senders (e.g. onboarding@resend.dev) or new/low-volume domains.
 *
 * Guest name and verify URL are escaped / validated via the shared email renderer rules.
 */
export function buildLoginOtpEmailContent(input: {
  guestName: string;
  otpCode: string;
  expiresMinutes: number;
  verifyUrl: string;
}): { subject: string; html: string; text: string } {
  const guestText = sanitizeEmailText(input.guestName || "there");
  const guestHtml = escapeHtml(guestText);
  const code = input.otpCode.replace(/\D/g, "").slice(0, 6);
  const codeHtml = escapeHtml(code);
  const minutes = String(input.expiresMinutes);
  const minutesHtml = escapeHtml(minutes);

  const validatedUrl = validateEmailLinkUrl(input.verifyUrl);
  const verifyUrlText = validatedUrl ? sanitizeEmailText(validatedUrl) : "";
  const verifyUrlHtml = validatedUrl ? escapeHtml(validatedUrl) : "";

  const subject = "Your NGK Tours sign-in code";

  // Plain text is inspected heavily by Gmail — keep it extremely simple.
  // Put the code alone on its own line immediately after the cue phrase.
  const text = `NGK Tours

Hi ${guestText},

Your NGK Tours verification code is:

${code}

This code expires in ${minutes} minutes and can be used once.
If you did not request it, you can safely ignore this email.
${
  verifyUrlText
    ? `
Having trouble copying? ${verifyUrlText}
`
    : ""
}`;

  const copyLinkHtml = verifyUrlHtml
    ? `<p style="margin:0;font-size:13px;color:#6b7280;">
      Having trouble copying?
      <a href="${verifyUrlHtml}" style="color:#2563eb;font-weight:700;text-decoration:underline;">Open copy page</a>
    </p>`
    : "";

  // Minimal HTML — one code as plain text digits (no letter-spacing).
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Your NGK Tours sign-in code</title>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f1f1f;max-width:560px;padding:24px;">
    <p style="margin:0 0 16px;">Hi ${guestHtml},</p>
    <p style="margin:0 0 8px;">Your NGK Tours verification code is:</p>
    <p style="margin:12px 0 20px;font-size:28px;font-weight:700;font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;">${codeHtml}</p>
    <p style="margin:0 0 20px;color:#4b5563;font-size:14px;">This code expires in ${minutesHtml} minutes and can be used once. If you did not request it, you can safely ignore this email.</p>
    ${copyLinkHtml}
  </div>
</body>
</html>`;

  return { subject, html, text };
}
