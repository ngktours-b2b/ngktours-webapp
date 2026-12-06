import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UsersManagementClient } from "@/components/cms/UsersManagementClient";
import { getCachedVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { loadUsersDirectory } from "@/lib/cms/rbac-data";
import { getCachedSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "User Management",
};

type UsersPageProps = {
  searchParams: Promise<{
    portal?: string;
    tmsSub?: string;
    status?: string;
    q?: string;
    page?: string;
    pageSize?: string;
  }>;
};

export default async function CmsUsersManagementPage({ searchParams }: UsersPageProps) {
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

  const params = await searchParams;
  const supabase = await getCachedSupabaseServerClient();
  const directory = await loadUsersDirectory(supabase, {
    portal: params.portal,
    tmsSub: params.tmsSub,
    status: params.status,
    q: params.q,
    page: params.page,
    pageSize: params.pageSize,
  });

  return (
    <UsersManagementClient
      users={directory.users}
      cmsRoles={directory.cmsRoles}
      tmsRoles={directory.tmsRoles}
      summary={directory.summary}
      total={directory.total}
      page={directory.page}
      pageSize={directory.pageSize}
      totalPages={directory.totalPages}
      filters={directory.filters}
      canManage={canManage}
      canDelete={canDelete}
      currentUserId={staff.userId}
      isSuperAdmin={isSuperAdmin}
      migrationPending={directory.migrationPending}
    />
  );
}
