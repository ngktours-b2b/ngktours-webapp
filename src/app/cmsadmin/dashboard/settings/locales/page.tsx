import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LanguagesCurrenciesSettingsClient } from "@/components/cms/LanguagesCurrenciesSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadCmsLocalesAdmin } from "@/lib/cms/locales";
import { canManageLocalesSettings } from "@/lib/cms/locales-permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Languages & Currencies",
};

export default async function CmsLocalesSettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageLocalesSettings(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const loaded = await loadCmsLocalesAdmin(supabase);

  return (
    <LanguagesCurrenciesSettingsClient
      initialLanguages={loaded.languages}
      initialCurrencies={loaded.currencies}
      migrationPending={loaded.migrationPending}
      canManage
    />
  );
}
