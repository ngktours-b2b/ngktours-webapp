import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CountriesManagementClient } from "@/components/cms/global-items/CountriesManagementClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadCmsGlobalCountriesAdmin } from "@/lib/global-items/countries/load-countries";
import { canManageGlobalItems } from "@/lib/global-items/permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Countries — Global Items",
};

export default async function CmsGlobalCountriesPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageGlobalItems(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const loaded = await loadCmsGlobalCountriesAdmin(supabase);

  return (
    <CountriesManagementClient
      initialCountries={loaded.countries}
      migrationPending={loaded.migrationPending}
      initialError={loaded.error}
      canManage
    />
  );
}
