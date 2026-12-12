import type { VerifiedStaffContext } from "@/types/rbac";

/**
 * CMS Pages create/update/publish authorization.
 * Super admins always pass. Other staff need `cms.pages.manage`.
 */
export function canManageCmsPages(
  staff: VerifiedStaffContext | null | undefined,
): boolean {
  if (!staff) return false;
  if (staff.roleSlugs.includes("super_admin")) return true;
  return staff.permissions.includes("cms.pages.manage");
}
