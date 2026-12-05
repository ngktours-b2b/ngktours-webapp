import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DatabaseSettingsClient } from "@/components/cms/DatabaseSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  canManageDatabaseSettings,
  getDatabaseEnvStatus,
  testDatabaseConnection,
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

  const [envStatus, initialTest] = await Promise.all([
    Promise.resolve(getDatabaseEnvStatus()),
    testDatabaseConnection(),
  ]);

  return (
    <DatabaseSettingsClient envStatus={envStatus} initialTest={initialTest} canManage />
  );
}
