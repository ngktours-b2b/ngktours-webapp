import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UsersManagementClient } from "@/components/cms/UsersManagementClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadUsersDirectory } from "@/lib/cms/rbac-data";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "User Management",
};

export default async function CmsUsersManagementPage() {
  const staff = await getCachedVerifiedCmsContext();

  if (!staff) {
    redirect("/cmsadmin");
  }

  const isSuperAdmin = staff.roleSlugs.includes("super_admin");
  const canRead =
    isSuperAdmin ||
    staff.permissions.includes("users.read") ||
    staff.permissions.includes("users.manage");
  const canManage = isSuperAdmin || staff.permissions.includes("users.manage");
  const canDelete = isSuperAdmin || staff.permissions.includes("users.delete");

  if (!canRead) {
    redirect("/cmsadmin/dashboard");
  }

  const supabase = await getCachedSupabaseServerClient();
  const { users, cmsRoles, tmsRoles, migrationPending } = await loadUsersDirectory(supabase);

  return (
    <UsersManagementClient
      users={users}
      cmsRoles={cmsRoles}
      tmsRoles={tmsRoles}
      canManage={canManage}
      canDelete={canDelete}
      currentUserId={staff.userId}
      isSuperAdmin={isSuperAdmin}
      migrationPending={migrationPending}
    />
  );
}
