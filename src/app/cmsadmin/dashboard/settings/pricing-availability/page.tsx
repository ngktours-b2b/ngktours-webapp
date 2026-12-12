import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PricingAvailabilitySettingsClient } from "@/components/cms/PricingAvailabilitySettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageEngineDefaults } from "@/lib/engines";
import { loadPricingAvailabilitySettings } from "@/lib/engines/settings-loader";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Pricing & Availability Settings",
};

export default async function CmsPricingAvailabilitySettingsPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageEngineDefaults(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const initialState = await loadPricingAvailabilitySettings(supabase);

  return <PricingAvailabilitySettingsClient initialState={initialState} />;
}
