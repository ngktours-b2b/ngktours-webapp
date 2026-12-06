import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandingSettingsClient } from "@/components/cms/BrandingSettingsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadFreshBrandingSettings } from "@/lib/cms/branding";
import { getR2RuntimeConfig } from "@/lib/media/r2-config";

export const metadata: Metadata = {
  title: "Branding",
};

export default async function CmsBrandingSettingsPage() {
  const [staff, brandingResult] = await Promise.all([
    getCachedVerifiedCmsContext(),
    loadFreshBrandingSettings(),
  ]);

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

  const { branding, migrationPending } = brandingResult;
  const r2 = getR2RuntimeConfig();

  return (
    <BrandingSettingsClient
      branding={branding}
      canManage={canManage}
      migrationPending={migrationPending}
      r2Configured={r2.ok}
      r2Missing={r2.ok ? [] : r2.missing}
    />
  );
}
