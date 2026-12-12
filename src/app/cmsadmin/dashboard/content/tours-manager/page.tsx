import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ToursManagerDashboardClient } from "@/components/cms/tours/ToursManagerDashboardClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadToursManagerDashboardData } from "@/lib/cms/tours-manager-dashboard-loader";
import { canManageCmsTourMasterData } from "@/lib/cms/tours-master-permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Tours Manager",
};

export default async function CmsToursManagerDashboardPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canManageCmsTourMasterData(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const data = await loadToursManagerDashboardData(supabase, staff);

  return <ToursManagerDashboardClient data={data} />;
}
