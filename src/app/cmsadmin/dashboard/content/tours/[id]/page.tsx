import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TourContentEditorClient } from "@/components/cms/tours/TourContentEditorClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadAllCmsDestinations } from "@/lib/cms/media";
import {
  loadCmsTourById,
  loadCmsToursForVariantPicker,
} from "@/lib/cms/tours-content-loader";
import { normalizeTourEditorLanguages } from "@/lib/cms/tours-content-validation";
import { loadTourMasterDataAdmin } from "@/lib/cms/tours-master-loader";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { loadStorefrontLocaleCatalog } from "@/lib/i18n/load-storefront-locales";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import { parseUuid } from "@/lib/validation/cms";
import { emptyCmsTourEditorRecord } from "@/types/cms-tours";

export const metadata: Metadata = {
  title: "Edit Tour",
};

export default async function CmsEditTourPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsTourMasterData(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const { id } = await params;
  const parsedId = parseUuid(id, "Tour id");
  if (!parsedId.ok) {
    notFound();
  }

  const supabase = await getCachedSupabaseServerClient();
  const [
    tourResult,
    masterResult,
    destinationsResult,
    localeCatalog,
    variantPickerResult,
  ] = await Promise.all([
    loadCmsTourById(supabase, parsedId.data),
    loadTourMasterDataAdmin(supabase),
    loadAllCmsDestinations(supabase),
    loadStorefrontLocaleCatalog(),
    loadCmsToursForVariantPicker(supabase),
  ]);

  if (!tourResult.migrationPending && !tourResult.tour) {
    notFound();
  }

  return (
    <TourContentEditorClient
      initialTour={tourResult.tour ?? emptyCmsTourEditorRecord()}
      masterData={masterResult.data}
      destinations={destinationsResult.destinations}
      languages={normalizeTourEditorLanguages(localeCatalog.languages)}
      migrationPending={tourResult.migrationPending || masterResult.migrationPending}
      availableToursForVariants={variantPickerResult.tours}
      variantGroupMigrationPending={
        variantPickerResult.variantGroupMigrationPending
      }
    />
  );
}
