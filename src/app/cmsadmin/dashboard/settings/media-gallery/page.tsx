import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MediaGalleryClient } from "@/components/cms/MediaGalleryClient";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import {
  listMediaAssets,
  loadCmsDestinations,
  loadMediaStorageSettings,
} from "@/lib/cms/media";
import { canManageCmsMedia } from "@/lib/media/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Media Gallery",
};

export default async function CmsMediaGalleryPage() {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsMedia(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const [
    { destinations, migrationPending: destinationsPending },
    { settings, migrationPending: settingsPending },
    { result, migrationPending: mediaPending },
  ] = await Promise.all([
    loadCmsDestinations(supabase),
    loadMediaStorageSettings(supabase),
    listMediaAssets(supabase, { page: 1, pageSize: 24, sort: "newest" }),
  ]);

  return (
    <MediaGalleryClient
      initialResult={result}
      destinations={destinations}
      maxUploadBytes={settings.maxUploadBytes}
      allowedMimeTypes={settings.allowedMimeTypes}
      migrationPending={destinationsPending || settingsPending || mediaPending}
      canManage
    />
  );
}
