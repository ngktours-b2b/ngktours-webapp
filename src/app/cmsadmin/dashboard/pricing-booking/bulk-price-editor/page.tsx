import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BulkPriceEditorClient } from "@/components/cms/BulkPriceEditorClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadBulkPriceEditorData } from "@/lib/engines/bulk-pricing/loader";
import { canViewBulkPriceEditor } from "@/lib/engines/permissions";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Bulk Price Editor",
};

export default async function CmsBulkPriceEditorPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  if (!canViewBulkPriceEditor(staff)) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const initialData = await loadBulkPriceEditorData(supabase, staff);

  return <BulkPriceEditorClient initialData={initialData} />;
}
