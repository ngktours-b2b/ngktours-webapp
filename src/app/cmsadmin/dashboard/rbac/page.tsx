import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RbacTabsClient } from "@/components/cms/RbacTabsClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadAllPortalRbacData } from "@/lib/cms/rbac-data";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";
import type { PortalType } from "@/types/rbac";

export const metadata: Metadata = {
  title: "Roles & RBAC",
};

type RbacPageProps = {
  searchParams: Promise<{ portal?: string }>;
};

function resolvePortal(raw: string | undefined): PortalType {
  return raw === "tms" ? "tms" : "cms";
}

export default async function RolesRbacPage({ searchParams }: RbacPageProps) {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  const isSuperAdmin = staff.roleSlugs.includes("super_admin");
  const canRead =
    isSuperAdmin ||
    staff.permissions.includes("roles.read") ||
    staff.permissions.includes("roles.manage");
  const canManage = isSuperAdmin || staff.permissions.includes("roles.manage");

  if (!canRead) {
    redirect("/cmsadmin/dashboard");
  }

  const params = await searchParams;
  const initialPortal = resolvePortal(params.portal);

  const supabase = await getCachedSupabaseServerClient();
  const rbac = await loadAllPortalRbacData(supabase);

  return (
    <RbacTabsClient
      initialPortal={initialPortal}
      canManage={canManage}
      cms={{
        roles: rbac.cms.roles,
        permissions: rbac.cms.permissions,
        migrationPending: rbac.migrationPending,
      }}
      tms={{
        roles: rbac.tms.roles,
        permissions: rbac.tms.permissions,
        migrationPending: rbac.migrationPending,
      }}
    />
  );
}
