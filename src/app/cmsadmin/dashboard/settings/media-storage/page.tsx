import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MediaStorageSettingsClient } from "@/components/cms/MediaStorageSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  getMediaStorageEnvStatus,
  loadMediaLibraryStats,
  loadMediaStorageSettings,
} from "@/lib/cms/media";
import { canManageMediaStorageSettings } from "@/lib/media/permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Storage Settings",
};

export default async function CmsMediaStorageSettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageMediaStorageSettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const [{ settings, migrationPending }, { stats }] = await Promise.all([
    loadMediaStorageSettings(supabase),
    loadMediaLibraryStats(supabase),
  ]);

  return (
    <MediaStorageSettingsClient
      envStatus={getMediaStorageEnvStatus()}
      settings={settings}
      stats={stats}
      migrationPending={migrationPending}
      canManage
    />
  );
}
