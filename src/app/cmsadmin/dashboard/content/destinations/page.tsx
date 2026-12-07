import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DestinationsManagementClient } from "@/components/cms/DestinationsManagementClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageCmsDestinations } from "@/lib/cms/destinations-permissions";
import { loadAllCmsDestinations } from "@/lib/cms/media";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Destinations",
};

export default async function CmsDestinationsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  const canManage = canManageCmsDestinations(staff);
  const supabase = await getCachedSupabaseServerClient();
  const { destinations, migrationPending } = await loadAllCmsDestinations(supabase);

  return (
    <DestinationsManagementClient
      initialDestinations={destinations}
      canManage={canManage}
      migrationPending={migrationPending}
    />
  );
}
