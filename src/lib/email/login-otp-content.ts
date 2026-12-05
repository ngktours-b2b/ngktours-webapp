import "server-only";

/**
 * Shared Login OTP email content (CMS catalog defaults + direct Resend/Postmark send).
 * Email clients block JS, so the "Copy code" control is a large selectable button-styled
 * block — tap/hold or select, then copy.
 */
export function buildLoginOtpEmailContent(input: {
  guestName: string;
  otpCode: string;
  expiresMinutes: number;
}): { subject: string; html: string; text: string } {
  const guest = input.guestName || "there";
  const code = input.otpCode;
  const minutes = input.expiresMinutes;

  const subject = `Your NGK Tours verification code: ${code}`;

  const text = `Hi ${guest},

Your NGK Tours verification code is ${code}.

Copy this code and paste it on the sign-in screen.
It expires in ${minutes} minutes.

If you did not request it, ignore this email.`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Verification code</title>
</head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:#0b3a6e;padding:20px 28px;">
              <p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p>
              <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">Verification code</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi ${guest},</p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">Use this one-time code to finish signing in to the CMS:</p>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 12px;">
                <tr>
                  <td align="center" style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:14px;padding:18px 28px;">
                    <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#1d4ed8;">Your code</p>
                    <p style="margin:0;font-size:36px;line-height:1.2;letter-spacing:0.28em;font-weight:700;color:#0b3a6e;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;-webkit-user-select:all;user-select:all;">${code}</p>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 20px;">
                <tr>
                  <td align="center" style="background:#2563eb;border-radius:10px;">
                    <!-- Email clients block JS; this button-styled block is fully selectable for one-tap copy. -->
                    <a href="#copy-otp-code" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;letter-spacing:0.02em;-webkit-user-select:all;user-select:all;">
                      Copy code · ${code}
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#475569;text-align:center;">
                Tap <strong>Copy code</strong> (or select the digits above), then paste on the sign-in screen.
              </p>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#64748b;">
                This code expires in ${minutes} minutes. If you did not request it, you can ignore this email.
              </p>
              <p style="margin:28px 0 0;font-size:12px;line-height:1.6;color:#64748b;">
                Need help? Reply to this email or contact support@ngktours.com.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}
