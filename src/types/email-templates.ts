import type { EmailCategory } from "@/types/smtp";

export type EmailTemplateVariableKind = "text" | "url";

export type EmailTemplateVariable = {
  key: string;
  label: string;
  sample: string;
  /** Default `text`. URL keys are validated against approved origins when rendered. */
  kind?: EmailTemplateVariableKind;
};

export type EmailTemplateDefinition = {
  category: EmailCategory;
  templateKey: string;
  name: string;
  description: string;
  variables: EmailTemplateVariable[];
  defaultSubject: string;
  defaultHtml: string;
  defaultText: string;
};

export type EmailTemplateRecord = {
  id: string | null;
  category: EmailCategory;
  templateKey: string;
  name: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  isActive: boolean;
  updatedAt: string | null;
  /** True when DB row is missing and defaults are shown. */
  isDefault: boolean;
};

function wrapEmailHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#f4f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7fb;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:#0b3a6e;padding:20px 28px;">
              <p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;">NGK Tours</p>
              <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#ffffff;">${title}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${bodyHtml}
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
}

export const EMAIL_TEMPLATE_CATALOG: EmailTemplateDefinition[] = [
  {
    category: "otp_security",
    templateKey: "login_otp",
    name: "Login OTP",
    description: "One-time code for sign-in verification.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "otp_code", label: "OTP code", sample: "482193" },
      { key: "expires_minutes", label: "Expiry minutes", sample: "10" },
      {
        key: "verify_url",
        label: "Copy page URL",
        sample: "https://ngktours.com/verify-code?t=example",
        kind: "url",
      },
    ],
    defaultSubject: "Your NGK Tours sign-in code",
    defaultHtml: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Your NGK Tours sign-in code</title>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f1f1f;max-width:560px;padding:24px;">
    <p style="margin:0 0 16px;">Hi {{guest_name}},</p>
    <p style="margin:0 0 8px;">Your NGK Tours verification code is:</p>
    <p style="margin:12px 0 20px;font-size:28px;font-weight:700;font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;">{{otp_code}}</p>
    <p style="margin:0 0 20px;color:#4b5563;font-size:14px;">This code expires in {{expires_minutes}} minutes and can be used once. If you did not request it, you can safely ignore this email.</p>
    <p style="margin:0;font-size:13px;color:#6b7280;">Having trouble copying? <a href="{{verify_url}}" style="color:#2563eb;font-weight:700;text-decoration:underline;">Open copy page</a></p>
  </div>
</body>
</html>`,
    defaultText:
      "NGK Tours\n\nHi {{guest_name}},\n\nYour NGK Tours verification code is:\n\n{{otp_code}}\n\nThis code expires in {{expires_minutes}} minutes and can be used once.\nIf you did not request it, you can safely ignore this email.\n\nHaving trouble copying? {{verify_url}}\n",
  },
  {
    category: "otp_security",
    templateKey: "password_reset",
    name: "Password Reset",
    description: "Secure link / code to reset a staff or customer password.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      {
        key: "reset_url",
        label: "Reset URL",
        sample: "https://ngktours.com/reset?token=abc",
        kind: "url",
      },
      { key: "expires_minutes", label: "Expiry minutes", sample: "30" },
    ],
    defaultSubject: "Reset your NGK Tours password",
    defaultHtml: wrapEmailHtml(
      "Password reset",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">We received a request to reset your password. Click the button below to continue:</p>
       <p style="margin:0 0 16px;"><a href="{{reset_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Reset password</a></p>
       <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">This link expires in {{expires_minutes}} minutes.</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nReset your password: {{reset_url}}\nThis link expires in {{expires_minutes}} minutes.",
  },
  {
    category: "otp_security",
    templateKey: "b2b_agent_registration_otp",
    name: "B2B Agent — Registration OTP",
    description: "Email OTP sent during storefront B2B agent registration.",
    variables: [
      { key: "agent_name", label: "Agent name", sample: "Sara Agency" },
      { key: "otp_code", label: "OTP code", sample: "482193" },
      { key: "expires_minutes", label: "Expiry minutes", sample: "10" },
    ],
    defaultSubject: "Your NGK Tours B2B registration code",
    defaultHtml: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Your NGK Tours B2B registration code</title>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f1f1f;max-width:560px;padding:24px;">
    <p style="margin:0 0 16px;">Hi {{agent_name}},</p>
    <p style="margin:0 0 8px;">Your NGK Tours B2B registration code is:</p>
    <p style="margin:12px 0 20px;font-size:28px;font-weight:700;font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;">{{otp_code}}</p>
    <p style="margin:0;color:#4b5563;font-size:14px;">This code expires in {{expires_minutes}} minutes and can be used once. If you did not request it, you can safely ignore this email.</p>
  </div>
</body>
</html>`,
    defaultText:
      "Hi {{agent_name}},\n\nYour NGK Tours B2B registration code is:\n\n{{otp_code}}\n\nThis code expires in {{expires_minutes}} minutes and can be used once.\n",
  },
  {
    category: "otp_security",
    templateKey: "b2b_agent_registration_existing",
    name: "B2B Agent — Registration Attempt (Existing Account)",
    description:
      "Notice sent when someone starts B2B registration with an email that already has an NGK account. No OTP is included (anti-enumeration).",
    variables: [
      { key: "agent_name", label: "Name from form", sample: "Sara Agency" },
      {
        key: "login_url",
        label: "Login URL",
        sample: "https://ngktours.com/login",
        kind: "url",
      },
      { key: "support_email", label: "Support email", sample: "info@ngktours.com" },
    ],
    defaultSubject: "NGK Tours registration request for your email",
    defaultHtml: wrapEmailHtml(
      "Registration request",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Someone started a B2B agent registration using this email address. An NGK Tours account is already associated with it, so no new registration code was issued.</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">If this was you, <a href="{{login_url}}" style="color:#0b3a6e;font-weight:600;">sign in</a> instead. If your application is still waiting for approval, an NGK admin will email you when it is activated.</p>
       <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">If you did not request this, you can ignore this message. Questions? Contact {{support_email}}.</p>`,
    ),
    defaultText:
      "Hi {{agent_name}},\n\nSomeone started a B2B agent registration using this email. An NGK Tours account is already associated with it, so no new registration code was issued.\n\nIf this was you, sign in: {{login_url}}\nIf your application is still waiting for approval, an NGK admin will email you when it is activated.\n\nIf you did not request this, ignore this message.\nSupport: {{support_email}}",
  },
  {
    category: "otp_security",
    templateKey: "b2b_agent_registration_received",
    name: "B2B Agent — Registration Received",
    description: "Confirmation to the agent after OTP verification; pending admin review.",
    variables: [
      { key: "agent_name", label: "Agent name", sample: "Sara Agency" },
      { key: "company_name", label: "Company name", sample: "Desert Trails LLC" },
      { key: "support_email", label: "Support email", sample: "info@ngktours.com" },
    ],
    defaultSubject: "NGK Tours received your B2B agent registration",
    defaultHtml: wrapEmailHtml(
      "Registration received",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Thanks for registering <strong>{{company_name}}</strong> as a B2B agent with NGK Tours. Your email is verified and your application is now waiting for NGK admin review.</p>
       <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">We will email you when your account is approved. Questions? Contact {{support_email}}.</p>`,
    ),
    defaultText:
      "Hi {{agent_name}},\n\nThanks for registering {{company_name}}. Your email is verified and your application is waiting for NGK admin review.\nSupport: {{support_email}}",
  },
  {
    category: "otp_security",
    templateKey: "b2b_agent_approved",
    name: "B2B Agent — Account Approved",
    description: "Sent to the agent when an admin activates their B2B account.",
    variables: [
      { key: "agent_name", label: "Agent name", sample: "Sara Agency" },
      { key: "agent_email", label: "Agent email", sample: "sara@agency.example" },
      {
        key: "login_url",
        label: "Login URL",
        sample: "https://ngktours.com/login",
        kind: "url",
      },
      { key: "approver_name", label: "Approver name", sample: "NGK Admin" },
      { key: "support_email", label: "Support email", sample: "info@ngktours.com" },
    ],
    defaultSubject: "Your NGK Tours B2B agent account is approved",
    defaultHtml: wrapEmailHtml(
      "Account approved",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Good news — your B2B agent account (<strong>{{agent_email}}</strong>) has been approved by {{approver_name}}. You can now sign in to the agent portal.</p>
       <p style="margin:0 0 16px;"><a href="{{login_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Sign in</a></p>
       <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">Need help? Contact {{support_email}}.</p>`,
    ),
    defaultText:
      "Hi {{agent_name}},\n\nYour B2B agent account ({{agent_email}}) has been approved by {{approver_name}}.\nSign in: {{login_url}}\nSupport: {{support_email}}",
  },
  {
    category: "otp_security",
    templateKey: "b2b_agent_rejected",
    name: "B2B Agent — Access Declined / Suspended",
    description: "Sent to the agent when access is suspended or deactivated.",
    variables: [
      { key: "agent_name", label: "Agent name", sample: "Sara Agency" },
      { key: "agent_email", label: "Agent email", sample: "sara@agency.example" },
      { key: "status_label", label: "Status label", sample: "suspended" },
      { key: "support_email", label: "Support email", sample: "info@ngktours.com" },
    ],
    defaultSubject: "Update on your NGK Tours B2B agent account",
    defaultHtml: wrapEmailHtml(
      "Account status update",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{agent_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Your B2B agent account (<strong>{{agent_email}}</strong>) is now <strong>{{status_label}}</strong> and cannot sign in.</p>
       <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">If you believe this is a mistake, contact {{support_email}}.</p>`,
    ),
    defaultText:
      "Hi {{agent_name}},\n\nYour B2B agent account ({{agent_email}}) is now {{status_label}} and cannot sign in.\nContact: {{support_email}}",
  },
  {
    category: "internal_ops",
    templateKey: "b2b_agent_registration_alert",
    name: "B2B Agent — New Registration Alert",
    description: "Internal alert to NGK admin when a B2B agent self-registers.",
    variables: [
      { key: "agent_name", label: "Agent name", sample: "Sara Agency" },
      { key: "agent_email", label: "Agent email", sample: "sara@agency.example" },
      { key: "company_name", label: "Company name", sample: "Desert Trails LLC" },
      { key: "phone_display", label: "Phone", sample: "+971 501234567" },
      { key: "registered_at", label: "Registered at", sample: "6 Apr 2026, 15:30 GST" },
      {
        key: "users_url",
        label: "CMS users URL",
        sample: "https://ngktours.com/cmsadmin/dashboard/users",
        kind: "url",
      },
    ],
    defaultSubject: "[Ops] New B2B agent registration · {{agent_email}}",
    defaultHtml: wrapEmailHtml(
      "New B2B agent registration",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">A new B2B agent has registered and is waiting for activation.</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.8;"><strong>Name:</strong> {{agent_name}}<br/><strong>Company:</strong> {{company_name}}<br/><strong>Email:</strong> {{agent_email}}<br/><strong>Phone:</strong> {{phone_display}}<br/><strong>Registered:</strong> {{registered_at}}<br/><strong>Status:</strong> invited (pending approval)</p>
       <p style="margin:0;"><a href="{{users_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Review in CMS Users</a></p>`,
    ),
    defaultText:
      "New B2B agent registration\n\nName: {{agent_name}}\nCompany: {{company_name}}\nEmail: {{agent_email}}\nPhone: {{phone_display}}\nRegistered: {{registered_at}}\nStatus: invited\n\nReview: {{users_url}}",
  },
  {
    category: "internal_ops",
    templateKey: "b2b_agent_approved_admin",
    name: "B2B Agent — Approval Confirmation (Admin)",
    description: "Confirmation to NGK admin after activating a B2B agent.",
    variables: [
      { key: "agent_name", label: "Agent name", sample: "Sara Agency" },
      { key: "agent_email", label: "Agent email", sample: "sara@agency.example" },
      { key: "approver_name", label: "Approver name", sample: "NGK Admin" },
      { key: "approver_email", label: "Approver email", sample: "admin@ngktours.com" },
      { key: "approved_at", label: "Approved at", sample: "6 Apr 2026, 16:05 GST" },
      {
        key: "users_url",
        label: "CMS users URL",
        sample: "https://ngktours.com/cmsadmin/dashboard/users",
        kind: "url",
      },
    ],
    defaultSubject: "[Ops] B2B agent approved · {{agent_email}}",
    defaultHtml: wrapEmailHtml(
      "B2B agent approved",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">The following B2B agent account is now active.</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.8;"><strong>Agent:</strong> {{agent_name}} ({{agent_email}})<br/><strong>Approved by:</strong> {{approver_name}} ({{approver_email}})<br/><strong>When:</strong> {{approved_at}}</p>
       <p style="margin:0;"><a href="{{users_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Open CMS Users</a></p>`,
    ),
    defaultText:
      "B2B agent approved\n\nAgent: {{agent_name}} ({{agent_email}})\nApproved by: {{approver_name}} ({{approver_email}})\nWhen: {{approved_at}}\n\n{{users_url}}",
  },
  {
    category: "booking_payment",
    templateKey: "booking_confirmation",
    name: "Booking Confirmation",
    description: "Sent after a booking is confirmed.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "booking_code", label: "Booking code", sample: "NGK-240918" },
      { key: "product_name", label: "Product name", sample: "Dubai Desert Safari" },
      { key: "travel_date", label: "Travel date", sample: "18 Sep 2026" },
      { key: "total_amount", label: "Total amount", sample: "AED 450.00" },
    ],
    defaultSubject: "Booking confirmed · {{booking_code}}",
    defaultHtml: wrapEmailHtml(
      "Booking confirmed",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Your booking is confirmed. Here are the details:</p>
       <ul style="margin:0 0 16px;padding-left:18px;font-size:15px;line-height:1.8;">
         <li><strong>Booking:</strong> {{booking_code}}</li>
         <li><strong>Experience:</strong> {{product_name}}</li>
         <li><strong>Date:</strong> {{travel_date}}</li>
         <li><strong>Total:</strong> {{total_amount}}</li>
       </ul>
       <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">Your voucher will be attached or available in your booking account.</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nBooking {{booking_code}} is confirmed.\n{{product_name}} on {{travel_date}}\nTotal: {{total_amount}}",
  },
  {
    category: "booking_payment",
    templateKey: "invoice_receipt",
    name: "Invoice / Receipt",
    description: "Payment receipt and invoice summary.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "invoice_code", label: "Invoice code", sample: "INV-88921" },
      { key: "booking_code", label: "Booking code", sample: "NGK-240918" },
      { key: "total_amount", label: "Total amount", sample: "AED 450.00" },
      { key: "payment_method", label: "Payment method", sample: "Card ···· 4242" },
    ],
    defaultSubject: "Invoice {{invoice_code}} for booking {{booking_code}}",
    defaultHtml: wrapEmailHtml(
      "Your invoice",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Thanks for your payment. Invoice <strong>{{invoice_code}}</strong> for booking <strong>{{booking_code}}</strong> is ready.</p>
       <p style="margin:0 0 8px;font-size:15px;"><strong>Amount:</strong> {{total_amount}}</p>
       <p style="margin:0;font-size:15px;"><strong>Paid via:</strong> {{payment_method}}</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nInvoice {{invoice_code}} for booking {{booking_code}}.\nAmount: {{total_amount}}\nPaid via: {{payment_method}}",
  },
  {
    category: "booking_payment",
    templateKey: "refund_notice",
    name: "Refund Notice",
    description: "Confirms a refund has been processed.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "booking_code", label: "Booking code", sample: "NGK-240918" },
      { key: "refund_amount", label: "Refund amount", sample: "AED 450.00" },
    ],
    defaultSubject: "Refund processed for {{booking_code}}",
    defaultHtml: wrapEmailHtml(
      "Refund processed",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0;font-size:15px;line-height:1.6;">We have processed a refund of <strong>{{refund_amount}}</strong> for booking <strong>{{booking_code}}</strong>. Depending on your bank, it may take a few business days to appear.</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nRefund of {{refund_amount}} for booking {{booking_code}} has been processed.",
  },
  {
    category: "visa_documents",
    templateKey: "document_received",
    name: "Document Received",
    description: "Confirms uploaded travel documents were received.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "document_type", label: "Document type", sample: "Passport" },
      { key: "case_code", label: "Case code", sample: "VISA-4412" },
    ],
    defaultSubject: "We received your {{document_type}} for {{case_code}}",
    defaultHtml: wrapEmailHtml(
      "Document received",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0;font-size:15px;line-height:1.6;">We received your <strong>{{document_type}}</strong> for case <strong>{{case_code}}</strong> and our team will review it shortly.</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nWe received your {{document_type}} for case {{case_code}}.",
  },
  {
    category: "visa_documents",
    templateKey: "document_issue",
    name: "Missing / Blurry Document",
    description: "Asks the guest to re-upload a clearer document.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "document_type", label: "Document type", sample: "Passport" },
      { key: "issue_reason", label: "Issue reason", sample: "Image is blurry" },
      {
        key: "upload_url",
        label: "Upload URL",
        sample: "https://ngktours.com/visa/upload",
        kind: "url",
      },
    ],
    defaultSubject: "Action needed: {{document_type}} for your visa application",
    defaultHtml: wrapEmailHtml(
      "Document needs attention",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">We could not process your <strong>{{document_type}}</strong>: {{issue_reason}}.</p>
       <p style="margin:0;"><a href="{{upload_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Re-upload document</a></p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nPlease re-upload your {{document_type}}. Reason: {{issue_reason}}\n{{upload_url}}",
  },
  {
    category: "visa_documents",
    templateKey: "evisa_approved",
    name: "e-Visa Approved",
    description: "Notifies the guest that their e-Visa is ready.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "destination", label: "Destination", sample: "United Arab Emirates" },
      { key: "visa_number", label: "Visa number", sample: "EV-998812" },
    ],
    defaultSubject: "Your e-Visa for {{destination}} is approved",
    defaultHtml: wrapEmailHtml(
      "e-Visa approved",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0;font-size:15px;line-height:1.6;">Great news — your e-Visa for <strong>{{destination}}</strong> ({{visa_number}}) is approved. Please keep a copy with your travel documents.</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nYour e-Visa for {{destination}} ({{visa_number}}) is approved.",
  },
  {
    category: "trip_concierge",
    templateKey: "pickup_reminder",
    name: "Pickup Reminder",
    description: "24–48h reminder with pickup details.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "product_name", label: "Product name", sample: "Dubai Desert Safari" },
      { key: "pickup_time", label: "Pickup time", sample: "14:30" },
      { key: "pickup_location", label: "Pickup location", sample: "Hotel lobby · Marina Gate" },
    ],
    defaultSubject: "Reminder: {{product_name}} pickup tomorrow",
    defaultHtml: wrapEmailHtml(
      "Pickup reminder",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">This is a friendly reminder for <strong>{{product_name}}</strong>.</p>
       <p style="margin:0;font-size:15px;line-height:1.8;"><strong>Pickup:</strong> {{pickup_time}}<br/><strong>Location:</strong> {{pickup_location}}</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nReminder for {{product_name}}.\nPickup: {{pickup_time}} at {{pickup_location}}",
  },
  {
    category: "trip_concierge",
    templateKey: "guide_details",
    name: "Driver / Guide Details",
    description: "Shares on-trip contact and vehicle information.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "guide_name", label: "Guide / driver name", sample: "Omar Hassan" },
      { key: "guide_phone", label: "Phone", sample: "+971 50 000 0000" },
      { key: "vehicle_info", label: "Vehicle info", sample: "White Toyota Hiace · D 12345" },
    ],
    defaultSubject: "Your guide details for tomorrow",
    defaultHtml: wrapEmailHtml(
      "Guide details",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0;font-size:15px;line-height:1.8;"><strong>Guide:</strong> {{guide_name}}<br/><strong>Phone:</strong> {{guide_phone}}<br/><strong>Vehicle:</strong> {{vehicle_info}}</p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nGuide: {{guide_name}}\nPhone: {{guide_phone}}\nVehicle: {{vehicle_info}}",
  },
  {
    category: "post_trip",
    templateKey: "review_request",
    name: "Review Request",
    description: "Asks guests to share feedback after their trip.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "product_name", label: "Product name", sample: "Dubai Desert Safari" },
      {
        key: "review_url",
        label: "Review URL",
        sample: "https://ngktours.com/review/abc",
        kind: "url",
      },
    ],
    defaultSubject: "How was {{product_name}}?",
    defaultHtml: wrapEmailHtml(
      "Share your experience",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">We hope you enjoyed <strong>{{product_name}}</strong>. Your feedback helps other travelers.</p>
       <p style="margin:0;"><a href="{{review_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Leave a review</a></p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nHow was {{product_name}}? Leave a review: {{review_url}}",
  },
  {
    category: "post_trip",
    templateKey: "cross_sell",
    name: "Destination Recommendations",
    description: "Suggests related experiences after a completed trip.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "destination", label: "Destination", sample: "Dubai" },
      { key: "offer_title", label: "Offer title", sample: "Abu Dhabi Day Trip" },
      {
        key: "offer_url",
        label: "Offer URL",
        sample: "https://ngktours.com/packages/abu-dhabi",
        kind: "url",
      },
    ],
    defaultSubject: "More to explore in {{destination}}",
    defaultHtml: wrapEmailHtml(
      "Recommended for you",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Since you loved {{destination}}, you may also enjoy <strong>{{offer_title}}</strong>.</p>
       <p style="margin:0;"><a href="{{offer_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">View offer</a></p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nRecommended in {{destination}}: {{offer_title}}\n{{offer_url}}",
  },
  {
    category: "marketing",
    templateKey: "newsletter",
    name: "Newsletter",
    description: "Seasonal deals and destination highlights.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "campaign_title", label: "Campaign title", sample: "Summer Escape Sale" },
      {
        key: "cta_url",
        label: "CTA URL",
        sample: "https://ngktours.com/deals",
        kind: "url",
      },
    ],
    defaultSubject: "{{campaign_title}} · exclusive for you",
    defaultHtml: wrapEmailHtml(
      "{{campaign_title}}",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Discover this week's hand-picked escapes from NGK Tours.</p>
       <p style="margin:0;"><a href="{{cta_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Browse deals</a></p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\n{{campaign_title}}\nBrowse deals: {{cta_url}}",
  },
  {
    category: "marketing",
    templateKey: "abandoned_cart",
    name: "Abandoned Cart",
    description: "Reminds guests about unfinished bookings.",
    variables: [
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "product_name", label: "Product name", sample: "Dubai City Tour" },
      {
        key: "cart_url",
        label: "Cart URL",
        sample: "https://ngktours.com/cart",
        kind: "url",
      },
    ],
    defaultSubject: "Still interested in {{product_name}}?",
    defaultHtml: wrapEmailHtml(
      "Your trip is waiting",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi {{guest_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">You left <strong>{{product_name}}</strong> in your cart. Complete your booking before availability changes.</p>
       <p style="margin:0;"><a href="{{cart_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Return to cart</a></p>`,
    ),
    defaultText:
      "Hi {{guest_name}},\n\nYou left {{product_name}} in your cart.\n{{cart_url}}",
  },
  {
    category: "internal_ops",
    templateKey: "new_booking_alert",
    name: "New Booking Alert",
    description: "Internal alert when a new booking is created.",
    variables: [
      { key: "booking_code", label: "Booking code", sample: "NGK-240918" },
      { key: "product_name", label: "Product name", sample: "Dubai Desert Safari" },
      { key: "guest_name", label: "Guest name", sample: "Alex Traveler" },
      { key: "total_amount", label: "Total amount", sample: "AED 450.00" },
    ],
    defaultSubject: "[Ops] New booking {{booking_code}}",
    defaultHtml: wrapEmailHtml(
      "New booking alert",
      `<p style="margin:0;font-size:15px;line-height:1.8;"><strong>Booking:</strong> {{booking_code}}<br/><strong>Guest:</strong> {{guest_name}}<br/><strong>Product:</strong> {{product_name}}<br/><strong>Total:</strong> {{total_amount}}</p>`,
    ),
    defaultText:
      "New booking {{booking_code}}\nGuest: {{guest_name}}\nProduct: {{product_name}}\nTotal: {{total_amount}}",
  },
  {
    category: "internal_ops",
    templateKey: "supplier_manifest",
    name: "Supplier Manifest",
    description: "Daily/urgent supplier passenger manifest notice.",
    variables: [
      { key: "supplier_name", label: "Supplier name", sample: "Desert Trails LLC" },
      { key: "service_date", label: "Service date", sample: "18 Sep 2026" },
      { key: "pax_count", label: "Passenger count", sample: "12" },
      {
        key: "manifest_url",
        label: "Manifest URL",
        sample: "https://ngktours.com/ops/manifest/1",
        kind: "url",
      },
    ],
    defaultSubject: "Manifest ready · {{supplier_name}} · {{service_date}}",
    defaultHtml: wrapEmailHtml(
      "Supplier manifest",
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello {{supplier_name}},</p>
       <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Manifest for <strong>{{service_date}}</strong> is ready ({{pax_count}} pax).</p>
       <p style="margin:0;"><a href="{{manifest_url}}" style="display:inline-block;background:#0b3a6e;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600;">Open manifest</a></p>`,
    ),
    defaultText:
      "Hello {{supplier_name}},\n\nManifest for {{service_date}} ({{pax_count}} pax):\n{{manifest_url}}",
  },
];

export function getTemplateDefinition(
  category: EmailCategory,
  templateKey: string,
): EmailTemplateDefinition | undefined {
  return EMAIL_TEMPLATE_CATALOG.find(
    (item) => item.category === category && item.templateKey === templateKey,
  );
}

export function listTemplateDefinitionsForCategory(
  category: EmailCategory,
): EmailTemplateDefinition[] {
  return EMAIL_TEMPLATE_CATALOG.filter((item) => item.category === category);
}

export function buildSampleVariables(
  definition: EmailTemplateDefinition,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const variable of definition.variables) {
    out[variable.key] = variable.sample;
  }
  return out;
}

export function definitionToRecord(
  definition: EmailTemplateDefinition,
): EmailTemplateRecord {
  return {
    id: null,
    category: definition.category,
    templateKey: definition.templateKey,
    name: definition.name,
    subject: definition.defaultSubject,
    htmlBody: definition.defaultHtml,
    textBody: definition.defaultText,
    isActive: true,
    updatedAt: null,
    isDefault: true,
  };
}
