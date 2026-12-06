import "server-only";

import { loadBrandingSettings } from "@/lib/cms/branding";
import { sendEmail, type SendEmailResult } from "@/lib/email/send-email";
import { getTemplateDefinition } from "@/types/email-templates";
import type { AccountStatus } from "@/types/rbac";

function siteBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || "http://localhost:3000"
  );
}

function formatTimestamp(date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dubai",
  }).format(date);
}

async function resolveNotifyEmails(): Promise<{
  supportEmail: string;
  adminNotifyEmail: string;
}> {
  const { branding } = await loadBrandingSettings();
  const supportEmail = branding.supportEmail.trim() || "info@ngktours.com";
  const adminNotifyEmail =
    process.env.NGK_ADMIN_NOTIFY_EMAIL?.trim() || supportEmail;
  return { supportEmail, adminNotifyEmail };
}

async function sendTemplateOrFallback(input: {
  category: "otp_security" | "internal_ops";
  templateKey: string;
  to: string;
  variables: Record<string, string>;
}): Promise<SendEmailResult> {
  const primary = await sendEmail({
    category: input.category,
    templateKey: input.templateKey,
    to: input.to,
    variables: input.variables,
  });
  if (primary.ok) return primary;

  const definition = getTemplateDefinition(input.category, input.templateKey);
  if (!definition) return primary;

  return sendEmail({
    category: input.category,
    to: input.to,
    subject: definition.defaultSubject,
    html: definition.defaultHtml,
    text: definition.defaultText,
    variables: input.variables,
  });
}

/** After OTP verification: thank agent + alert NGK admin for review. */
export async function sendB2bAgentRegistrationCompleteEmails(input: {
  agentName: string;
  agentEmail: string;
  companyName: string;
  phoneCountryCode: string;
  phoneNumber: string;
}): Promise<{ agentOk: boolean; adminAlertOk: boolean }> {
  const { supportEmail, adminNotifyEmail } = await resolveNotifyEmails();
  const base = siteBaseUrl();
  const usersUrl = `${base}/cmsadmin/dashboard/users`;
  const registeredAt = formatTimestamp();
  const phoneDisplay = `${input.phoneCountryCode} ${input.phoneNumber}`.trim();

  const agentMail = await sendTemplateOrFallback({
    category: "otp_security",
    templateKey: "b2b_agent_registration_received",
    to: input.agentEmail,
    variables: {
      agent_name: input.agentName,
      company_name: input.companyName,
      support_email: supportEmail,
    },
  });

  const adminAlert = await sendTemplateOrFallback({
    category: "internal_ops",
    templateKey: "b2b_agent_registration_alert",
    to: adminNotifyEmail,
    variables: {
      agent_name: input.agentName,
      agent_email: input.agentEmail,
      company_name: input.companyName,
      phone_display: phoneDisplay,
      registered_at: registeredAt,
      users_url: usersUrl,
    },
  });

  return { agentOk: agentMail.ok, adminAlertOk: adminAlert.ok };
}

/** Emails agent + admin when a B2B agent is activated. */
export async function sendB2bAgentApprovedEmails(input: {
  agentName: string;
  agentEmail: string;
  approverName: string;
  approverEmail: string;
}): Promise<{ agentOk: boolean; adminOk: boolean }> {
  const { supportEmail, adminNotifyEmail } = await resolveNotifyEmails();
  const base = siteBaseUrl();
  const loginUrl = `${base}/login`;
  const usersUrl = `${base}/cmsadmin/dashboard/users`;
  const approvedAt = formatTimestamp();

  const agentMail = await sendTemplateOrFallback({
    category: "otp_security",
    templateKey: "b2b_agent_approved",
    to: input.agentEmail,
    variables: {
      agent_name: input.agentName,
      agent_email: input.agentEmail,
      login_url: loginUrl,
      approver_name: input.approverName,
      support_email: supportEmail,
    },
  });

  const adminMail = await sendTemplateOrFallback({
    category: "internal_ops",
    templateKey: "b2b_agent_approved_admin",
    to: adminNotifyEmail,
    variables: {
      agent_name: input.agentName,
      agent_email: input.agentEmail,
      approver_name: input.approverName,
      approver_email: input.approverEmail,
      approved_at: approvedAt,
      users_url: usersUrl,
    },
  });

  return { agentOk: agentMail.ok, adminOk: adminMail.ok };
}

/** Emails the agent when access is suspended or deactivated. */
export async function sendB2bAgentRejectedEmail(input: {
  agentName: string;
  agentEmail: string;
  status: Extract<AccountStatus, "suspended" | "deactivated">;
}): Promise<boolean> {
  const { supportEmail } = await resolveNotifyEmails();
  const result = await sendTemplateOrFallback({
    category: "otp_security",
    templateKey: "b2b_agent_rejected",
    to: input.agentEmail,
    variables: {
      agent_name: input.agentName,
      agent_email: input.agentEmail,
      status_label: input.status,
      support_email: supportEmail,
    },
  });
  return result.ok;
}
