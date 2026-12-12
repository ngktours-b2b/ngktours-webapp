import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ToursMasterDataClient } from "@/components/cms/tours-master/ToursMasterDataClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadAllCmsDestinations } from "@/lib/cms/media";
import { loadTourMasterDataAdmin } from "@/lib/cms/tours-master-loader";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { loadStorefrontLocaleCatalog } from "@/lib/i18n/load-storefront-locales";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import { loadTourManagerSettings } from "@/lib/tours/tour-manager-settings";

export const metadata: Metadata = {
  title: "Tours Setting",
};

export default async function CmsToursMasterDataPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsTourMasterData(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const [masterResult, destinationsResult, localeCatalog, tourManagerSettings] =
    await Promise.all([
      loadTourMasterDataAdmin(supabase),
      loadAllCmsDestinations(supabase),
      loadStorefrontLocaleCatalog(),
      loadTourManagerSettings(supabase),
    ]);

  return (
    <ToursMasterDataClient
      initialData={masterResult.data}
      destinations={destinationsResult.destinations}
      languages={localeCatalog.languages}
      migrationPending={masterResult.migrationPending}
      tourCardReferencePaxTier={tourManagerSettings.tourCardReferencePaxTier}
      tourManagerSettingsMigrationPending={tourManagerSettings.migrationPending}
    />
  );
}
