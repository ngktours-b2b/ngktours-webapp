import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SmtpSettingsClient } from "@/components/cms/SmtpSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadEmailTemplates } from "@/lib/cms/email-templates";
import { canManageSmtpSettings } from "@/lib/cms/smtp-permissions";
import { loadSmtpSettings } from "@/lib/cms/smtp";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "SMTP / Email",
};

export default async function CmsSmtpSettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageSmtpSettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const [smtpResult, templatesResult] = await Promise.all([
    loadSmtpSettings(supabase),
    loadEmailTemplates(supabase),
  ]);

  return (
    <SmtpSettingsClient
      settings={smtpResult.settings}
      templates={templatesResult.templates}
      migrationPending={smtpResult.migrationPending || templatesResult.migrationPending}
      canManage
      defaultTestEmail={staff.email}
    />
  );
}
