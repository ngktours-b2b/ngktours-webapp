import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UpstashSettingsClient } from "@/components/cms/UpstashSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageUpstashSettings,
  getUpstashEnvStatus,
} from "@/lib/cms/upstash-settings";

export const metadata: Metadata = {
  title: "Upstash Redis",
};

export default async function CmsUpstashSettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageUpstashSettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  return (
    <UpstashSettingsClient
      envStatus={getUpstashEnvStatus()}
      initialTest={null}
      canManage
    />
  );
}
