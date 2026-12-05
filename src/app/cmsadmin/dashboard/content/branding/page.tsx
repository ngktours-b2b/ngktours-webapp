import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandingSettingsClient } from "@/components/cms/BrandingSettingsClient";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadBrandingSettings } from "@/lib/cms/branding";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Branding",
};

export default async function CmsBrandingSettingsPage() {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!staff) {
    redirect("/cmsadmin");
  }

  const isSuperAdmin = staff.roleSlugs.includes("super_admin");
  const canRead =
    isSuperAdmin ||
    staff.permissions.includes("cms.branding.manage") ||
    staff.permissions.includes("cms.content.manage") ||
    staff.permissions.includes("cms.pages.manage") ||
    staff.permissions.includes("cms.blog.manage");
  const canManage =
    isSuperAdmin ||
    staff.permissions.includes("cms.branding.manage") ||
    staff.permissions.includes("cms.content.manage");

  if (!canRead) {
    redirect("/cmsadmin/dashboard");
  }

  const { branding, migrationPending } = await loadBrandingSettings(supabase);

  return (
    <BrandingSettingsClient
      branding={branding}
      canManage={canManage}
      migrationPending={migrationPending}
    />
  );
}
