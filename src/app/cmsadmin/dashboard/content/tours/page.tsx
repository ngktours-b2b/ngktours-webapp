import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ToursListClient } from "@/components/cms/tours/ToursListClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadCmsToursList } from "@/lib/cms/tours-content-loader";
import { isTourPublicationStatus } from "@/lib/cms/tours-content-validation";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import type { TourPublicationStatus } from "@/types/cms-tours";

export const metadata: Metadata = {
  title: "Tours",
};

type Props = {
  searchParams: Promise<{ status?: string }>;
};

export default async function CmsToursListPage({ searchParams }: Props) {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsTourMasterData(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    getCachedSupabaseServerClient(),
  ]);
  const initialStatusFilter: TourPublicationStatus | "all" =
    resolvedParams.status && isTourPublicationStatus(resolvedParams.status)
      ? resolvedParams.status
      : "all";

  const { tours, migrationPending } = await loadCmsToursList(supabase);

  return (
    <ToursListClient
      initialTours={tours}
      migrationPending={migrationPending}
      initialStatusFilter={initialStatusFilter}
    />
  );
}
