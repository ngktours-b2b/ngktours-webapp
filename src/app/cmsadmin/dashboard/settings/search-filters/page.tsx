import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SearchFiltersSettingsClient } from "@/components/cms/SearchFiltersSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadCmsSearchFilterAdminSettings } from "@/lib/cms/search-filters/load-admin-settings";
import { canManageSearchFiltersSettings } from "@/lib/cms/search-filters-permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Search Filters",
};

export default async function CmsSearchFiltersSettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageSearchFiltersSettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const loaded = await loadCmsSearchFilterAdminSettings(supabase);

  return (
    <SearchFiltersSettingsClient
      initialDraftConfig={loaded.draftConfig}
      initialPublishedConfig={loaded.publishedConfig}
      initialDraftVersion={loaded.draftVersion}
      initialDraftUpdatedAt={loaded.draftUpdatedAt}
      initialPublishedAt={loaded.publishedAt}
      migrationPending={loaded.migrationPending}
      canManage
    />
  );
}
