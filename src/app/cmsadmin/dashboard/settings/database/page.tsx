import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DatabaseSettingsClient } from "@/components/cms/DatabaseSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageDatabaseSettings,
  getDatabaseEnvStatus,
} from "@/lib/cms/database-settings";

export const metadata: Metadata = {
  title: "Database Settings",
};

export default async function CmsDatabaseSettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageDatabaseSettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  // Env status is sync/local. Connection probing is deferred to the client
  // (button / first paint) so this route does not block CMS navigation.
  return (
    <DatabaseSettingsClient
      envStatus={getDatabaseEnvStatus()}
      initialTest={null}
      canManage
    />
  );
}
