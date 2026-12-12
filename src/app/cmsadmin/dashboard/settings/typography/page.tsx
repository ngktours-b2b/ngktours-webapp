import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TypographySettingsClient } from "@/components/cms/TypographySettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadFreshTypographySettings } from "@/lib/cms/typography";
import { canManageTypographySettings } from "@/lib/cms/typography-permissions";

export const metadata: Metadata = {
  title: "Typography",
};

export default async function CmsTypographySettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageTypographySettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const loaded = await loadFreshTypographySettings();

  return (
    <TypographySettingsClient
      initialSettings={loaded.settings}
      migrationPending={loaded.migrationPending}
      loadError={loaded.error ?? null}
    />
  );
}
