import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DestinationsManagementClient } from "@/components/cms/DestinationsManagementClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadDestinationServiceCounts } from "@/lib/cms/destination-service-counts";
import { canManageCmsDestinations } from "@/lib/cms/destinations-permissions";
import { loadAllCmsDestinations } from "@/lib/cms/media";
import { loadEnabledGlobalCountries } from "@/lib/global-items/countries/load-countries";
import { loadStorefrontLocaleCatalog } from "@/lib/i18n/load-storefront-locales";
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
  const [{ destinations, migrationPending }, globalCountriesResult, localeCatalog] =
    await Promise.all([
      loadAllCmsDestinations(supabase),
      loadEnabledGlobalCountries(),
      loadStorefrontLocaleCatalog(),
    ]);

  const serviceCounts = await loadDestinationServiceCounts(supabase, destinations);

  return (
    <DestinationsManagementClient
      initialDestinations={destinations}
      tourCountsByDestination={serviceCounts.tourCountsByDestination}
      toursCountUnavailable={serviceCounts.toursCountUnavailable}
      countries={globalCountriesResult.countries}
      languages={localeCatalog.languages}
      canManage={canManage}
      migrationPending={migrationPending}
    />
  );
}
