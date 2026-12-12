import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TourContentEditorClient } from "@/components/cms/tours/TourContentEditorClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadAllCmsDestinations } from "@/lib/cms/media";
import { normalizeTourEditorLanguages } from "@/lib/cms/tours-content-validation";
import { loadTourMasterDataAdmin } from "@/lib/cms/tours-master-loader";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { loadStorefrontLocaleCatalog } from "@/lib/i18n/load-storefront-locales";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import { emptyCmsTourEditorRecord } from "@/types/cms-tours";

export const metadata: Metadata = {
  title: "Create Tour",
};

export default async function CmsNewTourPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsTourMasterData(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const [masterResult, destinationsResult, localeCatalog] = await Promise.all([
    loadTourMasterDataAdmin(supabase),
    loadAllCmsDestinations(supabase),
    loadStorefrontLocaleCatalog(),
  ]);

  return (
    <TourContentEditorClient
      initialTour={emptyCmsTourEditorRecord()}
      masterData={masterResult.data}
      destinations={destinationsResult.destinations}
      languages={normalizeTourEditorLanguages(localeCatalog.languages)}
      migrationPending={masterResult.migrationPending}
    />
  );
}
